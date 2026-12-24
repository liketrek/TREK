import { MAX_TOUR_STAGES } from '@trek/shared';
import { describe, expect, it } from 'vitest';
import type { TourPlannerWaypoint } from '../planner/tourPlannerWaypoints';
import { autoStagedPoints } from './autoStages';
import { tourStagesOf } from './tourStages';

const KM_PER_DEGREE = 111.195;

/** A line due north from 47°, one vertex every 100 m, `km` long; heights from `height(km)` where given. */
function northLine(km: number, height?: (atKm: number) => number): number[][] {
  return Array.from({ length: Math.round(km * 10) + 1 }, (_, i) => {
    const atKm = i / 10;
    const vertex = [47 + atKm / KM_PER_DEGREE, 11];
    return height ? [...vertex, height(atKm)] : vertex;
  });
}

/** A point of the tour at `km` along the line. */
function at(id: string, km: number, extra: Partial<TourPlannerWaypoint> = {}): TourPlannerWaypoint {
  return { id, lat: 47 + km / KM_PER_DEGREE, lng: 11, role: 'via', ...extra };
}

function ends(km: number, ...vias: TourPlannerWaypoint[]): TourPlannerWaypoint[] {
  return [at('start', 0, { role: 'start' }), ...vias, at('end', km, { role: 'end' })];
}

let counter = 0;
const newId = () => `new-${++counter}`;

/** Where each stage ends, in km along the line. */
function stageEndsKm(points: readonly TourPlannerWaypoint[]): number[] {
  return points
    .filter((point) => point.stageEnd)
    .map((point) => Math.round((point.lat - 47) * KM_PER_DEGREE * 10) / 10);
}

/** How long each stage came out, in km as the line covers it. */
function stageLengthsKm(points: readonly TourPlannerWaypoint[], km: number): number[] {
  const marks = [0, ...stageEndsKm(points), km];
  return marks.slice(1).map((mark, i) => Math.round((mark - marks[i]) * 10) / 10);
}

const free = { kind: 'free' as const, ref: null, name: null, geometry: [] as [number, number][] };

describe('autoStagedPoints', () => {
  it('MDT-03-35: makes no stage longer than asked, however the stops of the tour lie', () => {
    const cases: [number, number, number[]][] = [
      [100, 50, [57]],
      [120, 40, [35, 85]],
      [120, 60, [68]],
      [60, 20, [17.1, 42.9]],
      [100, 60, []],
    ];
    for (const [km, perStage, stops] of cases) {
      const points = ends(km, ...stops.map((stop, i) => at(`s${i}`, stop)));
      const result = autoStagedPoints(points, northLine(km), { measure: 'distance', perStage: perStage * 1000 }, newId);
      if (result.kind !== 'staged') throw new Error(result.kind);
      expect(Math.max(...stageLengthsKm(result.points, km))).toBeLessThanOrEqual(perStage * 1.01);
      expect(result.over).toBe(false);
    }
  });

  it('MDT-03-36: says when a leg that is never cut makes a stage longer, and when no stage can end at all', () => {
    const drawn = ends(60, at('in', 10, { fixedLeg: free as never }), at('out', 45));
    const result = autoStagedPoints(drawn, northLine(60), { measure: 'distance', perStage: 20_000 }, newId);
    if (result.kind !== 'staged') throw new Error(result.kind);
    expect(stageLengthsKm(result.points, 60)).toEqual([10, 35, 15]);
    expect(result.over).toBe(true);
    const whole = [at('start', 0, { role: 'start', fixedLeg: free as never }), at('end', 100, { role: 'end' })];
    expect(autoStagedPoints(whole, northLine(100), { measure: 'distance', perStage: 30_000 }, newId)).toEqual({
      kind: 'no-place',
    });
  });

  it('MDT-03-37: puts the stop beside a shaping point that lies where the stage runs out', () => {
    const points = ends(60, at('steer', 20, { shaping: true }));
    const result = autoStagedPoints(points, northLine(60), { measure: 'distance', perStage: 20_000 }, newId);
    if (result.kind !== 'staged') throw new Error(result.kind);
    expect(result.stages).toBe(3);
    expect(result.points.find((point) => point.id === 'steer')?.stageEnd).toBeUndefined();
  });

  it('MDT-03-38: splits a line whose vertices lie less than a metre apart', () => {
    const line = Array.from({ length: 6001 }, (_, i) => [47 + (i * 0.5) / 111_195, 11]);
    const result = autoStagedPoints(ends(3), line, { measure: 'distance', perStage: 1_000 }, newId);
    if (result.kind !== 'staged') throw new Error(result.kind);
    expect(stageLengthsKm(result.points, 3)).toEqual([1, 1, 1]);
  });

  it('MDT-03-01: splits a ride evenly and sets new stops on the line where no stop is', () => {
    const result = autoStagedPoints(ends(50), northLine(50), { measure: 'distance', perStage: 20_000 }, newId);
    expect(result.kind).toBe('staged');
    if (result.kind !== 'staged') return;
    expect(result.stages).toBe(3);
    expect(result.added).toBe(2);
    expect(stageEndsKm(result.points)).toEqual([16.7, 33.3]);
    expect(result.points.filter((point) => point.stageEnd).every((point) => point.role === 'via')).toBe(true);
  });

  it('MDT-03-02: ends a stage at a stop close to its share instead of adding one beside it', () => {
    const result = autoStagedPoints(
      ends(50, at('camp', 18)),
      northLine(50),
      { measure: 'distance', perStage: 20_000 },
      newId
    );
    if (result.kind !== 'staged') throw new Error(result.kind);
    expect(result.added).toBe(1);
    expect(result.points.find((point) => point.id === 'camp')?.stageEnd).toBe(true);
  });

  it('MDT-03-03: replaces the stage ends set before and leaves a shaping point alone', () => {
    const points = ends(50, at('old', 5, { stageEnd: true }), at('steer', 17, { shaping: true }));
    const result = autoStagedPoints(points, northLine(50), { measure: 'distance', perStage: 20_000 }, newId);
    if (result.kind !== 'staged') throw new Error(result.kind);
    expect(result.points.find((point) => point.id === 'old')?.stageEnd).toBeUndefined();
    expect(result.points.find((point) => point.id === 'steer')?.stageEnd).toBeUndefined();
    expect(stageEndsKm(result.points)).toEqual([16.7, 33.3]);
  });

  it('MDT-03-04: says so when the tour fits into one stage, has no route or nothing to split', () => {
    expect(autoStagedPoints(ends(15), northLine(15), { measure: 'distance', perStage: 20_000 }, newId)).toEqual({
      kind: 'too-short',
    });
    expect(autoStagedPoints(ends(15), null, { measure: 'distance', perStage: 5_000 }, newId)).toEqual({
      kind: 'no-route',
    });
    expect(autoStagedPoints(ends(15), northLine(15), { measure: 'distance', perStage: 0 }, newId)).toEqual({
      kind: 'too-short',
    });
  });

  it('MDT-03-05: stops at the most stages a tour can have', () => {
    const result = autoStagedPoints(ends(200), northLine(200), { measure: 'distance', perStage: 1_000 }, newId);
    if (result.kind !== 'staged') throw new Error(result.kind);
    expect(result.stages).toBe(MAX_TOUR_STAGES);
    expect(result.over).toBe(true);
  });

  it('MDT-03-06: never cuts a fixed leg, ending the stage where the leg starts or ends', () => {
    const ferrata = { kind: 'ferrata' as const, ref: 'way/1', name: null, geometry: [] as [number, number][] };
    const points = ends(50, at('in', 10, { fixedLeg: ferrata }), at('out', 25));
    const result = autoStagedPoints(points, northLine(50), { measure: 'distance', perStage: 20_000 }, newId);
    if (result.kind !== 'staged') throw new Error(result.kind);
    expect(result.points.find((point) => point.id === 'in')?.stageEnd).toBe(true);
    const ids = result.points.map((point) => point.id);
    expect(ids.indexOf('out') - ids.indexOf('in')).toBe(1);
  });

  it('MDT-03-07: splits by climb where the line carries heights, and not without them', () => {
    // 1000 m up over the first 10 km, then flat: three stages of about 333 m each lie in the climb.
    const line = northLine(30, (km) => Math.min(km, 10) * 100);
    const result = autoStagedPoints(ends(30), line, { measure: 'gain', perStage: 400 }, newId);
    if (result.kind !== 'staged') throw new Error(result.kind);
    expect(result.stages).toBe(3);
    expect(stageEndsKm(result.points)).toEqual([3.3, 6.6]);
    expect(autoStagedPoints(ends(30), northLine(30), { measure: 'gain', perStage: 400 }, newId)).toEqual({
      kind: 'no-heights',
    });
  });

  it('MDT-03-08: keeps the way back of a loop as its last leg', () => {
    const out = northLine(20);
    const line = [...out, ...out.slice(0, -1).reverse()];
    const points = [at('start', 0, { role: 'start' }), at('turn', 20), at('back', 0, { role: 'end' })];
    const result = autoStagedPoints(points, line, { measure: 'distance', perStage: 20_000 }, newId);
    if (result.kind !== 'staged') throw new Error(result.kind);
    expect(result.points[result.points.length - 1].id).toBe('back');
    expect(result.points.find((point) => point.id === 'turn')?.stageEnd).toBe(true);
  });

  it('MDT-03-32: sets no stop on the end of the tour where the line ends in one long stretch', () => {
    // Vertices up to 10 km, then one stretch of 40 km to the end, as a ferry or a sparse line draws it.
    const line = [...northLine(10), [47 + 50 / KM_PER_DEGREE, 11]];
    const result = autoStagedPoints(ends(50), line, { measure: 'distance', perStage: 20_000 }, newId);
    if (result.kind !== 'staged') throw new Error(result.kind);
    expect(stageEndsKm(result.points)).toEqual([10]);
    expect(result.points[result.points.length - 1].id).toBe('end');
  });

  it('MDT-03-09: gives stages that measure what was asked once the route runs through the new stops', () => {
    const line = northLine(50);
    const result = autoStagedPoints(ends(50), line, { measure: 'distance', perStage: 20_000 }, newId);
    if (result.kind !== 'staged') throw new Error(result.kind);
    const stages = tourStagesOf({
      points: result.points,
      line,
      tourType: 'bike',
      routerSeconds: null,
      paddle: null,
      runPaceSecondsPerKm: null,
    });
    expect(stages.map((stage) => Math.round(stage.distanceKm ?? 0))).toEqual([17, 17, 17]);
  });
});
