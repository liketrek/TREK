import { cumulativeMetres } from '@trek/shared';
import { describe, expect, it } from 'vitest';
import { traceShape } from './valhallaTraceShape';

describe('traceShape', () => {
  it('TRACE-SHAPE-001: sends a short line point for point', () => {
    expect(
      traceShape([
        [40, 11],
        [40.001, 11.001],
      ])
    ).toEqual([
      { lat: 40, lon: 11 },
      { lat: 40.001, lon: 11.001 },
    ]);
  });

  it('TRACE-SHAPE-002: thins a line of more points than one description takes evenly, its ends kept', () => {
    // A point every metre or so.
    const line = Array.from({ length: 9002 }, (_, i): [number, number] => [40 + i / 1e5, 11]);
    const sent = traceShape(line);
    expect(sent).toHaveLength(3002);
    expect(sent[0]).toEqual({ lat: 40, lon: 11 });
    expect(sent[1]).toEqual({ lat: line[3][0], lon: 11 });
    expect(sent[sent.length - 1]).toEqual({ lat: line[9001][0], lon: 11 });
  });

  it('TRACE-SHAPE-003: puts points along a long straight stretch, after the thinning and with the line itself kept', () => {
    // 4,500 points a metre or so apart, then a crossing of about 14 km in one segment.
    const shore = Array.from({ length: 4500 }, (_, i): [number, number] => [54.5 + i / 1e5, 11.2]);
    const line: [number, number][] = [...shore, [54.67, 11.2]];
    const sent = traceShape(line).map(({ lat, lon }): [number, number] => [lat, lon]);
    const along = cumulativeMetres(sent);
    const lengthOf = (points: [number, number][]) => cumulativeMetres(points)[points.length - 1] ?? 0;
    expect(Math.max(...along.slice(1).map((m, i) => m - along[i]))).toBeLessThanOrEqual(1000);
    expect(sent[0]).toEqual(line[0]);
    expect(sent[sent.length - 1]).toEqual(line[line.length - 1]);
    expect(lengthOf(sent)).toBeCloseTo(lengthOf(line), 0);
    // Every second point of the shore, and the crossing's own on top.
    expect(sent.length).toBeGreaterThan(2250);
    expect(sent.length).toBeLessThan(2300);
  });
});
