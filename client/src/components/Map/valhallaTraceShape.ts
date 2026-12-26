import { densifyLine } from '../Tours/planner/tourFixedLegs';

/** The most points a description of a line asks about; a longer line is thinned evenly, its ends kept. */
const TRACE_MAX_POINTS = 4000;
/**
 * How a long straight stretch is filled in: `densifyLine` leaves no two points twice this far apart, so
 * none 1 km apart. The matcher leaves out most of the way between two distant points: measured on 50 km
 * of a tour with a ferry drawn as one segment of 13.9 km, 5 km of ferry came back, and 19 km once there
 * were points on the way. One every 1.5 km was enough there; this stays below that.
 */
const TRACE_FILL_M = 500;

/** The line with points put along its long straight stretches; the line itself does not change. */
export function fillLongStretches(line: readonly [number, number][]): [number, number][] {
  return densifyLine(line, TRACE_FILL_M);
}

/** A point as Valhalla takes it. */
export interface TracePoint {
  lat: number;
  lon: number;
}

/**
 * A line as it is sent to be described (`trace_attributes`). Filled in after the thinning, which would
 * take the points out again; they come on top of its limit, no more than two for every kilometre.
 */
export function traceShape(line: readonly [number, number][]): TracePoint[] {
  const step = Math.max(1, Math.ceil(line.length / TRACE_MAX_POINTS));
  const thinned = line.filter((_, index) => index % step === 0 || index === line.length - 1);
  return fillLongStretches(thinned).map(([lat, lon]) => ({ lat, lon }));
}
