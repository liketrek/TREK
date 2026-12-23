import { elevationGainAlong, haversineMetres, insertionBlock, MAX_TOUR_STAGES } from '@trek/shared';
import type { TourPlannerWaypoint } from '../planner/tourPlannerWaypoints';
import { hasHeights, vertexIndicesOf, withoutStageEnds } from './tourStages';

/**
 * MDT-03: stages suggested along the route, evenly by distance or by climb.
 * Each stage ends at a stop of the tour close to where the share runs out, or
 * at a new stop set on the line there. A fixed leg (a via ferrata, a portage)
 * or a leg drawn by hand is never cut: its stage ends at the leg's start or end
 * instead. The route is the one already planned; a new stop lies on it.
 */

export type StageMeasure = 'distance' | 'gain';

export interface StageTarget {
  measure: StageMeasure;
  /** What one stage should take at most, in metres of distance or of climb. */
  perStage: number;
}

export type AutoStagesResult =
  | { kind: 'staged'; points: TourPlannerWaypoint[]; stages: number; added: number }
  /** The route is not planned for these points yet. */
  | { kind: 'no-route' }
  /** Split by climb, but the line carries no heights. */
  | { kind: 'no-heights' }
  /** The whole tour fits into one stage. */
  | { kind: 'too-short' };

export type StagedPoints = Extract<AutoStagesResult, { kind: 'staged' }>;

/** How far off the even share a stop may lie and still end the stage, as a part of one stage. */
const STOP_TOLERANCE = 0.15;

/** Distance along the line at every vertex, in metres. */
function distanceAlong(line: ReadonlyArray<readonly number[]>): number[] {
  const along = [0];
  for (let i = 1; i < line.length; i++) {
    const [aLat = 0, aLng = 0] = line[i - 1];
    const [bLat = 0, bLng = 0] = line[i];
    along.push(along[i - 1] + haversineMetres(aLat, aLng, bLat, bLng));
  }
  return along;
}

/** What has been covered at every vertex: metres travelled, or metres climbed. */
function measureAlong(line: ReadonlyArray<readonly number[]>, measure: StageMeasure): number[] {
  return measure === 'gain' ? elevationGainAlong(line.map((vertex) => vertex[2] ?? 0)) : distanceAlong(line);
}

/** Whether a stage may end at the point at this index: a stop between start and end. */
function mayEndAt(points: readonly TourPlannerWaypoint[], index: number): boolean {
  return index > 0 && index < points.length - 1 && !points[index].shaping;
}

interface Placement {
  /** An existing point that ends the stage. */
  at?: number;
  /** A new stop on the line, after the point at this index. */
  after?: number;
  vertex?: number;
}

interface Track {
  points: readonly TourPlannerWaypoint[];
  /** The vertex of the line each point lies at. */
  at: number[];
  /** What is covered at each vertex. */
  covered: number[];
  tolerance: number;
}

/** The stop nearest the share's end, if one lies close enough and ends no stage yet. */
function nearbyStop(track: Track, target: number, taken: ReadonlySet<number>): number | null {
  let best: number | null = null;
  let bestOff = Infinity;
  track.points.forEach((_, index) => {
    if (!mayEndAt(track.points, index) || taken.has(index)) return;
    const off = Math.abs(track.covered[track.at[index]] - target);
    if (off <= track.tolerance && off < bestOff) {
      best = index;
      bestOff = off;
    }
  });
  return best;
}

/** Where a stage ends whose share runs out at `target`. */
function placementOf(track: Track, target: number, taken: ReadonlySet<number>): Placement | null {
  const near = nearbyStop(track, target, taken);
  if (near !== null) return { at: near };
  const { points, at, covered } = track;
  const reached = covered.findIndex((value) => value >= target);
  if (reached <= 0) return null;
  // The vertex nearest the share's end, before or after it; the tour's end is no place for a new stop.
  const nearer = target - covered[reached - 1] < covered[reached] - target ? reached - 1 : reached;
  const vertex = nearer === covered.length - 1 ? reached - 1 : nearer;
  if (vertex === 0) return null;
  // The leg the spot lies in: from the last point at or before it.
  let leg = 0;
  for (let i = 0; i < points.length - 1; i++) if (at[i] <= vertex) leg = i;
  if (at[leg] === vertex) return mayEndAt(points, leg) && !taken.has(leg) ? { at: leg } : null;
  if (insertionBlock(points, points[leg].id) === null) return { after: leg, vertex };
  // A fixed or hand-drawn leg stays whole: the stage ends where it starts or where it ends, whichever is nearer.
  const ends = [leg, leg + 1].filter((index) => mayEndAt(points, index) && !taken.has(index));
  ends.sort((a, b) => Math.abs(covered[at[a]] - target) - Math.abs(covered[at[b]] - target));
  return ends.length ? { at: ends[0] } : null;
}

/**
 * The points with stage ends set along the route, every stage end set before
 * taken away first. `newId` names the stops it sets on the line.
 */
export function autoStagedPoints(
  points: readonly TourPlannerWaypoint[],
  line: ReadonlyArray<readonly number[]> | null,
  target: StageTarget,
  newId: () => string
): AutoStagesResult {
  if (!line || line.length < 2 || points.length < 2) return { kind: 'no-route' };
  if (!(target.perStage > 0)) return { kind: 'too-short' };
  if (target.measure === 'gain' && !hasHeights(line)) return { kind: 'no-heights' };
  const covered = measureAlong(line, target.measure);
  const total = covered[covered.length - 1];
  const count = Math.min(MAX_TOUR_STAGES, Math.ceil(total / target.perStage - 1e-9));
  if (!(count >= 2)) return { kind: 'too-short' };

  const base = withoutStageEnds([...points]);
  const share = total / count;
  const track: Track = { points: base, at: vertexIndicesOf(base, line), covered, tolerance: share * STOP_TOLERANCE };
  const ends = new Set<number>();
  const stops = new Map<number, number[]>();
  for (let k = 1; k < count; k++) {
    const placed = placementOf(track, share * k, ends);
    if (placed?.at !== undefined) ends.add(placed.at);
    else if (placed?.after !== undefined && placed.vertex !== undefined) {
      const inLeg = stops.get(placed.after) ?? [];
      // A steep spot can hold the share of two stages; it ends one.
      if (!inLeg.includes(placed.vertex)) stops.set(placed.after, [...inLeg, placed.vertex]);
    }
  }

  const staged: TourPlannerWaypoint[] = [];
  base.forEach((point, index) => {
    staged.push(ends.has(index) ? { ...point, stageEnd: true } : point);
    for (const vertex of stops.get(index) ?? []) {
      const [lat = 0, lng = 0] = line[vertex];
      staged.push({ id: newId(), lat, lng, role: 'via', stageEnd: true });
    }
  });
  const added = staged.length - base.length;
  if (ends.size + added === 0) return { kind: 'too-short' };
  return { kind: 'staged', points: staged, stages: ends.size + added + 1, added };
}
