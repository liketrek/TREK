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
});
