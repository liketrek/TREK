import {
  CITY_WALK_MAX_STATIONS,
  HIKE_MAX_WAYPOINTS,
  MAX_PADDLE_ROUTE_LEGS,
  MAX_SKI_ROUTE_LEGS,
  type TourMaxHikingDifficulty,
} from '@trek/shared';
import { CONTROL_POINTS_MAX, deriveControlPoints, lineLengthMeters, type TrackPoint } from './gpxConversion';

/**
 * Several imported tracks planned as one tour. The pieces share the control
 * points one tour may have, each its share by length, and they are joined end
 * to start: the last point of a piece and the first of the next are both
 * control points, so the router closes the gap between two pieces the way it
 * routes any other leg. Nothing here claims the gaps were ridden; they are
 * measured so the card can say how far was filled in, and flag a long one.
 */

/**
 * The waypoint cap each tour type already has in the shared schemas, start and
 * end included: a hike's points (`hikeWaypointsSchema`), which a bike tour's
 * and a run's plan uses too (`tourPlanCreateRequestSchema`), a city walk's
 * stations, and one more point than a paddle or ski tour's legs. A horse tour
 * has none.
 */
const WAYPOINT_CAPS: Readonly<Record<string, number>> = {
  hike: HIKE_MAX_WAYPOINTS,
  bike: HIKE_MAX_WAYPOINTS,
  run: HIKE_MAX_WAYPOINTS,
  walk: CITY_WALK_MAX_STATIONS,
  kayak: MAX_PADDLE_ROUTE_LEGS + 1,
  ski: MAX_SKI_ROUTE_LEGS + 1,
};

/**
 * The control points a whole merged tour of this type may be planned through,
 * shared by its pieces: its type's cap; a type without one keeps what one
 * import gets.
 */
export function controlPointBudget(tourType: string | null | undefined): number {
  return tourType != null && Object.prototype.hasOwnProperty.call(WAYPOINT_CAPS, tourType)
    ? WAYPOINT_CAPS[tourType]
    : CONTROL_POINTS_MAX;
}

/** Every piece needs its start and its end. */
const POINTS_PER_PIECE_MIN = 2;

/** A loop needs points on its way round too: from its start and end alone the router would leave it out. */
const POINTS_PER_LOOP_MIN = 5;

/** A track whose ends lie closer than this share of its length is a loop. */
const LOOP_SHARE = 0.1;

/** The fewest control points this track can be planned through. */
export function minPointsOf(track: readonly TrackPoint[]): number {
  const [start, end] = [first(track), last(track)];
  if (!start || !end) return POINTS_PER_PIECE_MIN;
  return metresBetween(start, end) < lineLengthMeters(track) * LOOP_SHARE ? POINTS_PER_LOOP_MIN : POINTS_PER_PIECE_MIN;
}

/**
 * The budget split between pieces by their length: each its fewest points
 * (`mins`), the rest by largest remainder of its share, so the parts always
 * add up to the budget. Null where the budget cannot give every piece those.
 */
export function splitBudget(
  lengthsM: readonly number[],
  budget: number,
  mins: readonly number[] = lengthsM.map(() => POINTS_PER_PIECE_MIN)
): number[] | null {
  const n = lengthsM.length;
  const spare = budget - mins.reduce((sum, min) => sum + min, 0);
  if (n === 0 || spare < 0) return null;
  const total = lengthsM.reduce((sum, length) => sum + Math.max(0, length), 0);
  const exact = lengthsM.map((length) => (total > 0 ? (Math.max(0, length) / total) * spare : spare / n));
  const parts = exact.map(Math.floor);
  const order = exact
    .map((value, index) => ({ index, rest: value - Math.floor(value) }))
    .sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (let left = spare - parts.reduce((sum, part) => sum + part, 0), k = 0; left > 0; left -= 1, k += 1) {
    parts[order[k % n].index] += 1;
  }
  return parts.map((part, index) => part + mins[index]);
}

/** One imported track in the order it is planned in, run backwards where `reversed`. */
export interface TrackPiece {
  placeId: number;
  name: string;
  track: readonly TrackPoint[];
  reversed: boolean;
  /** The hiking grade the import carries; null for none. */
  maxDifficulty?: TourMaxHikingDifficulty | null;
}

/** The grade a planned version routes with when an import carries none: the paths a T3 walk may take. */
const DEFAULT_DIFFICULTY: TourMaxHikingDifficulty = 3;

/**
 * The hiking grade imports are routed with: the hardest among them, as every
 * one of them has to be walkable, and at least the default where one has none.
 */
export function routingGrade(grades: readonly (TourMaxHikingDifficulty | null | undefined)[]) {
  const known = grades.map((grade) => grade ?? DEFAULT_DIFFICULTY);
  return {
    difficulty: Math.max(...known) as TourMaxHikingDifficulty,
    /** An import among them has no grade, so a harder one may be tried. */
    ungraded: grades.some((grade) => grade == null),
  };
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

/** The length of what was recorded, in kilometres: every piece's own track, the gaps between them left out. */
export function recordedKm(pieces: readonly TrackPiece[]): number {
  return pieces.reduce((sum, piece) => sum + lineLengthMeters(piece.track), 0) / 1000;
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

/**
 * A gap longer than this, in metres, is flagged before the merge is adopted:
 * the router bridges it on whatever ways it finds, and a missing piece of track
 * then comes back as a long detour on roads.
 */
export const LARGE_GAP_M = 1_000;

/** The gaps worth a look, by the piece they lead into (its place in the order), longest first. */
export function largeGaps(gapsM: readonly number[]): { before: number; metres: number }[] {
  return gapsM
    .map((metres, index) => ({ before: index + 1, metres }))
    .filter((gap) => gap.metres > LARGE_GAP_M)
    .sort((a, b) => b.metres - a.metres);
}

/** Closer than this, in metres, the end of a piece and the start of the next are one point. */
const SAME_POINT_M = 1;

/**
 * The control points of every piece, joined in order, within one budget for
 * the whole tour (`controlPointBudget`), split by length. A piece too short to
 * plan from, or more pieces than the budget has points for, make the
 * whole set empty, as one track too short does, so the caller says so rather
 * than planning a tour that leaves a piece out.
 */
export function mergedControlPoints(pieces: readonly TrackPiece[], budget = CONTROL_POINTS_MAX): TrackPoint[] {
  const tracks = pieces.map(pieceTrack);
  const shares = splitBudget(tracks.map(lineLengthMeters), budget, tracks.map(minPointsOf));
  if (!shares) return [];
  const joined: TrackPoint[] = [];
  for (const [index, track] of tracks.entries()) {
    const points = deriveControlPoints(track, { maxPoints: shares[index] });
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
