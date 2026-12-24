import { escapeHtml } from '@trek/shared';
import type { TranslationFn } from '../../types';
import type { DayLegLine, DayTourPoint } from './dayMapLines';

/*
 * What both map engines draw the day's lines with (dayLegLayers for GL, DayLinesLeaflet
 * for Leaflet), so the two cannot drift. Fixed colours, as all of the map's paint: they
 * sit on tiles, not on a themed surface.
 */
export const LEG_LINE = '#0a84ff';
/** The dark outline of the arrows on the drive. */
const LEG_EDGE = '#0a5cc2';
/** The light rim every line of the day runs on, which is what keeps two lanes apart. */
export const RIM = '#ffffff';

export const WIDTH = { casing: 8, line: 4.5, walk: 4, tourRim: 8, tour: 3.5, hit: 16 } as const;
/** How much wider the leg or tour being looked at is. */
export const LIFTED = 1.5;
/** What the other legs fade to meanwhile. */
export const DIMMED = 0.25;

/** Pixels between two lanes of one road. */
export const LANE_GAP = 8;
/** GL zooms the lanes open between: further out the passes lie on one line, or every switchback would fray. */
export const LANES_CLOSED_ZOOM = 9;
export const LANES_OPEN_ZOOM = 11.5;
/** Arrows wait until the lanes are apart: on one line those of both ways would point at each other. */
export const ARROWS_ZOOM = 10;
/** A tour's points show from here on, or at any zoom while the tour is picked. */
export const TOUR_POINTS_ZOOM = 13;

export const ARROW_SPACING = 110;
export const ARROW_SIZE = 18;

/** Whether the pointer rests on things at all; a finger only taps, and its emulated moves must not light a leg. */
export const canHover = (): boolean => !window.matchMedia?.('(hover: none)').matches;

/** drive: a white chevron on the blue line; badge: a disc in the line's colour, for lines too thin to carry one. */
export type ArrowKind = 'drive' | 'badge';

const CHEVRON = [
  [7, 5],
  [11, 9],
  [7, 13],
] as const;

/** The arrow pointing east, on a square of ARROW_SIZE. */
export function arrowSvg(kind: ArrowKind, color: string): string {
  const path = CHEVRON.map(([x, y]) => `${x},${y}`).join(' ');
  const stroke = (paint: string, width: number) =>
    `<polyline points="${path}" fill="none" stroke="${paint}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const drawn =
    kind === 'drive'
      ? stroke(LEG_EDGE, 5) + stroke(RIM, 2.4)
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
  if (kind === 'drive') chevron(LEG_EDGE, 5);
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

/**
 * The card a leg answers the pointer with: which stop it leads to, and its figures; null
 * for a leg with neither. The arrow points right in every language, so the ends keep that order.
 */
export function legLabelElement({ ends, detail }: Pick<DayLegLine, 'ends' | 'detail'>): HTMLElement | null {
  if (!ends && !detail) return null;
  const card = document.createElement('div');
  card.className = 'trek-leg-label';
  if (ends) {
    const title = document.createElement('strong');
    title.dir = 'ltr';
    const [from, to] = ends.map((name) => {
      const end = document.createElement('bdi');
      end.textContent = name;
      return end;
    });
    title.append(from, ' → ', to);
    card.append(title);
  }
  if (detail) {
    const figures = document.createElement('span');
    figures.dir = 'auto';
    figures.textContent = detail;
    card.append(figures);
  }
  return card;
}
