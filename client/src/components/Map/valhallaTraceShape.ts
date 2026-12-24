/** The most points a description of a line asks about; a longer line is thinned evenly, its ends kept. */
const TRACE_MAX_POINTS = 4000;

/** A point as Valhalla takes it. */
export interface TracePoint {
  lat: number;
  lon: number;
}

/** A line as it is sent to be described (`trace_attributes`). */
export function traceShape(line: readonly [number, number][]): TracePoint[] {
  const step = Math.max(1, Math.ceil(line.length / TRACE_MAX_POINTS));
  const thinned = line.filter((_, index) => index % step === 0 || index === line.length - 1);
  return thinned.map(([lat, lon]) => ({ lat, lon }));
}
