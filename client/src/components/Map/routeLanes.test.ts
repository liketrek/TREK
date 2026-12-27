import { describe, expect, it } from 'vitest';
import { laneOffset, laneSections, lineShape, type LatLng } from './routeLanes';

// FE-MAP-LANES-001 onwards

/** A straight line east of a base point, `metres` long with a vertex every 100 m; `north` shifts it sideways. */
function road(fromM: number, toM: number, north = 0): LatLng[] {
  const steps = Math.round(Math.abs(toM - fromM) / 100);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const x = fromM + ((toM - fromM) * i) / steps;
    return [north / 111_320, x / 111_320] as LatLng;
  });
}
/** A one-way track of about `km`, a vertex every 200 m, swinging gently north and south as it runs east. */
function winding(km: number): LatLng[] {
  let north = 0;
  return Array.from({ length: km * 5 }, (_, i) => {
    north += 60 * Math.sin(i / 9);
    return [north / 111_320, (i * 190) / 111_320] as LatLng;
  });
}
const lanes = (sections: { lane: number }[]) => sections.map((section) => section.lane);

describe('laneSections', () => {
  it('FE-MAP-LANES-001: leaves lines that share nothing on their way', () => {
    const [a, b] = laneSections([road(0, 2000), road(0, 2000, 500)]);
    expect(lanes(a)).toEqual([0]);
    expect(lanes(b)).toEqual([0]);
    expect(a[0].coords).toHaveLength(21);
  });

  it('FE-MAP-LANES-002: the way there and the way back each keep to their own right', () => {
    const [out, back] = laneSections([road(0, 2000), road(2000, 0)]);
    expect(lanes(out)).toEqual([1]);
    expect(lanes(back)).toEqual([1]);
  });

  it('FE-MAP-LANES-003: a second drive the same way lies further out', () => {
    const [first, second] = laneSections([road(0, 2000), road(0, 2000)]);
    expect(lanes(first)).toEqual([1]);
    expect(lanes(second)).toEqual([2]);
  });

  it('FE-MAP-LANES-004: changes lane once where the shared part ends, and loses no length', () => {
    const [, second] = laneSections([road(0, 1000), road(0, 2000)]);
    expect(lanes(second)).toEqual([2, 1]);
    const end = second[0].coords[second[0].coords.length - 1];
    expect(second[1].coords[0]).toEqual(end);
    expect(end[1] * 111_320).toBeGreaterThan(950);
    expect(end[1] * 111_320).toBeLessThan(1050);
    expect(second[1].coords[second[1].coords.length - 1]).toEqual(road(0, 2000)[20]);
  });

  it('FE-MAP-LANES-005: a crossing is not a shared way', () => {
    const across: LatLng[] = Array.from({ length: 21 }, (_, i) => [(i - 10) / 1113.2, 0.009]);
    const [a, b] = laneSections([road(0, 2000), across]);
    expect(lanes(a)).toEqual([0]);
    expect(lanes(b)).toEqual([0]);
  });

  it('FE-MAP-LANES-006: keeps left where the other carriageway lies on the right', () => {
    // Eastbound on the northern carriageway, westbound on the southern one: left-hand traffic.
    const [out, back] = laneSections([road(0, 2000, 12), road(2000, 0, 0)]);
    expect(lanes(out)).toEqual([-1]);
    expect(lanes(back)).toEqual([-1]);
  });

  it('FE-MAP-LANES-007: a line that turns round shares with itself', () => {
    const [line] = laneSections([[...road(0, 2000), ...road(2000, 0).slice(1)]]);
    expect(lanes(line)).toEqual([1]);
  });

  it('FE-MAP-LANES-008: answers empty and single-point lines', () => {
    expect(laneSections([])).toEqual([]);
    expect(laneSections([[], [[1, 1]]])).toEqual([[], []]);
  });

  /** A walk with a vertex every 10 m, from one point to the next, in metres east and north. */
  const walk = (...corners: [number, number][]): LatLng[] =>
    corners.slice(1).flatMap(([x, y], i) => {
      const [fromX, fromY] = corners[i];
      const steps = Math.max(1, Math.round(Math.hypot(x - fromX, y - fromY) / 10));
      return Array.from({ length: steps + (i === corners.length - 2 ? 1 : 0) }, (_, k): LatLng => [
        (fromY + ((y - fromY) * k) / steps) / 111_320,
        (fromX + ((x - fromX) * k) / steps) / 111_320,
      ]);
    });

  it('FE-MAP-LANES-016: a walk of 100 m and the next one part where they share a street', () => {
    // Down to the harbour, then back along the same 60 m and on to the west.
    const [there, back] = laneSections([walk([0, 100], [0, 0]), walk([0, 0], [0, 60], [-180, 60])]);
    expect(lanes(there)).toEqual([1]);
    expect(lanes(back)).toEqual([1]);
  });

  it('FE-MAP-LANES-017: a few metres of a short walk count too, one that only meets another at its end does not', () => {
    const [short, on] = laneSections([walk([0, 0], [46, 0]), walk([46, 0], [20, 0], [20, 200])]);
    expect(lanes(short)).toEqual([1]);
    expect(lanes(on)).toEqual([1]);
    const [first, next] = laneSections([walk([0, 0], [100, 0]), walk([100, 0], [100, 240])]);
    expect(lanes(first)).toEqual([0]);
    expect(lanes(next)).toEqual([0]);
  });

  it('FE-MAP-LANES-019: a short walk is not moved aside for the next street over, two drives on a wide road are', () => {
    const [alone] = laneSections([road(0, 300), road(0, 5000, 20)]);
    expect(lanes(alone)).toEqual([0]);
    const [out] = laneSections([road(0, 5000), road(5000, 0, 20)]);
    expect(lanes(out)).not.toEqual([0]);
  });

  it('FE-MAP-LANES-018: a long drive does not hop lanes over a short piece it shares', () => {
    const [, drive] = laneSections([road(2000, 2100), road(0, 5000), road(5000, 0)]);
    expect(lanes(drive)).toEqual([1]);
  });

  it.each([1500, 3000, 6000, 12000])(
    'FE-MAP-LANES-014: a winding one-way track of %i km stays on its road in one piece',
    (km) => {
      const track = winding(km);
      expect(laneSections([track])).toEqual([[{ coords: track, lane: 0 }]]);
    }
  );

  it('FE-MAP-LANES-015: the way back over a very long track still keeps to its own side', () => {
    const track = winding(3000);
    const [out, back] = laneSections([track, [...track].reverse()]);
    expect(lanes(out)).toEqual([1]);
    expect(lanes(back)).toEqual([1]);
  });
});

it('FE-MAP-LANES-009: laneOffset puts lanes a gap apart on either side of the way', () => {
  expect([0, 1, 2, -1].map((lane) => laneOffset(lane, 8))).toEqual([0, 4, 12, -4]);
});

describe('lineShape', () => {
  it('FE-MAP-LANES-010: the same way back is out and back, turning at its far end', () => {
    const { shape, turn } = lineShape([...road(0, 2000), ...road(2000, 0).slice(1)]);
    expect(shape).toBe('out-and-back');
    expect(turn).toEqual(road(0, 2000)[20]);
  });

  it('FE-MAP-LANES-011: a detour on the way out only does not move the turn', () => {
    const detour: LatLng[] = [...road(0, 600), [200 / 111_320, 600 / 111_320], [200 / 111_320, 700 / 111_320]];
    const { shape, turn } = lineShape([...detour, ...road(700, 2000), ...road(2000, 0).slice(1)]);
    expect(shape).toBe('out-and-back');
    expect((turn?.[1] ?? 0) * 111_320).toBeCloseTo(2000, 0);
  });

  it('FE-MAP-LANES-012: another way back is a loop', () => {
    const { shape, turn } = lineShape([...road(0, 1000), ...road(1000, 0, 500), [0, 0]]);
    expect(shape).toBe('loop');
    expect(turn).toBeNull();
  });

  it('FE-MAP-LANES-013: ending elsewhere, or a line too short to tell, is one way', () => {
    expect(lineShape(road(0, 2000)).shape).toBe('one-way');
    expect(lineShape([[0, 0]]).shape).toBe('one-way');
  });
});
