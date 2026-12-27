import { escapeHtml } from '@trek/shared';
import type { TranslationFn } from '../../types';
import type { DayLegEnd, DayLegLine, DayTourPoint } from './dayMapLines';

/*
 * What both map engines draw the day's lines with (dayLegLayers for GL, DayLinesLeaflet
 * for Leaflet), so the two cannot drift. Fixed colours, as all of the map's paint: they
 * sit on tiles, not on a themed surface.
 */
export const LEG_LINE = '#0a84ff';
/**
 * One per leg of the day, then it repeats. Neighbours are far apart in hue, and each is deep
 * enough for the white arrow on it and to stand out on pale tiles and on satellite pictures.
 */
export const LEG_COLORS = [
  LEG_LINE,
  '#f97316',
  '#9333ea',
  '#16a34a',
  '#ec4899',
  '#0891b2',
  '#dc2626',
  '#a16207',
] as const;
/** The light rim every line of the day runs on, which is what keeps two lanes apart. */
export const RIM = '#ffffff';

/** The widths close up; further out LINE_SCALE takes them down. */
export const WIDTH = { casing: 7.5, line: 4.5, walk: 4, walkRim: 6.5, tourRim: 7.5, tour: 3.5, hit: 16 } as const;

/** From one dot of a walked leg to the next, along the line. */
export const WALK_STEP = 9;

/** Values by GL zoom, straight in between and held beyond the ends. */
export type ZoomStops = readonly (readonly [zoom: number, value: number])[];

/** How much of its width a line has: thin where a whole island is in view, full in the streets. */
export const LINE_SCALE: ZoomStops = [
  [8, 0.45],
  [11, 0.6],
  [14, 0.85],
  [16, 1],
];
/**
 * How much of LANE_GAP lies between two lanes. Closed further out, where the gap would span
 * whole blocks and tangle every bend, and from there as wide as the lines are. Close up they
 * part further, so the arrows of two walks side by side stay apart too.
 */
export const LANE_SCALE: ZoomStops = [
  [11, 0],
  [13, 0.75],
  [14, 0.85],
  [16, 1],
  [18, 1.75],
];

export function atZoom(stops: ZoomStops, zoom: number): number {
  const next = stops.findIndex(([at]) => at >= zoom);
  if (next === -1) return stops[stops.length - 1][1];
  if (next === 0) return stops[0][1];
  const [[from, low], [to, high]] = [stops[next - 1], stops[next]];
  return low + ((high - low) * (zoom - from)) / (to - from);
}

/** How much wider the leg or tour being looked at is. */
export const LIFTED = 1.5;
/** What the other legs fade to meanwhile. */
export const DIMMED = 0.4;

/** Pixels between two lanes of one road. */
export const LANE_GAP = 8;
/** Arrows wait until the lanes are apart: on one line those of both ways would point at each other. */
export const ARROWS_ZOOM = 12;
/** A tour's points show from here on, or at any zoom while the tour is picked. */
export const TOUR_POINTS_ZOOM = 13;

export const ARROW_SPACING = 110;
export const ARROW_SIZE = 18;

/** Whether the pointer rests on things at all; a finger only taps, and its emulated moves must not light a leg. */
export const canHover = (): boolean => !window.matchMedia?.('(hover: none)').matches;

/** drive: a white chevron on the leg's line; badge: a disc in the line's colour, for lines too thin to carry one. */
export type ArrowKind = 'drive' | 'badge';

const CHEVRON = [
  [7, 5],
  [11, 9],
  [7, 13],
] as const;

/** The dark outline of an arrow on the drive: the line's own colour, a third darker. */
function edgeOf(color: string): string {
  const channels = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(color)?.slice(1) ?? ['0a', '5c', 'c2'];
  return `rgb(${channels.map((channel) => Math.round(parseInt(channel, 16) * 0.67)).join(',')})`;
}

/** The arrow pointing east, on a square of ARROW_SIZE. */
export function arrowSvg(kind: ArrowKind, color: string): string {
  const path = CHEVRON.map(([x, y]) => `${x},${y}`).join(' ');
  const stroke = (paint: string, width: number) =>
    `<polyline points="${path}" fill="none" stroke="${paint}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const drawn =
    kind === 'drive'
      ? stroke(edgeOf(color), 5) + stroke(RIM, 2.4)
      : `<circle cx="9" cy="9" r="7.25" fill="${escapeHtml(color)}" stroke="${RIM}" stroke-width="1.5"/>${stroke(RIM, 2)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ARROW_SIZE}" height="${ARROW_SIZE}" viewBox="0 0 18 18">${drawn}</svg>`;
}

/** The same arrow as pixels for a GL map's sprite, at twice the size; null where there is no canvas. */
export function arrowImage(kind: ArrowKind, color: string): ImageData | null {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ARROW_SIZE * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(2, 2);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const chevron = (paint: string, width: number) => {
    ctx.beginPath();
    CHEVRON.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.strokeStyle = paint;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  if (kind === 'drive') chevron(edgeOf(color), 5);
  else {
    ctx.beginPath();
    ctx.arc(9, 9, 7.25, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = RIM;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  chevron(RIM, kind === 'drive' ? 2.4 : 2);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

const TURN_ICON =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';

/** A tour's mark on the map: a dot at a point it was planned through, or the turn where it goes back. */
export function tourMarkHtml(point: DayTourPoint, kind: 'point' | 'turn', color: string, t: TranslationFn): string {
  const label = point.name || (kind === 'turn' ? t('tours.shape.turn') : '');
  const name = label ? `<span class="trek-tour-mark__name">${escapeHtml(label)}</span>` : '';
  return `<span class="trek-tour-mark trek-tour-mark--${kind}" style="--tour-mark:${escapeHtml(color)}"><span class="trek-tour-mark__dot">${kind === 'turn' ? TURN_ICON : ''}</span>${name}</span>`;
}

const MODE_ICONS = {
  walking:
    '<path d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z"/><path d="M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z"/><path d="M16 17h4"/><path d="M4 13h4"/>',
  cycling:
    '<circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/>',
  driving:
    '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>',
  plugin:
    '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
};
const HOTEL_ICON =
  '<path d="M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8"/><path d="M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4"/><path d="M12 4v6"/><path d="M2 18h20"/>';

const icon = (paths: string, size: number) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

const ROUTE_ARROW =
  '<svg width="26" height="10" viewBox="0 0 26 10" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 5h22"/><path d="m19.5 1.5 4 3.5-4 3.5"/></svg>';

const modeIcon = (mode: string) =>
  mode.startsWith('plugin:') ? MODE_ICONS.plugin : (MODE_ICONS[mode as keyof typeof MODE_ICONS] ?? MODE_ICONS.driving);

const part = (name: string, html = '') => {
  const element = document.createElement('span');
  element.className = `trek-leg-label__${name}`;
  element.innerHTML = html;
  return element;
};

/** A leg's end as the map shows it: the number its pin wears, or the bed of the day's hotel. */
function endElement(end: DayLegEnd): HTMLElement {
  if (end.kind === 'hotel') {
    const bed = part('end', icon(HOTEL_ICON, 12));
    bed.role = 'img';
    bed.ariaLabel = end.name;
    return bed;
  }
  const number = part('end');
  number.textContent = end.name;
  return number;
}

/**
 * The card a leg answers the pointer with: its two stops as their pins are numbered, joined
 * in the leg's colour, and how long and how far it is; null for a leg with neither. The
 * arrow points right in every language, so the ends keep that order.
 */
export function legLabelElement({
  ends,
  color,
  mode,
  time,
  distance,
}: Pick<DayLegLine, 'ends' | 'color' | 'mode' | 'time' | 'distance'>): HTMLElement | null {
  if (!ends && !time && !distance) return null;
  const card = document.createElement('div');
  card.className = 'trek-leg-label';
  card.style.setProperty('--leg', color);
  if (ends) {
    const way = part('way');
    way.dir = 'ltr';
    way.append(endElement(ends[0]), part('arrow', ROUTE_ARROW), endElement(ends[1]));
    card.append(way);
  }
  if (time || distance) {
    const figures = part('figures');
    figures.append(part('mode', icon(modeIcon(mode), 14)));
    for (const [name, text] of [
      ['time', time],
      ['distance', distance],
    ]) {
      if (!text) continue;
      const figure = part(name);
      figure.dir = 'auto';
      figure.textContent = text;
      figures.append(figure);
    }
    card.append(figures);
  }
  return card;
}
