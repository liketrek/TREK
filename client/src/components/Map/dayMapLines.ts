import type { TourWaypoint } from '@trek/shared';
import type { Accommodation, Assignment, Place, RouteSegment } from '../../types';
import { stopNumbersOfDay } from '../Planner/stopNumbers';
import { vertexIndicesOf } from '../Tours/stages/tourStages';
import { projectDayItinerary, type TourStageStops } from './dayTourProjection';
import { laneSections, lineShape, type LaneSection, type LatLng } from './routeLanes';
import { resolveTrackColor } from './trackColors';

/** One leg of the day's route as it was routed: its road, and its figures where the router gave some. */
export interface DayRouteLeg {
  line: LatLng[];
  walks: boolean;
  from: LatLng;
  to: LatLng;
  segment: RouteSegment | null;
}

/** A leg as the maps draw it: beside the legs it shares a road with, and named by its two ends. */
export interface DayLegLine {
  key: string;
  sections: LaneSection[];
  walks: boolean;
  title: string;
  detail: string;
}

export interface DayTourPoint {
  lat: number;
  lng: number;
  name: string | null;
}

/** A tour of the day as the maps draw it, with where it turns round and the points it was planned through. */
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

/** The road of a chain of stops cut at its stops; the whole of it for a single leg. */
export function legLines(line: LatLng[], stops: readonly { lat: number; lng: number }[]): LatLng[][] {
  if (stops.length <= 2) return [line];
  const inner = vertexIndicesOf(stops.slice(1, -1), line);
  const at = [0, ...inner, line.length - 1];
  return at.slice(1).map((end, i) => line.slice(at[i], end + 1));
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
      title: from && to ? `${from} → ${to}` : '',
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

/** A tour's line for the day's map: its two ways side by side where it comes back the way it went. */
export function dayTourTrack(
  place: Place,
  line: LatLng[],
  waypoints: readonly TourWaypoint[],
  places: readonly Place[]
): DayTourTrack {
  const { turn } = lineShape(line);
  const stops = tourStops(waypoints, places, { lat: line[0][0], lng: line[0][1], name: null });
  const turnPoint = turn && { lat: turn[0], lng: turn[1], name: null };
  const atTurn = turnPoint && stops.find((stop) => near(stop, turnPoint));
  return {
    placeId: place.id,
    color: resolveTrackColor(place),
    sections: laneSections([line])[0],
    turn: turnPoint && { ...turnPoint, name: atTurn?.name ?? null },
    points: stops.filter((stop) => stop !== atTurn),
  };
}
