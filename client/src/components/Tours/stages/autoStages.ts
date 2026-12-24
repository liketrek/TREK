import { elevationGainAlong, haversineMetres, insertionBlock, MAX_TOUR_STAGES } from '@trek/shared';
import type { TourPlannerWaypoint } from '../planner/tourPlannerWaypoints';
import { hasHeights, vertexIndicesOf, withoutStageEnds } from './tourStages';

/**
 * MDT-03: stages suggested along the route, evenly by distance or by climb,
 * none longer than asked. Each stage ends at a stop of the tour close to where
 * its share runs out, or at a new stop set on the line there. A fixed leg (a via ferrata, a portage)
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
  /** `over`: some stage is longer than asked, as a leg that is never cut or the most stages a tour has leave no other way. */
  | { kind: 'staged'; points: TourPlannerWaypoint[]; stages: number; added: number; over: boolean }
  /** The route is not planned for these points yet. */
  | { kind: 'no-route' }
  /** Split by climb, but the line carries no heights. */
  | { kind: 'no-heights' }
  /** The whole tour fits into one stage. */
  | { kind: 'too-short' }
  /** No stage can end anywhere along the route: its legs are fixed or drawn by hand. */
  | { kind: 'no-place' };

export type StagedPoints = Extract<AutoStagesResult, { kind: 'staged' }>;

/** How far off the even share a stop may lie and still end the stage, as a part of one stage. */
const STOP_TOLERANCE = 0.15;

/** How much longer than asked a stage may come out, as the line has vertices only every so far. */
const SLACK = 0.01;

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

/** A spot a stage may end at: a stop of the tour (`at`), or a vertex of a leg the router plans, for a new stop. */
interface Spot {
  /** What is covered up to it. */
  covered: number;
  at?: number;
  /** The point whose leg it lies in, and its vertex on the line. */
  after?: number;
  vertex?: number;
}

/** Every spot along the route a stage may end at, in route order. */
function spotsOf(points: readonly TourPlannerWaypoint[], at: readonly number[], covered: readonly number[]): Spot[] {
  const spots: Spot[] = [];
  points.forEach((point, index) => {
    if (mayEndAt(points, index)) spots.push({ covered: covered[at[index]], at: index });
    if (index === points.length - 1 || insertionBlock(points, point.id) !== null) return;
    for (let vertex = at[index] + 1; vertex < at[index + 1]; vertex++)
      spots.push({ covered: covered[vertex], after: index, vertex });
  });
  return spots;
}

/** The spot nearest to `ideal`, the first of those as near to a metre. */
function nearest(spots: readonly Spot[], ideal: number): Spot | undefined {
  const off = (spot: Spot) => Math.abs(spot.covered - ideal);
  const least = spots.reduce((min, spot) => Math.min(min, off(spot)), Infinity);
  return spots.find((spot) => off(spot) <= least + 1);
}

/**
 * Where the stage that starts at `from` ends, with `remaining` stages still to
 * make of the rest. A stop close to its even share ends it, where the stages
 * after it still fit; otherwise the spot nearest that share. None lies past
 * the longest a stage may get, except where a leg that is never cut leaves
 * no other: then its nearer end is taken.
 */
function nextEnd(spots: readonly Spot[], from: number, total: number, remaining: number, perStage: number) {
  const share = (total - from) / remaining;
  const most = Math.max(perStage, share) * (1 + SLACK);
  const ideal = from + share;
  const ahead = spots.filter((spot) => spot.covered > from);
  const within = ahead.filter((spot) => spot.covered <= from + most);
  const near = within.filter(
    (spot) =>
      spot.at !== undefined &&
      Math.abs(spot.covered - ideal) <= share * STOP_TOLERANCE &&
      total - spot.covered <= (remaining - 1) * most
  );
  const best = nearest(near, ideal) ?? nearest(within, ideal);
  const beyond = ahead[within.length];
  if (!best || !beyond) return best ?? beyond;
  const uncut = beyond.covered - best.covered > most;
  return uncut && beyond.covered - ideal < ideal - best.covered ? beyond : best;
}

/**
 * The points with stage ends set along the route, every stage end set before
 * taken away first. `newId` names the stops it sets on the line.
 */
export function autoStagedPoints(
  points: readonly TourPlannerWaypoint[],
  line: ReadonlyArray<readonly number[]> | null,
  { measure, perStage }: StageTarget,
  newId: () => string
): AutoStagesResult {
  if (!line || line.length < 2 || points.length < 2) return { kind: 'no-route' };
  if (!(perStage > 0)) return { kind: 'too-short' };
  if (measure === 'gain' && !hasHeights(line)) return { kind: 'no-heights' };
  const covered = measureAlong(line, measure);
  const total = covered[covered.length - 1];
  const stagesFor = (rest: number) => Math.ceil(rest / perStage - SLACK);
  if (!(stagesFor(total) >= 2)) return { kind: 'too-short' };

  const base = withoutStageEnds([...points]);
  const spots = spotsOf(base, vertexIndicesOf(base, line), covered);
  const ends: Spot[] = [];
  let from = 0;
  let longest = 0;
  while (stagesFor(total - from) >= 2 && ends.length < MAX_TOUR_STAGES - 1) {
    const remaining = Math.min(stagesFor(total - from), MAX_TOUR_STAGES - ends.length);
    const end = nextEnd(spots, from, total, remaining, perStage);
    if (!end) break;
    ends.push(end);
    longest = Math.max(longest, end.covered - from);
    from = end.covered;
  }
  if (!ends.length) return { kind: 'no-place' };
  longest = Math.max(longest, total - from);

  const staged = base.flatMap((point, index): TourPlannerWaypoint[] => [
    ends.some((end) => end.at === index) ? { ...point, stageEnd: true } : point,
    ...ends.flatMap(({ after, vertex }) => {
      if (after !== index || vertex === undefined) return [];
      const [lat = 0, lng = 0] = line[vertex];
      return [{ id: newId(), lat, lng, role: 'via' as const, stageEnd: true }];
    }),
  ]);
  return {
    kind: 'staged',
    points: staged,
    stages: ends.length + 1,
    added: staged.length - base.length,
    over: longest > perStage * (1 + SLACK),
  };
}
