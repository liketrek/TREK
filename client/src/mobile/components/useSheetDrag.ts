import type { MutableRefObject, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import {
  currentTranslation,
  isMotionReduced,
  releaseVelocity,
  sampleMotion,
  type MotionSample,
} from '../gestureMotion';

/**
 * Drag-to-dismiss for the docked bottom sheet, the way a native sheet takes it.
 *
 * Two ways in. The grab strip along the top edge answers pointers, so a mouse
 * or a pen on a narrow window can pull it too. And the sheet's content answers
 * a finger, a mouse or a pen pulling down once whatever it scrolls is at its top
 * (a pull that starts on a button is a pull, and its click is swallowed): the gesture
 * that would otherwise only rubber-band the list carries the whole sheet, as
 * on iOS. A content drag is claimed on the first move or not at all, so the
 * list's own scroll and any horizontal scroller inside keep their gestures.
 *
 * The finger moves the panel through direct style writes, batched per frame,
 * never through React state. On release the speed over the last few events
 * decides: a flick or a pull past a third of the sheet throws it off screen
 * from where the finger let go, anything else springs back. Pulling up past
 * the rest position only stretches a little.
 */

/** Movement before a content touch is read as a drag or let go. */
const CLASSIFY_PX = 6;
/** Down must beat sideways by this much, so a horizontal scroller keeps its pan. */
const AXIS_BIAS = 1.2;
/** Pulled past this share of the sheet's height, the release dismisses. */
const DISMISS_SHARE = 0.3;
/** px/ms downward at release that dismisses on its own. */
const FLICK_V = 0.5;
/** Upward pull: a fraction of the travel, capped, as a stretch rather than a move. */
const STRETCH = 0.2;
const STRETCH_MAX = 20;
const SPRING_BACK = 'transform 280ms var(--ease-drawer)';

/** Controls that own a downward finger themselves. */
const OWNS_GESTURE =
  'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]), textarea, select, [contenteditable="true"], [data-sheet-nodrag]';

interface Drag {
  y0: number;
  x0: number;
  samples: MotionSample[];
  claimed: boolean;
  scroller: HTMLElement | null;
}

function nearestScroller(from: EventTarget | null, stop: HTMLElement): HTMLElement | null {
  let el = from instanceof HTMLElement ? from : null;
  while (el && el !== stop) {
    const overflow = getComputedStyle(el).overflowY;
    if ((overflow === 'auto' || overflow === 'scroll') && el.scrollHeight > el.clientHeight) return el;
    el = el.parentElement;
  }
  return null;
}

/** Where the panel sits now, so a drag can catch it mid-move; 0 while its enter animation still runs. */
function grabOffset(panel: HTMLElement | null): number {
  const entering = panel
    ?.getAnimations?.()
    .some((animation) => 'animationName' in animation && animation.playState === 'running');
  return entering ? 0 : currentTranslation(panel, 'y');
}

function offsetFor(dy: number): number {
  return dy >= 0 ? dy : -Math.min(STRETCH_MAX, -dy * STRETCH);
}

export interface SheetDragOptions {
  enabled: boolean;
  panelRef: RefObject<HTMLElement | null>;
  scrimRef: RefObject<HTMLElement | null>;
  /** Called on a dismissing release. Returns true when the sheet will close, so
   *  it can be thrown off screen; false (an unsaved-changes question) springs it back. */
  onDismiss: () => boolean;
}

export function useSheetDrag({ enabled, panelRef, scrimRef, onDismiss }: SheetDragOptions) {
  const drag = useRef<Drag | null>(null);
  const frame = useRef(0);
  const latest = useRef(onDismiss);
  useLayoutEffect(() => {
    latest.current = onDismiss;
  });

  const write = useCallback(
    (y: number, transition: string) => {
      const el = panelRef.current;
      if (!el) return;
      const scrim = scrimRef.current;
      const travel = el.offsetHeight;
      el.style.transition = transition;
      el.style.transform = `translateY(${y}px)`;
      if (scrim && travel > 0) {
        scrim.style.transition = transition.replace('transform ', 'opacity ');
        scrim.style.opacity = String(1 - Math.min(1, Math.max(0, y / travel)));
      }
    },
    [panelRef, scrimRef]
  );

  const cancelDrag = useCallback(() => {
    cancelAnimationFrame(frame.current);
    const claimed = drag.current?.claimed;
    drag.current = null;
    if (claimed) write(0, isMotionReduced() ? 'none' : SPRING_BACK);
  }, [write]);

  const follow = useCallback(
    (dy: number) => {
      cancelAnimationFrame(frame.current);
      // Written at once as well as on the next frame: the first write starts the
      // move without a frame's lag, the frame keeps a burst of events to one paint.
      write(offsetFor(dy), 'none');
      frame.current = requestAnimationFrame(() => write(offsetFor(dy), 'none'));
    },
    [write]
  );

  const release = useCallback(
    (d: Drag, lastY: number, time: number) => {
      cancelAnimationFrame(frame.current);
      const el = panelRef.current;
      if (!el) return;
      const dy = lastY - d.y0;
      const v = releaseVelocity(d.samples, lastY, time);
      const height = el.offsetHeight;
      const dismiss = dy > 0 && ((height > 0 && dy > height * DISMISS_SHARE) || v > FLICK_V);
      if (dismiss && latest.current()) {
        // Off screen from where the finger let go, faster the harder the flick.
        const distance = Math.max(height, window.innerHeight - el.getBoundingClientRect().top + dy) + 24;
        const ms = Math.round(Math.min(320, Math.max(160, (distance - dy) / Math.max(v, 1.2))));
        write(distance, isMotionReduced() ? 'none' : `transform ${ms}ms cubic-bezier(0.2, 0.8, 0.2, 1)`);
        return;
      }
      write(0, isMotionReduced() ? 'none' : SPRING_BACK);
    },
    [panelRef, write]
  );

  // ── The grab strip: pointer events, any pointer type ──────────────────────
  const onStripPointerDown = useCallback(
    (e: ReactPointerEvent) => {
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      const offset = grabOffset(panelRef.current);
      drag.current = {
        y0: e.clientY - offset,
        x0: e.clientX,
        samples: [{ position: e.clientY, time: e.timeStamp }],
        claimed: true,
        scroller: null,
      };
      write(offset, 'none');
    },
    [panelRef, write]
  );
  const onStripPointerMove = useCallback(
    (e: ReactPointerEvent) => {
      const d = drag.current;
      if (!d?.claimed) return;
      sampleMotion(d.samples, e.clientY, e.timeStamp);
      follow(e.clientY - d.y0);
    },
    [follow]
  );
  const onStripPointerEnd = useCallback(
    (e: ReactPointerEvent) => {
      const d = drag.current;
      drag.current = null;
      if (!d?.claimed) return;
      const last = d.samples[d.samples.length - 1];
      release(d, Number.isFinite(e.clientY) && e.clientY !== 0 ? e.clientY : last.position, e.timeStamp);
    },
    [release]
  );

  // ── The content: a finger (touch events) or a mouse or pen (pointer events),
  // claimed on the first move or let go ─────────────────────────────────────
  useEffect(() => {
    const panel = panelRef.current;
    if (!enabled || !panel) return;
    return attachContentDrag({ panel, drag, frame, follow, release, cancelDrag });
  }, [enabled, panelRef, follow, release, cancelDrag]);

  return {
    strip: {
      'data-sheet-grab': '',
      onPointerDown: onStripPointerDown,
      onPointerMove: onStripPointerMove,
      onPointerUp: onStripPointerEnd,
      onPointerCancel: cancelDrag,
      onLostPointerCapture: cancelDrag,
    },
  };
}

/**
 * The content's half of the drag: a finger (touch events) or a mouse or pen
 * (pointer events), claimed on the first move or let go. Returns the detach.
 */
function attachContentDrag({
  panel,
  drag,
  frame,
  follow,
  release,
  cancelDrag,
}: {
  panel: HTMLElement;
  drag: MutableRefObject<Drag | null>;
  frame: MutableRefObject<number>;
  follow: (dy: number) => void;
  release: (d: Drag, lastY: number, time: number) => void;
  cancelDrag: () => void;
}): () => void {
  /** Set by a claimed drag: the click the browser sends after it is not a tap. */
  let swallowClick = false;

  const begin = (x: number, y: number, t: number, target: EventTarget | null): boolean => {
    const el = target as Element | null;
    if (el?.closest?.('[data-sheet-grab]') || el?.closest?.(OWNS_GESTURE)) return false;
    swallowClick = false;
    drag.current = {
      y0: y,
      x0: x,
      samples: [{ position: y, time: t }],
      claimed: false,
      scroller: nearestScroller(target, panel),
    };
    return true;
  };
  /** False once the gesture is not ours, so the caller lets it go. */
  const advance = (x: number, y: number, t: number): boolean => {
    const d = drag.current;
    if (!d) return false;
    if (!d.claimed) {
      const dy = y - d.y0;
      const dx = x - d.x0;
      if (Math.abs(dy) <= CLASSIFY_PX && Math.abs(dx) <= CLASSIFY_PX) return true;
      const atTop = !d.scroller || d.scroller.scrollTop <= 0;
      if (!(dy > 0 && Math.abs(dy) > Math.abs(dx) * AXIS_BIAS && atTop)) {
        drag.current = null;
        return false;
      }
      d.claimed = true;
      // Measured from here, so the sheet does not jump by the classify slop.
      d.y0 = y - grabOffset(panel);
      d.samples = [{ position: y, time: t }];
    }
    sampleMotion(d.samples, y, t);
    follow(y - d.y0);
    return true;
  };
  const finish = (y: number | undefined, time: number) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.claimed) return;
    swallowClick = true;
    const last = d.samples[d.samples.length - 1];
    release(d, y ?? last.position, time);
  };

  const onTouchStart = (e: TouchEvent) => {
    if (e.touches.length !== 1) {
      cancelDrag();
      return;
    }
    const t = e.touches[0];
    begin(t.clientX, t.clientY, e.timeStamp, e.target);
  };
  const onTouchMove = (e: TouchEvent) => {
    if (!drag.current || e.touches.length !== 1) return;
    const t = e.touches[0];
    if (advance(t.clientX, t.clientY, e.timeStamp) && drag.current?.claimed && e.cancelable) e.preventDefault();
  };
  const onTouchEnd = (e: TouchEvent) => finish(e.changedTouches[0]?.clientY, e.timeStamp);

  // Touch has its own path above: a touch pointer is cancelled the moment the
  // browser starts scrolling, so only mouse and pen come through here.
  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || e.button !== 0) return;
    if (!begin(e.clientX, e.clientY, e.timeStamp, e.target)) return;
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!advance(e.clientX, e.clientY, e.timeStamp)) {
      stopPointer();
      return;
    }
    // No text selection while the sheet is being pulled.
    if (drag.current?.claimed) e.preventDefault();
  };
  const onPointerUp = (e: PointerEvent) => {
    stopPointer();
    if (e.type === 'pointercancel') cancelDrag();
    else finish(e.clientY, e.timeStamp);
  };
  const stopPointer = () => {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
  };
  const onClickCapture = (e: MouseEvent) => {
    if (!swallowClick) return;
    swallowClick = false;
    e.preventDefault();
    e.stopPropagation();
  };

  panel.addEventListener('touchstart', onTouchStart, { passive: true });
  panel.addEventListener('touchmove', onTouchMove, { passive: false });
  panel.addEventListener('touchend', onTouchEnd, { passive: true });
  panel.addEventListener('touchcancel', cancelDrag, { passive: true });
  panel.addEventListener('pointerdown', onPointerDown);
  panel.addEventListener('click', onClickCapture, true);
  return () => {
    cancelAnimationFrame(frame.current);
    stopPointer();
    panel.removeEventListener('touchstart', onTouchStart);
    panel.removeEventListener('touchmove', onTouchMove);
    panel.removeEventListener('touchend', onTouchEnd);
    panel.removeEventListener('touchcancel', cancelDrag);
    panel.removeEventListener('pointerdown', onPointerDown);
    panel.removeEventListener('click', onClickCapture, true);
  };
}
