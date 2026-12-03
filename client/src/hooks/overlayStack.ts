import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';

/**
 * The overlays open on screen, newest last, so a way back closes the one on
 * top before it leaves the page: the iOS edge swipe (MEdgeBack) and Android's
 * back gesture (native/nativeApp.ts) both ask here first. Each entry is the
 * overlay's own close path, so an unsaved-changes question still asks.
 */
type Close = () => void;
const stack: { id: number; close: () => void }[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function changed(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Closes the overlay on top. False when none is open, so the caller goes back instead. */
export function closeTopOverlay(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  top.close();
  return true;
}

export function hasOpenOverlay(): boolean {
  return stack.length > 0;
}

/** Whether an overlay is open, for a component that changes with it (the keyboard shortcuts). */
export function useHasOpenOverlay(): boolean {
  return useSyncExternalStore(subscribe, hasOpenOverlay, () => false);
}

/** Registers an overlay while `open`, with the way it closes. */
export function useOverlay(open: boolean, close: Close, dismissOnEscape = false): () => boolean {
  const closeRef = useRef(close);
  const entryId = useRef<number | null>(null);
  const isTop = useCallback(() => stack[stack.length - 1]?.id === entryId.current, []);
  useLayoutEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    if (!open) return;
    const entry = { id: nextId++, close: () => closeRef.current() };
    entryId.current = entry.id;
    stack.push(entry);
    changed();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || !isTop()) return;
      event.preventDefault();
      event.stopPropagation();
      entry.close();
    };
    if (dismissOnEscape) document.addEventListener('keydown', onKey, true);
    return () => {
      if (dismissOnEscape) document.removeEventListener('keydown', onKey, true);
      const i = stack.findIndex((e) => e.id === entry.id);
      if (i >= 0) stack.splice(i, 1);
      entryId.current = null;
      changed();
    };
  }, [open, dismissOnEscape, isTop]);
  return isTop;
}

/** Test helper. */
export function _resetOverlayStack(): void {
  stack.length = 0;
  changed();
}
