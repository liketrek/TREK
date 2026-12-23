import type { TourWaypoint } from '@trek/shared';
import type { Accommodation, Assignment, Place } from '../../types';
import { parseRenderableRouteGeometry } from '../../utils/routeGeometry';
import { stopNumbersOfDay } from '../Planner/stopNumbers';
import type { DayRouteLeg } from './dayRoutePlan';
import { projectDayItinerary, type TourStageStops } from './dayTourProjection';
import { laneSections, lineShape, type LaneSection, type LatLng } from './routeLanes';
import { resolveTrackColor } from './trackColors';

/** A leg as the maps draw it: beside the legs it shares a road with, and named by its two ends. */
export interface DayLegLine {
  key: string;
  sections: LaneSection[];
  walks: boolean;
  /** What the leg runs between; null where either end has no name. */
  ends: readonly [string, string] | null;
  detail: string;
}

export interface DayTourPoint {
  lat: number;
  lng: number;
  name: string | null;
}

/** A tour as the plan's maps draw it, with where it turns round and the points it was planned through. */
export interface DayTourTrack {
  placeId: number;
  color: string;
  sections: LaneSection[];
  turn: DayTourPoint | null;
  points: DayTourPoint[];
}

const spot = (lat: number, lng: number) => `${lat.toFixed(5)},${lng.toFixed(5)}`;

/** What the day plan and the map both know a leg by: the two points it was asked for. */
export function routeLegKey({ from, to }: { from: readonly [number, number]; to: readonly [number, number] }): string {
  return `${spot(...from)}>${spot(...to)}`;
}

/** Time and distance the way the day plan's pill writes them. */
function legDetail({ segment, walks }: DayRouteLeg): string {
  if (!segment) return '';
  const time = segment.durationText ?? (walks ? segment.walkingText : segment.drivingText);
  return [time, segment.distanceText].filter(Boolean).join('  ');
}

export interface DayStops {
  assignments: readonly Assignment[];
  places: readonly Place[];
  accommodations: readonly Accommodation[];
  toursEnabled: boolean;
  stageStops?: TourStageStops;
}

/**
 * The name of each leg's end: the number its pin wears, or the hotel's name. A place the
 * day visits twice is told apart by the order the legs run in; an end that is neither, a
 * station for one, stays unnamed.
 */
function endNamer({ assignments, places, accommodations, toursEnabled, stageStops }: DayStops) {
  const numbers = stopNumbersOfDay(assignments);
  const stops = projectDayItinerary([...assignments], toursEnabled, places, stageStops)
    .flatMap((item) => {
      const number = numbers.get(item.assignment.id);
      const place = item.assignment.place;
      if (number === undefined || place?.lat == null || place.lng == null) return [];
      const here = spot(place.lat, place.lng);
      return item.kind === 'tour'
        ? [
            {
              number,
              start: item.start ? spot(item.start.lat, item.start.lng) : here,
              end: item.end ? spot(item.end.lat, item.end.lng) : here,
            },
          ]
        : [{ number, start: here, end: here }];
    })
    .sort((a, b) => a.number - b.number);
  const hotels = new Map(
    accommodations.flatMap((stay) =>
      stay.place_lat != null && stay.place_lng != null && stay.place_name
        ? [[spot(stay.place_lat, stay.place_lng), stay.place_name] as const]
        : []
    )
  );
  let reached = 0;
  return (at: LatLng, side: 'start' | 'end', bookend: boolean): string | null => {
    const key = spot(...at);
    if (bookend) return hotels.get(key) ?? null;
    const matches = stops.filter((stop) => stop[side] === key);
    const next = matches.find((stop) => stop.number >= reached) ?? matches[0];
    if (!next) return hotels.get(key) ?? null;
    reached = next.number;
    return String(next.number);
  };
}

export function dayLegLines(legs: readonly DayRouteLeg[], stops: DayStops): DayLegLine[] {
  const nameOf = endNamer(stops);
  const lanes = laneSections(legs.map((leg) => leg.line));
  return legs.map((leg, i) => {
    const bookend = leg.segment?.hotelBookend;
    const from = nameOf(leg.from, 'end', bookend === 'morning');
    const to = nameOf(leg.to, 'start', bookend === 'evening');
    return {
      key: routeLegKey(leg),
      sections: lanes[i],
      walks: leg.walks,
      ends: from && to ? [from, to] : null,
      detail: legDetail(leg),
    };
  });
}

const NEAR_M = 60;

function near(a: { lat: number; lng: number }, b: { lat: number; lng: number }): boolean {
  const x = (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(a.lat - b.lat, x) * 111_320 <= NEAR_M;
}

/** The stops a tour was planned through, without its start (the pin) and the points that only shape its line. */
function tourStops(points: readonly TourWaypoint[], places: readonly Place[], start: DayTourPoint): DayTourPoint[] {
  return points
    .filter((point) => !point.shaping && !near(point, start))
    .map((point) => ({
      lat: point.lat,
      lng: point.lng,
      name: point.name || places.find((place) => place.id === point.linked_place_id)?.name || null,
    }));
}

/** What a tour's track alone says of its line: where it turns, and its two ways side by side where it comes back. */
export interface TourLine {
  start: LatLng;
  turn: LatLng | null;
  sections: LaneSection[];
}

const MAX_KEPT_LINES = 200;
const keptLines = new Map<string, TourLine | null>();

/** Kept by the track: with every tour of a trip on the map, an edit elsewhere must not measure them all again. */
export function tourLine(geometry: string | null | undefined): TourLine | null {
  if (!geometry) return null;
  const kept = keptLines.get(geometry);
  if (kept !== undefined) return kept;
  const line = parseRenderableRouteGeometry(geometry)?.map(([lat, lng]): LatLng => [lat, lng]);
  const read = line ? { start: line[0], turn: lineShape(line).turn, sections: laneSections([line])[0] } : null;
  if (keptLines.size >= MAX_KEPT_LINES) keptLines.clear();
  keptLines.set(geometry, read);
  return read;
}

/** A tour for the plan's map: its line with the stops it was planned through. */
export function dayTourTrack(
  place: Place,
  { start, turn, sections }: TourLine,
  waypoints: readonly TourWaypoint[],
  places: readonly Place[]
): DayTourTrack {
  const stops = tourStops(waypoints, places, { lat: start[0], lng: start[1], name: null });
  const turnPoint = turn && { lat: turn[0], lng: turn[1], name: null };
  const atTurn = turnPoint && stops.find((stop) => near(stop, turnPoint));
  return {
    placeId: place.id,
    color: resolveTrackColor(place),
    sections,
    turn: turnPoint && { ...turnPoint, name: atTurn?.name ?? null },
    points: stops.filter((stop) => stop !== atTurn),
  };
}
