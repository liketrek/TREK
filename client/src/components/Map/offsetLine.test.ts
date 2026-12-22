import { describe, expect, it } from 'vitest';
import { arrowsAlong, offsetLine } from './offsetLine';

const at = (x: number, y: number) => ({ x, y });

describe('offsetLine', () => {
  it('FE-MAP-OFFSET-001: moves a line to the right of its direction, y pointing down', () => {
    expect(offsetLine([at(0, 0), at(100, 0)], 4)).toEqual([at(0, 4), at(100, 4)]);
    expect(offsetLine([at(100, 0), at(0, 0)], 4).map((p) => p.y)).toEqual([-4, -4]);
  });

  it('FE-MAP-OFFSET-002: keeps the distance round a corner and cuts a hairpin', () => {
    const corner = offsetLine([at(0, 0), at(100, 0), at(100, 100)], 4)[1];
    expect(corner.x).toBeCloseTo(96);
    expect(corner.y).toBeCloseTo(4);
    const hairpin = offsetLine([at(0, 0), at(100, 0), at(0, 1)], 4)[1];
    expect(Math.hypot(hairpin.x - 100, hairpin.y)).toBeLessThanOrEqual(8.001);
  });

  it('FE-MAP-OFFSET-003: leaves a line in the middle of its road alone', () => {
    expect(offsetLine([at(0, 0), at(1, 0), at(9, 0)], 0)).toHaveLength(3);
  });
});

it('FE-MAP-OFFSET-004: arrows sit a step apart, turned along the line, only where they are seen', () => {
  const line = [at(0, 0), at(200, 0), at(200, 200)];
  expect(arrowsAlong(line, 100, () => true)).toEqual([
    { x: 50, y: 0, angle: 0 },
    { x: 150, y: 0, angle: 0 },
    { x: 200, y: 50, angle: 90 },
    { x: 200, y: 150, angle: 90 },
  ]);
  expect(arrowsAlong(line, 100, (p) => p.y > 0)).toHaveLength(2);
});
