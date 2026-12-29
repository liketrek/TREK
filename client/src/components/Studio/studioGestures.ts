import type { BookElement, BookFrame, BookSpread } from '@trek/shared';
import { expandToGroups, isWholeGroup } from '@trek/shared';

/**
 * The geometry behind the sheet's gestures that is worth testing on its own:
 * resizing a box from a handle (with the aspect held on Shift), carrying the
 * frames inside it along, and what a marquee picks.
 */

export type HandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

/** About the smallest thing worth having on a page, in millimetres. */
export const MIN_FRAME_MM = 4;

/** The box around frames. */
export function boxOf(frames: readonly BookFrame[]): BookFrame {
  const x = Math.min(...frames.map((f) => f.x));
  const y = Math.min(...frames.map((f) => f.y));
  const right = Math.max(...frames.map((f) => f.x + f.w));
  const bottom = Math.max(...frames.map((f) => f.y + f.h));
  return { x, y, w: right - x, h: bottom - y };
}

function orientation(degrees: number) {
  const radians = (degrees * Math.PI) / 180;
  // Quarter turns have exact axes. A tiny residual component would make
  // the geometry depend on which side of a snap line we approached from.
  return {
    cos: Math.abs(degrees % 180) === 90 ? 0 : Math.cos(radians),
    sin: degrees % 180 === 0 ? 0 : Math.sin(radians),
  };
}

/** The outer edges on the sheet after a turn around the frame's centre. */
export function visibleFrame(frame: BookFrame, rotation: number): BookFrame {
  if (!rotation) return frame;
  const { cos, sin } = orientation(rotation);
  const w = Math.abs(cos) * frame.w + Math.abs(sin) * frame.h;
  const h = Math.abs(sin) * frame.w + Math.abs(cos) * frame.h;
  return { x: frame.x + (frame.w - w) / 2, y: frame.y + (frame.h - h) / 2, w, h };
}

export function selectionBounds(elements: readonly BookElement[]): BookFrame {
  return boxOf(elements.map((el) => visibleFrame(el.frame, el.rotation)));
}

/** Project the pointer or marquee centre onto the element's own axes. */
function localPoint({ frame, rotation }: BookElement, x: number, y: number) {
  const { cos, sin } = orientation(rotation);
  const dx = x - frame.x - frame.w / 2;
  const dy = y - frame.y - frame.h / 2;
  return { x: dx * cos + dy * sin, y: dy * cos - dx * sin };
}

export function frameContains(el: BookElement, x: number, y: number): boolean {
  const local = localPoint(el, x, y);
  return Math.abs(local.x) <= el.frame.w / 2 && Math.abs(local.y) <= el.frame.h / 2;
}

type SnapEdge = (axis: 'x' | 'y', edge: number, projection: number, size: number) => number;

/**
 * A box dragged by one of its handles by `dx`/`dy` millimetres.
 *
 * The opposite edge stays where it was, and a box never turns inside out: it
 * stops at the minimum size against that edge. With `keepAspect` a corner
 * keeps the box's proportions, following whichever of the two directions the
 * pointer went further in, and an edge handle grows the other side about the
 * middle, the way design tools do it.
 */
export function resizeBox(
  base: BookFrame,
  handle: HandleId,
  by: { dx: number; dy: number },
  keepAspect: boolean,
  { rotation = 0, snap }: { rotation?: number; snap?: SnapEdge } = {}
): BookFrame {
  const side = sidesOf(handle);
  const { cos, sin } = orientation(rotation);
  // On the sheet, these vectors point outwards from the two grabbed sides.
  // Projecting the pointer onto them gives the change in each local dimension.
  const across = side.east ? 1 : side.west ? -1 : 0;
  const down = side.south ? 1 : side.north ? -1 : 0;
  const width = { x: across * cos, y: across * sin };
  const height = { x: -down * sin, y: down * cos };
  const w = base.w + width.x * by.dx + width.y * by.dy;
  const h = base.h + height.x * by.dx + height.y * by.dy;
  const size =
    keepAspect && base.w > 0 && base.h > 0
      ? heldSize(base, side, w, h)
      : { w: Math.max(w, MIN_FRAME_MM), h: Math.max(h, MIN_FRAME_MM) };
  // The centre travels half as far as the dragged sides. This fixes the
  // opposite corner in place even when the size is clamped or snapped.
  const placed = (): BookFrame => {
    const dw = size.w - base.w;
    const dh = size.h - base.h;
    return {
      x: base.x + (width.x * dw + height.x * dh - dw) / 2,
      y: base.y + (width.y * dw + height.y * dh - dh) / 2,
      ...size,
    };
  };
  if (snap && !keepAspect) {
    const align = (dimension: 'w' | 'h', axis: 'x' | 'y', projection: number) => {
      if (!projection) return;
      const bounds = visibleFrame(placed(), rotation);
      const edge = bounds[axis] + (projection > 0 ? bounds[axis === 'x' ? 'w' : 'h'] : 0);
      size[dimension] = snap(axis, edge, projection, size[dimension]);
    };
    // Use each side's strongest axis so a small snap never causes a large
    // resize. If both sides extend the same outer edge, align it last.
    const a = Math.abs(cos) >= Math.abs(sin) ? 'x' : 'y';
    const b = a === 'x' ? 'y' : 'x';
    const shared = width[a] * height[a] > 0;
    if (shared) align('h', b, height[b]);
    align('w', a, width[a]);
    if (!shared) align('h', b, height[b]);
  }
  return placed();
}

interface Sides {
  west: boolean;
  east: boolean;
  north: boolean;
  south: boolean;
}

const sidesOf = (handle: HandleId): Sides => ({
  west: handle.includes('w'),
  east: handle.includes('e'),
  north: handle.includes('n'),
  south: handle.includes('s'),
});

/** The size with the base's proportions kept, never under the minimum on either side. */
function heldSize(base: BookFrame, side: Sides, w: number, h: number): { w: number; h: number } {
  const ratio = base.w / base.h;
  const across = side.west || side.east;
  const down = side.north || side.south;
  // On a corner, whichever way the pointer went further leads and the other follows it.
  const widthLeads = across && (!down || Math.abs(w / base.w - 1) >= Math.abs(h / base.h - 1));
  const width = Math.max(widthLeads ? w : h * ratio, MIN_FRAME_MM, MIN_FRAME_MM * ratio);
  return { w: width, h: width / ratio };
}

/** A member's centre moves with the selection. Its sides scale along their own axes. */
export function mapFrame(frame: BookFrame, from: BookFrame, to: BookFrame, rotation = 0): BookFrame {
  const sx = from.w > 0 ? to.w / from.w : 1;
  const sy = from.h > 0 ? to.h / from.h : 1;
  const { cos, sin } = orientation(rotation);
  // Keep the frame rectangular at its original angle. At a quarter turn
  // the horizontal stretch belongs entirely to the frame's height.
  const w = Math.max(frame.w * Math.hypot(sx * cos, sy * sin), 0.5);
  const h = Math.max(frame.h * Math.hypot(sx * sin, sy * cos), 0.5);
  return {
    x: to.x + (frame.x + frame.w / 2 - from.x) * sx - w / 2,
    y: to.y + (frame.y + frame.h / 2 - from.y) * sy - h / 2,
    w,
    h,
  };
}

/** The rectangle between two points, whichever way it was dragged. */
export function rectBetween(ax: number, ay: number, bx: number, by: number): BookFrame {
  return { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) };
}

const intersects = (a: BookFrame, b: BookFrame) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

const contains = (outer: BookFrame, inner: BookFrame) =>
  outer.x <= inner.x &&
  outer.y <= inner.y &&
  outer.x + outer.w >= inner.x + inner.w &&
  outer.y + outer.h >= inner.y + inner.h;

/** Rectangles must overlap along both the page axes and the element's axes. */
function crossesFrame(el: BookElement, rect: BookFrame): boolean {
  const { frame, rotation } = el;
  if (!intersects(rect, visibleFrame(frame, rotation))) return false;
  if (!rotation) return !contains(frame, rect);
  const centre = localPoint(el, rect.x + rect.w / 2, rect.y + rect.h / 2);
  const { w, h } = visibleFrame(rect, -rotation);
  const local = { x: frame.x + (frame.w - w) / 2 + centre.x, y: frame.y + (frame.h - h) / 2 + centre.y, w, h };
  return intersects(local, frame) && !contains(frame, local);
}

/**
 * What a marquee picks: every element it touches, with its whole group.
 *
 * Locked and hidden elements are left out, as in every design tool. So is an
 * element that holds the whole marquee inside it: a page-sized photo behind
 * everything would otherwise be caught by every marquee drawn over it, which
 * is the one thing nobody drawing one ever wants.
 */
export function marqueeHits(spread: BookSpread, rect: BookFrame): string[] {
  if (rect.w <= 0 && rect.h <= 0) return [];
  const hits = spread.elements
    .filter((e) => !e.locked && !e.hidden)
    .filter((e) => crossesFrame(e, rect))
    .map((e) => e.id);
  return expandToGroups(spread, hits);
}

export const HANDLES: HandleId[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

/** Where each handle sits on its box, as percentages from its top left corner, and the cursor it shows. */
type HandlePlace = Record<'x' | 'y' | 'cursor', string>;

export const HANDLE_POS: Record<HandleId, HandlePlace> = {
  nw: { x: '0%', y: '0%', cursor: 'nwse-resize' },
  n: { x: '50%', y: '0%', cursor: 'ns-resize' },
  ne: { x: '100%', y: '0%', cursor: 'nesw-resize' },
  e: { x: '100%', y: '50%', cursor: 'ew-resize' },
  se: { x: '100%', y: '100%', cursor: 'nwse-resize' },
  s: { x: '50%', y: '100%', cursor: 'ns-resize' },
  sw: { x: '0%', y: '100%', cursor: 'nesw-resize' },
  w: { x: '0%', y: '50%', cursor: 'ew-resize' },
};

/** What the selection is, for the chrome: several, their box, one whole group, anything movable. */
export function selectionShape(spread: BookSpread, sel: readonly BookElement[]) {
  const many = sel.length > 1;
  return {
    many,
    box: many ? selectionBounds(sel) : null,
    asGroup:
      many &&
      isWholeGroup(
        spread,
        sel.map((e) => e.id)
      ),
    anyMovable: sel.some((e) => !e.locked),
  };
}

/** The outline class of one selected element: quieter as a member of several, marked when picked inside its group. */
export function selectClass(many: boolean, el: BookElement, enteredGroup: string | null): string {
  const inside = el.group !== undefined && el.group === enteredGroup;
  return ['st-select', many ? 'is-member' : '', inside ? 'is-inside' : ''].filter(Boolean).join(' ');
}
