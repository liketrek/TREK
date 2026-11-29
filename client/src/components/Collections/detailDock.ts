import type { CSSProperties } from 'react';

/** A column's measured place in the viewport, which a place sheet docks over. */
export type DockRect = Pick<DOMRect, 'left' | 'width'>;

/**
 * Where a place sheet docks in the desktop split, for a list and for "All places"
 * alike: over the list column beside the map, on the map's start edge when the map
 * has the whole width, and nowhere (a centred sheet) when there is no split.
 */
export function detailDock(
  split: boolean,
  view: 'list' | 'map' | string,
  mapRect: DockRect | null | undefined,
  listRect: DockRect | null | undefined
): DockRect | null {
  if (!split) return null;
  if (view !== 'map') return listRect ?? null;
  if (!mapRect) return null;
  return { left: mapRect.left + 12, width: Math.min(420, mapRect.width - 24) }; // rtl-lint-disable: a measured viewport position, like the list dock
}

/** The docked sheet's own style: the measured column, nothing when it is centred. */
export function dockStyle(rect: DockRect | null | undefined): CSSProperties | undefined {
  if (!rect) return undefined;
  return { left: rect.left, width: rect.width, transform: 'none' }; // rtl-lint-disable: the measured column, not a side of the text
}
