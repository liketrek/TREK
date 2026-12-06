import { ReservationEndpoints } from '../../db/entities/ReservationEndpoints.entity';
import type { ReservationEndpointsRepository } from '../../db/repositories/ReservationEndpoints.repository';
import { wallClockInstant } from '../common/timezoneService';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';

interface AtlasFlightRoute {
  /** Airports of the route, ordered alphabetically so A→B and B→A are one route. */
  a: AtlasAirport;
  b: AtlasAirport;
  count: number;
  km: number;
  firstDate: string | null;
  lastDate: string | null;
}

interface AtlasAirport {
  code: string | null;
  name: string;
  lat: number;
  lng: number;
}

export interface AtlasFlights {
  routes: AtlasFlightRoute[];
  airports: Array<AtlasAirport & { count: number }>;
  totals: { flights: number; km: number; airports: number; longestKm: number };
}

const EARTH_KM = 6371;
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

export function greatCircleKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

function airportKey(p: AtlasAirport): string {
  return p.code ? `c:${p.code.toUpperCase()}` : `p:${p.lat.toFixed(2)},${p.lng.toFixed(2)}`;
}

/**
 * The flight map of the Atlas (#2642, #1369): the user's own elapsed, confirmed flights,
 * each consecutive pair of endpoints one leg, legs between the same two airports
 * folded into one route with a count. AirTrail imports land here too, since
 * they arrive as flight reservations.
 */
@Injectable()
export class AtlasFlightsService {
  constructor(@InjectRepository(ReservationEndpoints) private readonly endpoints: ReservationEndpointsRepository) {}

  async flights(userId: number): Promise<AtlasFlights> {
    const now = Date.now();
    const rows = await this.endpoints.listOwnedFlightRoutesForUser(userId);
    return aggregateFlights(rows, (a, b) => hasArrived(a, b, now));
  }
}

type FlightScheduleEndpoint = Awaited<
  ReturnType<ReservationEndpointsRepository['listOwnedFlightRoutesForUser']>
>[number];

function hasArrived(departure: FlightScheduleEndpoint, arrival: FlightScheduleEndpoint, now: number): boolean {
  if (arrival.status !== 'confirmed') return false;
  const date = arrival.local_date ?? departure.local_date;
  if (!date) return false;
  if (arrival.local_date && arrival.local_time && arrival.timezone) {
    const arrivalInstant = wallClockInstant(arrival.local_date, arrival.local_time, arrival.timezone);
    if (arrivalInstant !== null) return arrivalInstant <= now;
  }
  const zone = arrival.timezone ?? departure.timezone ?? 'UTC';
  const endOfDay = wallClockInstant(date, '23:59', zone) ?? wallClockInstant(date, '23:59', 'UTC');
  // An old booking may only name its departure day. Allow for an overnight leg.
  const overnight = arrival.local_date ? 0 : DAY_MS;
  return endOfDay !== null && endOfDay + MINUTE_MS + overnight <= now;
}

interface FlightPoint extends AtlasAirport {
  reservation_id: number;
  local_date: string | null;
}

export function aggregateFlights<T extends FlightPoint>(
  rows: readonly T[],
  includeLeg?: (departure: T, arrival: T) => boolean,
): AtlasFlights {
  const routes = new Map<string, AtlasFlightRoute>();
  const airports = new Map<string, AtlasAirport & { count: number }>();
  let flights = 0;
  let km = 0;
  let longestKm = 0;
  for (let i = 1; i < rows.length; i++) {
    const p = rows[i - 1];
    const q = rows[i];
    if (p.reservation_id !== q.reservation_id) continue;
    if (!Number.isFinite(p.lat) || !Number.isFinite(q.lat)) continue;
    if (includeLeg && !includeLeg(p, q)) continue;
    const a: AtlasAirport = { code: p.code, name: p.name, lat: p.lat, lng: p.lng };
    const b: AtlasAirport = { code: q.code, name: q.name, lat: q.lat, lng: q.lng };
    const ka = airportKey(a);
    const kb = airportKey(b);
    if (ka === kb) continue;
    const [first, second] = ka < kb ? [a, b] : [b, a];
    const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
    const legKm = greatCircleKm(a, b);
    const date = p.local_date ?? q.local_date ?? null;
    const route = routes.get(key);
    if (route) {
      route.count++;
      if (date && (!route.firstDate || date < route.firstDate)) route.firstDate = date;
      if (date && (!route.lastDate || date > route.lastDate)) route.lastDate = date;
    } else {
      routes.set(key, { a: first, b: second, count: 1, km: Math.round(legKm), firstDate: date, lastDate: date });
    }
    for (const [k, ap] of [
      [ka, a],
      [kb, b],
    ] as const) {
      const have = airports.get(k);
      if (have) have.count++;
      else airports.set(k, { ...ap, count: 1 });
    }
    flights++;
    km += legKm;
    longestKm = Math.max(longestKm, legKm);
  }
  return {
    routes: [...routes.values()].sort((x, y) => y.count - x.count),
    airports: [...airports.values()].sort((x, y) => y.count - x.count),
    totals: { flights, km: Math.round(km), airports: airports.size, longestKm: Math.round(longestKm) },
  };
}
