import { offsetMinutesAt, resolveTimeZone } from '../common/timezoneService';
import type { GpxTrackPoint, GpxTrackRead } from '../place-import/place-import.types';
import {
  DAWARICH_TRACK_POINTS_PER_DAY,
  RECORDING_GAP_METERS,
  capLinePoints,
  haversineMetres,
  thinRecordedLine,
  type DawarichTrackSegment,
} from '@trek/shared';

/**
 * Cutting a GPX file into the local days a journey keeps (#3085), the way a
 * day taken over from Dawarich is kept: its pieces apart where the recording
 * has a gap, thinned for the map, each day in one zone.
 *
 * A point names its day by its own time in the zone of where it was recorded,
 * so a trip across zones lands every evening on the right date, unless the
 * caller fixes one zone for the whole file. A point without a time with a zone
 * names no day and is counted, not guessed.
 */

/** A local day of a GPX file, ready to be kept. */
interface GpxDay {
  date: string;
  /** The zone the day is cut in: that of its first point. */
  utcOffsetMinutes: number;
  window: { from: string; to: string };
  segments: DawarichTrackSegment[];
}

interface GpxDayCut {
  days: GpxDay[];
  /** Points that carry no time with a zone. */
  untimedPoints: number;
  /** Points that carry one, whether or not their day was kept. */
  timedPoints: number;
}

/** Minutes east of UTC at a place and an instant. */
type OffsetAt = (lat: number, lng: number, at: number) => number;

/** Silence this long that also ends somewhere else is a gap in the recording, as for Dawarich. */
const GAP_MS = 15 * 60_000;
/** Simplification tolerance in degrees, roughly five metres. */
const EPSILON = 0.00005;
const DAY_MS = 86_400_000;

interface PlacedPoint {
  lat: number;
  lng: number;
  at: number;
  date: string;
  offset: number;
}

/**
 * The days a GPX file covers, earliest first. With `date`, only that local
 * day; with `utcOffsetMinutes`, every point is placed in that one zone instead
 * of the zone of where it was recorded.
 */
export function cutGpxDays(
  read: GpxTrackRead,
  options: { date?: string; utcOffsetMinutes?: number },
  offsetAt: OffsetAt,
): GpxDayCut {
  const runsByDate = new Map<string, PlacedPoint[][]>();
  const keep = (run: PlacedPoint[]) => {
    const first = run[0];
    if (!first) return;
    const runs = runsByDate.get(first.date);
    if (runs) runs.push(run);
    else runsByDate.set(first.date, [run]);
  };

  let untimedPoints = 0;
  let timedPoints = 0;
  for (const segment of read.segments) {
    const timed = segment.filter((point): point is GpxTrackPoint & { at: number } => point.at !== null);
    untimedPoints += segment.length - timed.length;
    timedPoints += timed.length;
    timed.sort((a, b) => a.at - b.at);
    let run: PlacedPoint[] = [];
    for (const point of timed) {
      const offset = options.utcOffsetMinutes ?? offsetAt(point.lat, point.lng, point.at);
      const placed = { ...point, offset, date: new Date(point.at + offset * 60_000).toISOString().slice(0, 10) };
      const last = run[run.length - 1];
      if (last && (last.date !== placed.date || isGap(last, placed))) {
        keep(run);
        run = [];
      }
      run.push(placed);
    }
    keep(run);
  }

  const dates = [...runsByDate.keys()]
    .filter((date) => options.date === undefined || date === options.date)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const days: GpxDay[] = [];
  for (const date of dates) {
    const runs = (runsByDate.get(date) ?? []).sort((a, b) => (a[0]?.at ?? 0) - (b[0]?.at ?? 0));
    const segments = segmentsOf(runs);
    const offset = runs[0]?.[0]?.offset ?? 0;
    if (segments.length === 0) continue;
    const from = Date.parse(`${date}T00:00:00Z`) - offset * 60_000;
    days.push({
      date,
      utcOffsetMinutes: offset,
      window: { from: new Date(from).toISOString(), to: new Date(from + DAY_MS).toISOString() },
      segments,
    });
  }
  return { days, untimedPoints, timedPoints };
}

function isGap(a: PlacedPoint, b: PlacedPoint): boolean {
  return b.at - a.at > GAP_MS && haversineMetres(a.lat, a.lng, b.lat, b.lng) > RECORDING_GAP_METERS;
}

/**
 * The runs of one day as drawable pieces, the day's point budget shared out by
 * how many points each run brought. A run that thins to one point is a fix,
 * not a way, and is left out. A piece's distance is measured on the full run,
 * before thinning shortens it.
 */
function segmentsOf(runs: PlacedPoint[][]): DawarichTrackSegment[] {
  const total = runs.reduce((sum, run) => sum + run.length, 0);
  const segments: DawarichTrackSegment[] = [];
  for (const run of runs) {
    const first = run[0];
    const last = run[run.length - 1];
    if (!first || !last || run.length < 2) continue;
    const budget = Math.max(2, Math.floor((DAWARICH_TRACK_POINTS_PER_DAY * run.length) / total));
    const line = capLinePoints(
      thinRecordedLine(
        run.map((point): [number, number] => [point.lat, point.lng]),
        EPSILON,
      ),
      budget,
    );
    if (line.length < 2) continue;
    let distance = 0;
    for (let i = 1; i < run.length; i++) {
      const a = run[i - 1] as PlacedPoint;
      const b = run[i] as PlacedPoint;
      distance += haversineMetres(a.lat, a.lng, b.lat, b.lng);
    }
    segments.push({
      points: line,
      mode: null,
      startedAt: new Date(first.at).toISOString(),
      endedAt: new Date(last.at).toISOString(),
      distanceMeters: Math.round(distance),
    });
  }
  return segments;
}

/**
 * The offset of where and when a point was recorded, read from the time zone
 * map; UTC where the map names no zone. Zones are looked up per cell of about
 * a kilometre and offsets per zone and hour, so a day of one-second tracking
 * asks each only a few times.
 */
export function recordedZoneOffsets(): OffsetAt {
  const zones = new Map<string, string | null>();
  const offsets = new Map<string, number>();
  return (lat, lng, at) => {
    const cell = `${lat.toFixed(2)},${lng.toFixed(2)}`;
    let zone = zones.get(cell);
    if (zone === undefined) {
      zone = resolveTimeZone(lat, lng);
      zones.set(cell, zone);
    }
    if (!zone) return 0;
    const key = `${zone}|${Math.floor(at / 3_600_000)}`;
    let offset = offsets.get(key);
    if (offset === undefined) {
      offset = offsetMinutesAt(zone, at);
      offsets.set(key, offset);
    }
    return offset;
  };
}
