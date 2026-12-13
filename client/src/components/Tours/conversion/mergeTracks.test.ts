import { describe, expect, it } from 'vitest';
import type { TrackPoint } from './gpxConversion';
import {
  gapsBetween,
  mergeFrame,
  mergedControlPoints,
  mergedTrack,
  pieceTrack,
  shouldReverse,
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
});
