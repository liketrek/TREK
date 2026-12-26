import { cumulativeMetres } from '@trek/shared';
import { describe, expect, it, vi } from 'vitest';
import { encodePolyline } from '../../../tests/helpers/polyline';
import { routeWaysFrom, stretchesOf } from '../Tours/bike/routeWays';
import { cutForTrace, joinTraceAnswers, traceInPieces } from './valhallaTracePieces';

type Line = readonly [number, number][];

/** A line due north, a point every 1.1 km or so. */
const northward = (points: number): [number, number][] => Array.from({ length: points }, (_, i) => [40 + i / 100, 11]);
const lengthOf = (line: Line) => cumulativeMetres(line)[line.length - 1] ?? 0;

/** An answer matched exactly onto the line asked about, one edge per step of it. */
const matchedOn = (line: Line) => ({
  shape: encodePolyline([...line], 6),
  edges: line.slice(1).map((_, i) => ({ begin_shape_index: i, end_shape_index: i + 1, length: 1, use: 'track' })),
});

describe('cutForTrace', () => {
  it('TRACE-PIECES-001: leaves a line below the limit as it is', () => {
    const line = northward(170);
    expect(lengthOf(line)).toBeGreaterThan(180_000);
    expect(cutForTrace(line)).toEqual([line]);
  });

  it('TRACE-PIECES-002: cuts a longer one into even pieces that share their ends and lose no point', () => {
    const line = northward(1980);
    const pieces = cutForTrace(line);
    expect(pieces).toHaveLength(15);
    for (const piece of pieces) {
      expect(lengthOf(piece)).toBeLessThan(155_000);
      expect(lengthOf(piece)).toBeGreaterThan(100_000);
    }
    expect(pieces.flatMap((piece, i) => (i ? piece.slice(1) : piece))).toEqual(line);
    pieces.slice(1).forEach((piece, i) => expect(piece[0]).toEqual(pieces[i][pieces[i].length - 1]));
  });
});

describe('joinTraceAnswers', () => {
  it('TRACE-PIECES-003: moves the edges onto the joined line, the shared point kept once', () => {
    const line = northward(5);
    const joined = joinTraceAnswers([matchedOn(line.slice(0, 3)), matchedOn(line.slice(2))]);
    expect(joined).toEqual(matchedOn(line));
    const ways = routeWaysFrom(joined);
    // One track across the cut is drawn as one stretch.
    expect(ways && stretchesOf(ways, () => true)).toEqual([line]);
  });

  it('TRACE-PIECES-004: keeps both points where the pieces were matched apart, and an edge without its place as it is', () => {
    const line = northward(4);
    const second = {
      ...matchedOn(line.slice(2)),
      edges: [{ begin_shape_index: 0, end_shape_index: 1 }, { length: 2 }],
    };
    const joined = joinTraceAnswers([matchedOn(line.slice(0, 2)), second]);
    expect(routeWaysFrom(joined)?.line).toEqual(line);
    expect(joined.edges.slice(1)).toEqual([{ begin_shape_index: 2, end_shape_index: 3 }, { length: 2 }]);
  });
});

describe('traceInPieces', () => {
  it('TRACE-PIECES-005: hands a short line and its answer through untouched', async () => {
    const line = northward(3);
    const ask = vi.fn().mockResolvedValue({ anything: true });
    await expect(traceInPieces(line, ask)).resolves.toEqual({ anything: true });
    expect(ask.mock.calls).toEqual([[line]]);
  });

  it('TRACE-PIECES-006: a piece without an answer leaves the whole line without one and ends the asking', async () => {
    const ask = vi.fn().mockResolvedValue(matchedOn(northward(3)));
    ask.mockResolvedValueOnce(matchedOn(northward(3))).mockResolvedValueOnce(null);
    await expect(traceInPieces(northward(1980), ask)).resolves.toBeNull();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('TRACE-PIECES-007: cuts a crossing drawn as one segment longer than the limit along its way', async () => {
    const line: [number, number][] = [...northward(100), [43.1, 11], [43.11, 11]];
    const ask = vi.fn(async (piece: Line) => matchedOn(piece));
    const answer = await traceInPieces(line, ask);
    expect(ask).toHaveBeenCalledTimes(3);
    for (const [piece] of ask.mock.calls) expect(lengthOf(piece)).toBeLessThan(155_000);
    expect(lengthOf(routeWaysFrom(answer)?.line ?? [])).toBeCloseTo(lengthOf(line), -2);
  });
});
