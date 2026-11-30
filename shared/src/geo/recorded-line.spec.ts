// RECLINE-001 to RECLINE-004: thinning a recorded line, shared by the Dawarich overlay and the kept days.
import { capLinePoints, thinRecordedLine } from './recorded-line';

import { describe, expect, it } from 'vitest';

describe('thinRecordedLine', () => {
  it('RECLINE-001: leaves a line of two points or fewer alone', () => {
    expect(thinRecordedLine([], 0.00005)).toEqual([]);
    expect(thinRecordedLine([[1, 2]], 0.00005)).toEqual([[1, 2]]);
    expect(
      thinRecordedLine(
        [
          [1, 2],
          [3, 4],
        ],
        0.00005,
      ),
    ).toEqual([
      [1, 2],
      [3, 4],
    ]);
  });

  it('RECLINE-002: drops the points of a straight run and keeps a corner', () => {
    const straight: Array<[number, number]> = Array.from({ length: 50 }, (_, i) => [48 + i * 0.001, 11]);
    expect(thinRecordedLine(straight, 0.00005)).toEqual([
      [48, 11],
      [48 + 49 * 0.001, 11],
    ]);
    const corner: Array<[number, number]> = [
      [48, 11],
      [48.001, 11],
      [48.002, 11],
      [48.002, 11.001],
      [48.002, 11.002],
    ];
    expect(thinRecordedLine(corner, 0.00005)).toEqual([
      [48, 11],
      [48.002, 11],
      [48.002, 11.002],
    ]);
  });

  it('RECLINE-003: thins a line that starts and ends on the same spot', () => {
    const loop: Array<[number, number]> = [
      [48, 11],
      [48.001, 11],
      [48.001, 11.001],
      [48, 11],
    ];
    expect(thinRecordedLine(loop, 0.00005)).toHaveLength(4);
  });
});

describe('capLinePoints', () => {
  it('RECLINE-004: keeps an even stride with the first and the last point', () => {
    const line: Array<[number, number]> = Array.from({ length: 101 }, (_, i) => [i, 0]);
    const capped = capLinePoints(line, 11);
    expect(capped).toHaveLength(11);
    expect(capped[0]).toEqual([0, 0]);
    expect(capped[10]).toEqual([100, 0]);
    expect(capped[5]).toEqual([50, 0]);
    expect(capLinePoints(line, 200)).toBe(line);
    expect(capLinePoints(line, 1)).toBe(line);
  });
});
