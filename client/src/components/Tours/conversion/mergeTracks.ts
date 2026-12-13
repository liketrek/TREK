import { deriveControlPoints, lineLengthMeters, type ControlPointOptions, type TrackPoint } from './gpxConversion';

/**
 * Several imported tracks planned as one tour. Each piece keeps the control
 * points its own track needs, and they are joined end to start: the last point
 * of a piece and the first of the next are both control points, so the router
 * closes the gap between two pieces the way it routes any other leg. Nothing
 * here claims the gaps were ridden; they are measured so the card can say how
 * far was filled in.
 */

/** One imported track in the order it is planned in, run backwards where `reversed`. */
export interface TrackPiece {
  placeId: number;
  name: string;
  track: readonly TrackPoint[];
  reversed: boolean;
}

/** A piece's track in the direction it is planned in. */
export function pieceTrack(piece: TrackPiece): TrackPoint[] {
  return piece.reversed ? [...piece.track].reverse() : [...piece.track];
}

function first(points: readonly TrackPoint[]): TrackPoint | undefined {
  return points[0];
}

function last(points: readonly TrackPoint[]): TrackPoint | undefined {
  return points[points.length - 1];
}

function metresBetween(a: TrackPoint, b: TrackPoint): number {
  return lineLengthMeters([a, b]);
}

/**
 * Whether a piece added after `previous` should run backwards: when its end
 * lies nearer to where `previous` ends than its start does. A piece after none
 * keeps its own direction.
 */
export function shouldReverse(previous: TrackPiece | undefined, track: readonly TrackPoint[]): boolean {
  const from = previous ? last(pieceTrack(previous)) : undefined;
  const start = first(track);
  const end = last(track);
  if (!from || !start || !end) return false;
  return metresBetween(from, end) < metresBetween(from, start);
}

/** The pieces' tracks one after another, in the directions they are planned in. */
export function mergedTrack(pieces: readonly TrackPiece[]): TrackPoint[] {
  return pieces.flatMap(pieceTrack);
}

/** The straight distance, in metres, between the end of each piece and the start of the next. */
export function gapsBetween(pieces: readonly TrackPiece[]): number[] {
  const gaps: number[] = [];
  for (let i = 1; i < pieces.length; i += 1) {
    const end = last(pieceTrack(pieces[i - 1]));
    const start = first(pieceTrack(pieces[i]));
    if (end && start) gaps.push(metresBetween(end, start));
  }
  return gaps;
}

/** Closer than this, in metres, the end of a piece and the start of the next are one point. */
const SAME_POINT_M = 1;

/**
 * The control points of every piece, joined in order. A piece too short to
 * plan from makes the whole set empty, as one track too short does, so the
 * caller says so rather than planning a tour that leaves a piece out.
 */
export function mergedControlPoints(pieces: readonly TrackPiece[], options?: ControlPointOptions): TrackPoint[] {
  const joined: TrackPoint[] = [];
  for (const piece of pieces) {
    const points = deriveControlPoints(pieceTrack(piece), options);
    if (points.length < 2) return [];
    const end = last(joined);
    const start = points[0];
    joined.push(...(end && metresBetween(end, start) < SAME_POINT_M ? points.slice(1) : points));
  }
  return joined;
}

/** The pieces with one moved a place up (-1) or down (+1); the same array when it cannot move. */
export function withPieceMoved<T extends Pick<TrackPiece, 'placeId'>>(
  pieces: readonly T[],
  placeId: number,
  by: -1 | 1
): readonly T[] {
  const from = pieces.findIndex((piece) => piece.placeId === placeId);
  const to = from + by;
  if (from < 0 || to < 0 || to >= pieces.length) return pieces;
  const next = [...pieces];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/** The longest name a tour takes (`tourNameSchema`). */
const MAX_NAME = 255;

/** The name a tour planned from several imports starts with: theirs, in order, cut to what a tour takes. */
export function mergedName(pieces: readonly Pick<TrackPiece, 'name'>[]): string {
  const name = pieces
    .map((piece) => piece.name.trim())
    .filter(Boolean)
    .join(' + ');
  return name.length > MAX_NAME ? `${name.slice(0, MAX_NAME - 1)}…` : name;
}

type Line = [number, number][];

/**
 * The lines the map shows while an import is planned anew: the import (or the
 * imports planned together) beside the routed suggestion, the suggestion last
 * so it draws on top; before it is routed, the imports chosen so their order
 * shows.
 */
export function conversionPreview(own: Line, suggestion: Line | null, imports: Line[] | null): Line[] {
  return suggestion ? [...(imports ?? [own]), suggestion] : (imports ?? [own]);
}

/**
 * What the map frames while imports are planned together: the corners of the
 * box round all their tracks. The key names the imports in, so the map frames
 * again when one joins or leaves but not when they are reordered or turned.
 */
export function mergeFrame(pieces: readonly TrackPiece[]): { key: string; points: Line } | null {
  if (pieces.length < 2) return null;
  let [south, west, north, east] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { lat, lng } of pieces.flatMap((piece) => piece.track)) {
    south = Math.min(south, lat);
    north = Math.max(north, lat);
    west = Math.min(west, lng);
    east = Math.max(east, lng);
  }
  if (!Number.isFinite(south)) return null;
  const ids = pieces.map((piece) => piece.placeId).sort((a, b) => a - b);
  return {
    key: `merge:${ids.join(',')}`,
    points: [
      [south, west],
      [north, east],
    ],
  };
}
