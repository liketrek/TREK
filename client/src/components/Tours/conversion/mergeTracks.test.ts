import {
  cityWalkCreateRequestSchema,
  hikeCreateRequestSchema,
  paddleTourCreateRequestSchema,
  skiTourCreateRequestSchema,
  tourPlanCreateRequestSchema,
} from '@trek/shared';
import { describe, expect, it } from 'vitest';
import type { ZodTypeAny } from 'zod';
import { CONTROL_POINTS_MAX, type TrackPoint } from './gpxConversion';
import {
  controlPointBudget,
  conversionPreview,
  gapsBetween,
  LARGE_GAP_M,
  largeGaps,
  mergedControlPoints,
  mergedTrack,
  mergeFrame,
  minPointsOf,
  pieceTrack,
  routingGrade,
  shouldReverse,
  splitBudget,
  withPieceMoved,
  type TrackPiece,
} from './mergeTracks';

/** A straight line north from `fromLat`, one point every ~11 m, `km` long. */
function northFrom(fromLat: number, km: number, lng = 11): TrackPoint[] {
  const steps = Math.round(km * 90);
  return Array.from({ length: steps + 1 }, (_, i) => ({ lat: fromLat + (i * km) / steps / 111.2, lng }));
}

function piece(placeId: number, track: TrackPoint[], reversed = false): TrackPiece {
  return { placeId, name: `Track ${placeId}`, track, reversed };
}

/** Two kilometres north from 47°, then two more from where a 300 m gap leaves off. */
const firstLeg = northFrom(47, 2);
const secondLeg = northFrom(47 + 2.3 / 111.2, 2);

describe('mergeTracks', () => {
  it('MRG-01: runs a reversed piece backwards and leaves its own track as it was', () => {
    const own = northFrom(47, 1);
    const backwards = pieceTrack(piece(1, own, true));
    expect(backwards[0]).toEqual(own[own.length - 1]);
    expect(backwards[backwards.length - 1]).toEqual(own[0]);
    expect(own[0].lat).toBe(47);
  });

  it('MRG-02: turns a piece whose end lies nearer to where the one before ends', () => {
    const before = piece(1, firstLeg);
    expect(shouldReverse(before, secondLeg)).toBe(false);
    expect(shouldReverse(before, [...secondLeg].reverse())).toBe(true);
  });

  it('MRG-03: keeps the direction of a piece with none before it or no points', () => {
    expect(shouldReverse(undefined, [...secondLeg].reverse())).toBe(false);
    expect(shouldReverse(piece(1, firstLeg), [])).toBe(false);
  });

  it('MRG-04: joins the tracks in order and measures each gap between them', () => {
    const pieces = [piece(1, firstLeg), piece(2, secondLeg)];
    expect(mergedTrack(pieces)).toHaveLength(firstLeg.length + secondLeg.length);
    const [gap] = gapsBetween(pieces);
    expect(gap).toBeGreaterThan(280);
    expect(gap).toBeLessThan(320);
  });

  it('MRG-05: joins the control points so both ends of a gap are points the router goes through', () => {
    const points = mergedControlPoints([piece(1, firstLeg), piece(2, secondLeg)]);
    expect(points[0]).toEqual(firstLeg[0]);
    expect(points).toContainEqual(firstLeg[firstLeg.length - 1]);
    expect(points).toContainEqual(secondLeg[0]);
    expect(points[points.length - 1]).toEqual(secondLeg[secondLeg.length - 1]);
  });

  it('MRG-06: takes a point two pieces share only once', () => {
    const joined = northFrom(47 + 2 / 111.2, 2);
    const points = mergedControlPoints([piece(1, firstLeg), piece(2, joined)]);
    const shared = points.filter((point) => point.lat === joined[0].lat && point.lng === joined[0].lng);
    expect(shared).toHaveLength(1);
  });

  it('MRG-07: plans nothing when one piece is too short, rather than leaving it out', () => {
    expect(mergedControlPoints([piece(1, firstLeg), piece(2, [firstLeg[0]])])).toEqual([]);
  });

  it('MRG-08: moves a piece a place up or down and leaves the list alone at either end', () => {
    const pieces = [piece(1, firstLeg), piece(2, secondLeg), piece(3, firstLeg)];
    expect(withPieceMoved(pieces, 2, -1).map((item) => item.placeId)).toEqual([2, 1, 3]);
    expect(withPieceMoved(pieces, 2, 1).map((item) => item.placeId)).toEqual([1, 3, 2]);
    expect(withPieceMoved(pieces, 1, -1)).toBe(pieces);
    expect(withPieceMoved(pieces, 3, 1)).toBe(pieces);
    expect(withPieceMoved(pieces, 9, 1)).toBe(pieces);
  });

  it('MRG-09: frames the box round every piece, anew only when a piece joins or leaves', () => {
    const east = northFrom(47.1, 1, 11.5);
    const frame = mergeFrame([piece(2, firstLeg), piece(1, east, true)]);
    expect(frame?.points).toEqual([
      [47, 11],
      [east[east.length - 1].lat, 11.5],
    ]);
    expect(mergeFrame([piece(1, east), piece(2, firstLeg)])?.key).toBe(frame?.key);
    expect(mergeFrame([piece(1, east), piece(2, firstLeg), piece(3, secondLeg)])?.key).not.toBe(frame?.key);
    expect(mergeFrame([piece(1, firstLeg)])).toBeNull();
    expect(mergeFrame([piece(1, []), piece(2, [])])).toBeNull();
  });

  /** Whether a schema calls this many points too many, whatever else of the request it refuses. */
  function tooMany(schema: ZodTypeAny, field: string, extra: Record<string, unknown>, count: number): boolean {
    const points = Array.from({ length: count }, (_, i) => ({ lat: 47 + i / 1000, lng: 11, name: `Point ${i}` }));
    const result = schema.safeParse({ ...extra, [field]: points });
    return !result.success && result.error.issues.some((issue) => issue.path[0] === field && issue.code === 'too_big');
  }

  it.each([
    ['hike', hikeCreateRequestSchema, 'waypoints', { name: 'Hike' }],
    ['bike', tourPlanCreateRequestSchema, 'waypoints', { name: 'Ride', activity: 'bike' }],
    ['run', tourPlanCreateRequestSchema, 'waypoints', { name: 'Run', activity: 'run' }],
    ['walk', cityWalkCreateRequestSchema, 'stations', { name: 'Walk' }],
    ['kayak', paddleTourCreateRequestSchema, 'waypoints', { name: 'River', water_context: 'river' }],
    ['ski', skiTourCreateRequestSchema, 'waypoints', { name: 'Ski', discipline: 'touring' }],
  ] as const)(
    "MRG-30: plans a merged %s through no more points than the type's own schema takes",
    (type, schema, field, extra) => {
      const budget = controlPointBudget(type);
      expect(tooMany(schema, field, extra, budget)).toBe(false);
      expect(tooMany(schema, field, extra, budget + 1)).toBe(true);
    }
  );

  it('MRG-34: keeps what one import gets for a type without a cap', () => {
    expect(controlPointBudget('horse')).toBe(CONTROL_POINTS_MAX);
    expect(controlPointBudget(null)).toBe(CONTROL_POINTS_MAX);
    expect(controlPointBudget('toString')).toBe(CONTROL_POINTS_MAX);
  });

  it('MRG-31: splits one budget by length, two points each at least, adding up to the budget', () => {
    const [long, middle, short] = splitBudget([9000, 3000, 1000], 25) ?? [];
    expect(long + middle + short).toBe(25);
    expect(long).toBeGreaterThan(middle);
    expect(middle).toBeGreaterThan(short);
    expect(short).toBeGreaterThanOrEqual(2);
    expect(splitBudget([0, 0], 7)?.reduce((sum, share) => sum + share, 0)).toBe(7);
    expect(splitBudget([1000, 1000, 1000], 5)).toBeNull();
    expect(splitBudget([], 25)).toBeNull();
  });

  it('MRG-32: keeps five long pieces within one budget, each still from its start to its end', () => {
    const pieces = [0, 1, 2, 3, 4].map((n) => piece(n + 1, northFrom(47 + (n * 21) / 111.2, 20, 11 + n * 0.01)));
    const points = mergedControlPoints(pieces, 25);
    expect(points.length).toBeLessThanOrEqual(25);
    for (const own of pieces.map(pieceTrack)) {
      expect(points).toContainEqual({ lat: own[0].lat, lng: own[0].lng });
      expect(points).toContainEqual({ lat: own[own.length - 1].lat, lng: own[own.length - 1].lng });
    }
    expect(mergedControlPoints(pieces, 9)).toEqual([]);
  });

  it('MRG-35: keeps a short loop beside a long track, with points on its way round', () => {
    const radius = 0.24 / 111.2;
    const loop = Array.from({ length: 73 }, (_, i) => ({
      lat: 48 + radius * Math.sin((i * Math.PI) / 36),
      lng: 11 + (radius * Math.cos((i * Math.PI) / 36)) / Math.cos((48 * Math.PI) / 180),
    }));
    expect(minPointsOf(loop)).toBe(5);
    expect(minPointsOf(firstLeg)).toBe(2);
    const points = mergedControlPoints([piece(1, northFrom(47, 100)), piece(2, loop)], 25);
    expect(points.length).toBeLessThanOrEqual(25);
    expect(points.some((point) => point.lng < 11 - 0.001)).toBe(true);
    expect(points.filter((point) => point.lat > 47.99).length).toBeGreaterThanOrEqual(4);
  });

  it('MRG-36: routes with the hardest grade, and never below the default where one import has none', () => {
    expect(routingGrade([2, 5])).toEqual({ difficulty: 5, ungraded: false });
    expect(routingGrade([1, null])).toEqual({ difficulty: 3, ungraded: true });
    expect(routingGrade([5, undefined])).toEqual({ difficulty: 5, ungraded: true });
    expect(routingGrade([1])).toEqual({ difficulty: 1, ungraded: false });
  });

  it('MRG-37: draws the imports, then the suggestion on top of them', () => {
    const [own, other, suggestion]: [number, number][][] = [[[47, 11]], [[48, 11]], [[47, 12]]];
    expect(conversionPreview(own, null, null)).toEqual([own]);
    expect(conversionPreview(own, suggestion, null)).toEqual([own, suggestion]);
    expect(conversionPreview(own, null, [own, other])).toEqual([own, other]);
    expect(conversionPreview(own, suggestion, [own, other])).toEqual([own, other, suggestion]);
  });

  it('MRG-33: flags the gaps longer than the limit, longest first, by the piece they lead into', () => {
    expect(largeGaps([300, LARGE_GAP_M + 500, LARGE_GAP_M, 2500])).toEqual([
      { before: 4, metres: 2500 },
      { before: 2, metres: LARGE_GAP_M + 500 },
    ]);
    expect(largeGaps([])).toEqual([]);
  });
});
