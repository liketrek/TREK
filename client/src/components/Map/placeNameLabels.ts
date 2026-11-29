import './placeNames.css';

/**
 * Place names beside the trip map's markers (#2796, discussion #1603).
 *
 * Both renderers draw a place as a DOM marker, so the name rides along as a child of
 * that element and pans with it for free. The renderer only tags the element
 * (`tagPlaceName`); `layoutPlaceNames` then adds or removes the labels and thins
 * them out: a label that would cover a kept label, another place's marker or one of
 * the map's controls is hidden, the selected place and the planned stops win first.
 * A place folded into a cluster has no element, so it has no label either.
 */

export const PLACE_NAME_ATTR = 'data-place-name';
const PRIORITY_ATTR = 'data-place-name-priority';
const LABEL_CLASS = 'trek-place-name';
const HIDDEN_ATTR = 'data-hidden';

/** How strongly a label holds its spot when two collide: selected, then planned, then the rest. */
export type PlaceNamePriority = 0 | 1 | 2;

export function tagPlaceName(el: HTMLElement | null | undefined, name: string, priority: PlaceNamePriority): void {
  if (!el) return;
  el.setAttribute(PLACE_NAME_ATTR, name);
  el.setAttribute(PRIORITY_ATTR, String(priority));
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

// Overlaps nothing: a marker that was not measured cannot push a label away.
const NO_BOX: Box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };

const overlaps = (a: Box, b: Box, gap = 2): boolean =>
  a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;

function ensureLabel(marker: HTMLElement): HTMLElement {
  const name = marker.getAttribute(PLACE_NAME_ATTR) ?? '';
  let label = marker.querySelector<HTMLElement>(`:scope > .${LABEL_CLASS}`);
  if (!label) {
    label = document.createElement('span');
    label.className = LABEL_CLASS;
    label.setAttribute('aria-hidden', 'true');
    marker.appendChild(label);
  }
  // textContent, never markup: the name is the user's own text.
  if (label.textContent !== name) label.textContent = name;
  return label;
}

/**
 * Brings the labels inside `container` in line with `enabled` and hides the ones that
 * collide. `avoid` is what no label may cover beyond the markers themselves: the map's
 * controls, measured by the caller. Cheap enough to run after every move and zoom.
 */
export function layoutPlaceNames(container: HTMLElement | null, enabled: boolean, avoid: readonly Box[] = []): void {
  if (!container) return;
  const markers = Array.from(container.querySelectorAll<HTMLElement>(`[${PLACE_NAME_ATTR}]`));
  if (!enabled) {
    container.querySelectorAll(`.${LABEL_CLASS}`).forEach((label) => label.remove());
    return;
  }
  const frame = container.getBoundingClientRect();
  const markerBoxes = new Map<HTMLElement, Box>();
  for (const marker of markers) {
    const r = marker.getBoundingClientRect();
    markerBoxes.set(marker, { left: r.left, top: r.top, right: r.right, bottom: r.bottom });
  }
  const ordered = markers
    .map((marker, index) => ({ marker, index, priority: Number(marker.getAttribute(PRIORITY_ATTR) ?? 0) }))
    .sort((a, b) => b.priority - a.priority || a.index - b.index);

  const kept: Box[] = [];
  for (const { marker } of ordered) {
    const label = ensureLabel(marker);
    label.removeAttribute(HIDDEN_ATTR);
    const r = label.getBoundingClientRect();
    const box: Box = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    const offFrame =
      box.left < frame.left || box.right > frame.right || box.top < frame.top || box.bottom > frame.bottom;
    const coversMarker = markers.some(
      (other) => other !== marker && overlaps(box, markerBoxes.get(other) ?? NO_BOX, 0)
    );
    const collides =
      offFrame || coversMarker || kept.some((k) => overlaps(box, k)) || avoid.some((a) => overlaps(box, a, 0));
    if (collides) label.setAttribute(HIDDEN_ATTR, '');
    else kept.push(box);
  }
}

/** The boxes of the map controls inside `container` that a label must leave free. */
export function controlBoxes(container: HTMLElement | null, selector: string): Box[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).map((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  });
}

/** What no label may cover: the controls drawn over the map beside it. */
export const PLACE_NAMES_CONTROLS = '.leaflet-control, .mapboxgl-ctrl, .maplibregl-ctrl, button';
