import type {
  ActivityBookingRow,
  ActivityKeptTourRow,
  ActivityTourRow,
  ImplicitVia,
} from '../../db/repositories/PlaceActivityLinks.repository';
import { badRequest } from '../common/domain-error';
import type { PlaceActivity, PlaceActivityCandidate, PlaceActivitySource } from '@trek/shared';

/**
 * PLC-18, the pure half of the place activities: rows into the wire shape,
 * one activity per target and source, and the candidates left to link.
 */

const bookingKey = (reservationId: number) => `reservation:${reservationId}`;
const tourKey = (tourId: number) => `tour:${tourId}`;
const keptTourKey = (collectionTourId: number) => `collection_tour:${collectionTourId}`;

export function bookingCandidate(row: ActivityBookingRow): PlaceActivityCandidate {
  return {
    key: bookingKey(row.reservation_id),
    type: 'booking',
    origin: { kind: 'trip', trip_id: row.trip_id, trip_title: row.trip_title },
    target: { kind: 'reservation', trip_id: row.trip_id, reservation_id: row.reservation_id },
    title: row.title,
    booking_type: row.type,
    booking_status: row.status,
    tour_type: null,
    starts_at: row.reservation_time,
    ends_at: row.reservation_end_time,
    date: row.date,
    day_number: row.day_number,
  };
}

export function tourCandidate(row: ActivityTourRow): PlaceActivityCandidate {
  return {
    key: tourKey(row.tour_id),
    type: 'tour',
    origin: { kind: 'trip', trip_id: row.trip_id, trip_title: row.trip_title },
    target: { kind: 'tour', trip_id: row.trip_id, tour_id: row.tour_id },
    title: row.title,
    booking_type: null,
    booking_status: null,
    tour_type: row.tour_type,
    starts_at: null,
    ends_at: null,
    date: row.date,
    day_number: row.day_number,
  };
}

export function keptTourCandidate(row: ActivityKeptTourRow): PlaceActivityCandidate {
  return {
    key: keptTourKey(row.collection_tour_id),
    type: 'tour',
    origin: { kind: 'list', collection_id: row.collection_id, collection_name: row.collection_name },
    target: { kind: 'collection_tour', collection_id: row.collection_id, collection_tour_id: row.collection_tour_id },
    title: row.title,
    booking_type: null,
    booking_status: null,
    tour_type: row.tour_type,
    starts_at: null,
    ends_at: null,
    date: null,
    day_number: null,
  };
}

/** What the trip side read for a set of trip places: links, bookings that belong on their own, and tours. */
export interface TripActivityRows {
  linkedBookings: ActivityBookingRow[];
  implicitBookings: (ActivityBookingRow & { via: ImplicitVia })[];
  linkedTours: ActivityTourRow[];
  /** Tours with a station that stands for the place. */
  stationTours: ActivityTourRow[];
}

/** The order an implicit reason is named in when a booking belongs for more than one. */
const VIA_ORDER: readonly ImplicitVia[] = ['place', 'stay', 'plan'];

/**
 * The activities of the trip place `placeId`: every booking linked to it or
 * belonging to it on its own (once, with both flags), then every tour linked
 * to it or with a station for it, the same way. `canUnlink` is whether the
 * reader may change the place's links; only a link can be taken off.
 */
export function tripPlaceActivities(
  source: Extract<PlaceActivitySource, { kind: 'trip' }>,
  rows: TripActivityRows,
  canUnlink: boolean,
): PlaceActivity[] {
  const ofPlace = <T extends { source_id: number }>(list: T[]) =>
    list.filter((row) => row.source_id === source.place_id);
  const bookings = new Map<number, { row: ActivityBookingRow; explicit: boolean; via: ImplicitVia | null }>();
  for (const row of ofPlace(rows.linkedBookings)) {
    bookings.set(row.reservation_id, { row, explicit: true, via: null });
  }
  for (const row of ofPlace(rows.implicitBookings)) {
    const known = bookings.get(row.reservation_id);
    const via = known?.via ?? null;
    const first = via === null || VIA_ORDER.indexOf(row.via) < VIA_ORDER.indexOf(via) ? row.via : via;
    bookings.set(row.reservation_id, { row: known?.row ?? row, explicit: known?.explicit ?? false, via: first });
  }
  const sorted = [...bookings.values()].sort((a, b) => compareBookings(a.row, b.row));
  return [
    ...sorted.map(({ row, explicit, via }) => ({
      ...bookingCandidate(row),
      source,
      explicit,
      implicit_via: via,
      can_unlink: canUnlink && explicit,
    })),
    ...placeTours(ofPlace(rows.linkedTours), ofPlace(rows.stationTours)).map(({ row, explicit, station }) => ({
      ...tourCandidate(row),
      source,
      explicit,
      implicit_via: station ? ('station' as const) : null,
      can_unlink: canUnlink && explicit,
    })),
  ];
}

/** The tours of one place, each once: linked, with a station for the place, or both; by name as read. */
function placeTours(linked: ActivityTourRow[], stations: ActivityTourRow[]) {
  const tours = new Map<number, { row: ActivityTourRow; explicit: boolean; station: boolean }>();
  for (const row of linked) tours.set(row.tour_id, { row, explicit: true, station: false });
  for (const row of stations) {
    const known = tours.get(row.tour_id);
    tours.set(row.tour_id, { row: known?.row ?? row, explicit: known?.explicit ?? false, station: true });
  }
  return [...tours.values()].sort((a, b) => a.row.title.localeCompare(b.row.title) || a.row.tour_id - b.row.tour_id);
}

/** The kept tours linked to the saved place of `source`. */
export function savedPlaceActivities(
  source: Extract<PlaceActivitySource, { kind: 'list' }>,
  rows: ActivityKeptTourRow[],
  canUnlink: boolean,
): PlaceActivity[] {
  return rows
    .filter((row) => row.source_id === source.collection_place_id)
    .map((row) => ({
      ...keptTourCandidate(row),
      source,
      explicit: true,
      implicit_via: null,
      can_unlink: canUnlink,
    }));
}

/** By time as stored (no time last), then by id, the order the repository reads them in. */
function compareBookings(a: ActivityBookingRow, b: ActivityBookingRow): number {
  if (a.reservation_time !== b.reservation_time) {
    if (a.reservation_time === null) return 1;
    if (b.reservation_time === null) return -1;
    return a.reservation_time < b.reservation_time ? -1 : 1;
  }
  return a.reservation_id - b.reservation_id;
}

/** The candidates not yet related to the place: everything whose key is not among `taken`. */
export function remainingCandidates(
  candidates: PlaceActivityCandidate[],
  taken: readonly PlaceActivity[],
): PlaceActivityCandidate[] {
  const keys = new Set(taken.map((activity) => activity.key));
  return candidates.filter((candidate) => !keys.has(candidate.key));
}

/** Each activity once, under the first source it came with, so an entry of All places names it once. */
export function oncePerTarget(activities: PlaceActivity[]): PlaceActivity[] {
  const seen = new Set<string>();
  return activities.filter((activity) => {
    if (seen.has(activity.key)) return false;
    seen.add(activity.key);
    return true;
  });
}

/** What a trip place's link points at: a booking or a tour (the tour's own place) of the trip. */
export type TripActivityTarget = { reservation_id: number } | { tour_id: number };

/** Exactly one of the two ids: the request schema holds it on REST, this on every surface. */
export function tripActivityTargetOf(
  reservationId: number | undefined,
  tourId: number | undefined,
): TripActivityTarget {
  if (reservationId !== undefined && tourId === undefined) return { reservation_id: reservationId };
  if (tourId !== undefined && reservationId === undefined) return { tour_id: tourId };
  throw badRequest('Give either reservation_id or tour_id');
}
