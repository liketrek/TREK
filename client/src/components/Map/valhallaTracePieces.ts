import { cumulativeMetres, encodePolyline6 } from '@trek/shared';
import { decodePolyline } from './transitGeometry';
import { fillLongStretches } from './valhallaTraceShape';

/**
 * The longest line asked about in one description. Valhalla refuses one past 200 km
 * (`{"error_code":154,"error":"Path distance exceeds the max distance limit: 200000 meters"}`);
 * the rest is room for its way of measuring, which is not quite ours.
 */
const TRACE_MAX_M = 195_000;
/** What the pieces of a longer line aim for, well below the limit: a piece ends on the first point past its length. */
const TRACE_PIECE_M = 150_000;

/** The line in pieces of about one length, so none is a stub, each starting on the point the one before ended at. */
export function cutForTrace(line: readonly [number, number][]): (readonly [number, number][])[] {
  const along = cumulativeMetres(line);
  const last = line.length - 1;
  const total = along[last] ?? 0;
  if (total <= TRACE_MAX_M) return [line];
  const pieceM = total / Math.ceil(total / TRACE_PIECE_M);
  const pieces: (readonly [number, number][])[] = [];
  let start = 0;
  for (let i = 1; i <= last; i += 1) {
    if (i < last && along[i] - along[start] < pieceM) continue;
    pieces.push(line.slice(start, i + 1));
    start = i;
  }
  return pieces;
}

interface TraceAnswer {
  shape: string;
  edges: { begin_shape_index?: unknown; end_shape_index?: unknown }[];
}

function isTraceAnswer(answer: unknown): answer is TraceAnswer {
  const data = answer as { shape?: unknown; edges?: unknown } | null;
  return typeof data?.shape === 'string' && Array.isArray(data.edges);
}

const shifted = (index: unknown, by: number) => (typeof index === 'number' ? index + by : index);

/**
 * The answers of consecutive pieces as the one answer to the whole line: the matched
 * lines run on, and every edge points at its place on the joined one. The point two
 * pieces share is kept once, so a stretch that runs across the cut stays one stretch.
 */
export function joinTraceAnswers(answers: readonly TraceAnswer[]): TraceAnswer {
  const line: [number, number][] = [];
  const edges: TraceAnswer['edges'] = [];
  for (const answer of answers) {
    const matched = decodePolyline(answer.shape, 6);
    const end = line[line.length - 1];
    const shared = end !== undefined && end[0] === matched[0]?.[0] && end[1] === matched[0]?.[1];
    const by = shared ? line.length - 1 : line.length;
    for (const point of shared ? matched.slice(1) : matched) line.push(point);
    for (const edge of answer.edges) {
      edges.push({
        ...edge,
        begin_shape_index: shifted(edge.begin_shape_index, by),
        end_shape_index: shifted(edge.end_shape_index, by),
      });
    }
  }
  return { shape: encodePolyline6(line.map(([lat, lon]) => ({ lat, lon }))), edges };
}

/**
 * Asks about a line in as many pieces as the router's limit makes of it. One after
 * another: a long tour is a dozen questions or more, which sent at once would eat into
 * the relay's allowance for everybody on the instance. All or nothing, since the
 * shares of a line with a piece missing would read as those of the whole; the first
 * piece without an answer ends it, and the rest is not asked. A piece can only end on
 * a point, so a long crossing drawn as one segment gets points to be cut at first.
 */
export async function traceInPieces(
  line: readonly [number, number][],
  ask: (piece: readonly [number, number][]) => Promise<unknown>
): Promise<unknown> {
  const pieces = cutForTrace(fillLongStretches(line));
  if (pieces.length === 1) return ask(line);
  const answers: TraceAnswer[] = [];
  for (const piece of pieces) {
    const answer = await ask(piece);
    if (!isTraceAnswer(answer)) return null;
    answers.push(answer);
  }
  return joinTraceAnswers(answers);
}
