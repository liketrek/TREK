import type { PlaceActivityLinks } from '../entities/PlaceActivityLinks.entity';
import type { DB } from '../kysely/db';
import { accommodationIdMatches } from './_shared/reservation-accommodation';
import { TrekRepository } from './_shared/trek-repository';

type PlaceActivityDB = Pick<
  DB,
  | 'place_activity_links'
  | 'places'
  | 'reservations'
  | 'tours'
  | 'days'
  | 'day_assignments'
  | 'day_accommodations'
  | 'tour_waypoints'
  | 'trips'
  | 'collection_places'
  | 'collection_tours'
  | 'collections'
>;

/** Kysely cannot bind an empty IN list and no row has the id 0, so none reads as this. */
const idsOrNone = (ids: readonly number[]): number[] => (ids.length > 0 ? [...ids] : [0]);

/** A booking as the place detail shows it, with the place it is shown for (`source_id`). */
export interface ActivityBookingRow {
  source_id: number;
  trip_id: number;
  trip_title: string;
  reservation_id: number;
  title: string;
  type: string | null;
  status: string | null;
  reservation_time: string | null;
  reservation_end_time: string | null;
  date: string | null;
  day_number: number | null;
}

/** A tour of a trip (its own place) as the place detail shows it. */
export interface ActivityTourRow {
  source_id: number;
  trip_id: number;
  trip_title: string;
  tour_id: number;
  title: string;
  tour_type: string;
  date: string | null;
  day_number: number | null;
}

/** A tour kept in a list as the saved place detail shows it. */
export interface ActivityKeptTourRow {
  source_id: number;
  collection_id: number;
  collection_name: string;
  collection_tour_id: number;
  title: string;
  tour_type: string;
}

/** A trip place with the trip it is in. */
interface ActivityTripPlaceRow {
  id: number;
  trip_id: number;
}

/** A saved place with the list it is in. */
export interface ActivitySavedPlaceRow {
  id: number;
  collection_id: number;
}

/** Why a booking belongs to a place without a link: it names the place, its stay or its plan entry. */
export type ImplicitVia = 'place' | 'stay' | 'plan';

const num = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));

function tourRowOf(row: {
  source_id: unknown;
  trip_id: number;
  trip_title: string;
  tour_id: number;
  title: string;
  tour_type: string;
  date: string | null;
  day_number: unknown;
}): ActivityTourRow {
  return { ...row, source_id: Number(row.source_id), date: row.date ?? null, day_number: num(row.day_number) };
}

function bookingRowOf(row: {
  source_id: unknown;
  trip_id: number;
  trip_title: string;
  reservation_id: number;
  title: string;
  type: string | null;
  status: string | null;
  reservation_time: string | null;
  reservation_end_time: string | null;
  date: string | null;
  day_number: unknown;
}): ActivityBookingRow {
  return { ...row, source_id: Number(row.source_id), day_number: num(row.day_number) };
}

/**
 * `place_activity_links` (PLC-18): the bookings and tours a place names, and
 * the reads the place detail needs around them (the bookings that name the
 * place themselves, the candidates of its trip or list). Every method takes
 * ids the caller checked; who may see or change what is decided in the
 * service, never here.
 */
export class PlaceActivityLinksRepository extends TrekRepository<PlaceActivityLinks> {
  private db() {
    return this.kysely<PlaceActivityDB>();
  }

  /** The trip place `placeId` of the trip `tripId`, or undefined. */
  async tripPlace(tripId: number, placeId: number): Promise<ActivityTripPlaceRow | undefined> {
    return this.db()
      .selectFrom('places')
      .select(['id', 'trip_id'])
      .where('id', '=', placeId)
      .where('trip_id', '=', tripId)
      .executeTakeFirst();
  }

  /** The saved place `id` with its list, or undefined. */
  async savedPlace(id: number): Promise<ActivitySavedPlaceRow | undefined> {
    return this.db()
      .selectFrom('collection_places')
      .select(['id', 'collection_id'])
      .where('id', '=', id)
      .executeTakeFirst();
  }

  /** Whether the booking `reservationId` is one of the trip's. */
  async bookingInTrip(tripId: number, reservationId: number): Promise<boolean> {
    const row = await this.db()
      .selectFrom('reservations')
      .select('id')
      .where('id', '=', reservationId)
      .where('trip_id', '=', tripId)
      .executeTakeFirst();
    return row !== undefined;
  }

  /** Whether `tourId` is a tour (its own place) of the trip. */
  async tourInTrip(tripId: number, tourId: number): Promise<boolean> {
    const row = await this.db()
      .selectFrom('tours as t')
      .innerJoin('places as p', 'p.id', 't.place_id')
      .select('t.place_id')
      .where('t.place_id', '=', tourId)
      .where('p.trip_id', '=', tripId)
      .executeTakeFirst();
    return row !== undefined;
  }

  /** Whether `tourId` is a tour kept in the list. */
  async keptTourInList(collectionId: number, tourId: number): Promise<boolean> {
    const row = await this.db()
      .selectFrom('collection_tours')
      .select('id')
      .where('id', '=', tourId)
      .where('collection_id', '=', collectionId)
      .executeTakeFirst();
    return row !== undefined;
  }

  /** Links an activity to the place; answers whether a new link was made (a second link of the same pair keeps the first). */
  async link(
    target:
      | { place_id: number; reservation_id: number }
      | { place_id: number; tour_place_id: number }
      | { collection_place_id: number; collection_tour_id: number },
    userId: number,
  ): Promise<boolean> {
    const row = await this.db()
      .insertInto('place_activity_links')
      .values({ ...target, linked_by: userId })
      .onConflict((oc) => oc.doNothing())
      .returning('id')
      .executeTakeFirst();
    return row !== undefined;
  }

  /** The links of the trip places `placeIds` to bookings and tours, for a trip copy. */
  async tripLinks(
    placeIds: readonly number[],
  ): Promise<{ place_id: number; reservation_id: number | null; tour_place_id: number | null }[]> {
    const rows = await this.db()
      .selectFrom('place_activity_links')
      .select(['place_id', 'reservation_id', 'tour_place_id'])
      .where('place_id', 'in', idsOrNone(placeIds))
      .orderBy('id')
      .execute();
    return rows.map((row) => ({
      place_id: Number(row.place_id),
      reservation_id: num(row.reservation_id),
      tour_place_id: num(row.tour_place_id),
    }));
  }

  /** Inserts links of trip places to bookings or tours in one statement; a link that exists already stays. */
  async linkTripMany(
    rows: readonly { place_id: number; reservation_id: number | null; tour_place_id: number | null }[],
    userId: number,
  ): Promise<void> {
    if (rows.length === 0) return;
    await this.db()
      .insertInto('place_activity_links')
      .values(rows.map((row) => ({ ...row, linked_by: userId })))
      .onConflict((oc) => oc.doNothing())
      .execute();
  }

  /** Takes the link of the trip place to a booking or a tour off; answers whether there was one. */
  async unlinkTrip(placeId: number, target: { reservation_id: number } | { tour_place_id: number }): Promise<boolean> {
    let query = this.db().deleteFrom('place_activity_links').where('place_id', '=', placeId);
    query =
      'reservation_id' in target
        ? query.where('reservation_id', '=', target.reservation_id)
        : query.where('tour_place_id', '=', target.tour_place_id);
    const result = await query.executeTakeFirst();
    return Number(result.numDeletedRows) > 0;
  }

  /** Takes the link of the saved place to a kept tour off; answers whether there was one. */
  async unlinkSaved(collectionPlaceId: number, collectionTourId: number): Promise<boolean> {
    const result = await this.db()
      .deleteFrom('place_activity_links')
      .where('collection_place_id', '=', collectionPlaceId)
      .where('collection_tour_id', '=', collectionTourId)
      .executeTakeFirst();
    return Number(result.numDeletedRows) > 0;
  }

  /** The bookings the trip places `placeIds` are linked to. */
  async linkedBookings(placeIds: readonly number[]): Promise<ActivityBookingRow[]> {
    const rows = await this.bookingQuery()
      .innerJoin('place_activity_links as l', 'l.reservation_id', 'r.id')
      .select('l.place_id as source_id')
      .where('l.place_id', 'in', idsOrNone(placeIds))
      .execute();
    return rows.map(bookingRowOf);
  }

  /**
   * The bookings that belong to the trip places `placeIds` without a link:
   * one naming the place, one booked against a stay at the place, one tied
   * to a plan entry of the place. A booking can belong for more than one reason.
   */
  async implicitBookings(placeIds: readonly number[]): Promise<(ActivityBookingRow & { via: ImplicitVia })[]> {
    const ids = idsOrNone(placeIds);
    const platform = this.getEntityManager().getPlatform();
    const named = await this.bookingQuery().select('r.place_id as source_id').where('r.place_id', 'in', ids).execute();
    const stays = await this.bookingQuery()
      .innerJoin('day_accommodations as a', (join) =>
        join.on((eb) => accommodationIdMatches(platform, eb, 'r.accommodation_id', 'a.id')),
      )
      .select('a.place_id as source_id')
      .where('a.place_id', 'in', ids)
      .execute();
    const planned = await this.bookingQuery()
      .innerJoin('day_assignments as da', 'da.id', 'r.assignment_id')
      .select('da.place_id as source_id')
      .where('da.place_id', 'in', ids)
      .execute();
    const tag = (via: ImplicitVia) => (row: Parameters<typeof bookingRowOf>[0]) => ({ ...bookingRowOf(row), via });
    return [...named.map(tag('place')), ...stays.map(tag('stay')), ...planned.map(tag('plan'))];
  }

  /** Every booking of the trip, for the candidates; `source_id` is 0. */
  async tripBookings(tripId: number): Promise<ActivityBookingRow[]> {
    const rows = await this.bookingQuery().where('r.trip_id', '=', tripId).execute();
    return rows.map((row) => bookingRowOf({ ...row, source_id: 0 }));
  }

  /** The tours the trip places `placeIds` are linked to. */
  async linkedTours(placeIds: readonly number[]): Promise<ActivityTourRow[]> {
    const rows = await this.tourQuery()
      .innerJoin('place_activity_links as l', 'l.tour_place_id', 't.place_id')
      .select('l.place_id as source_id')
      .where('l.place_id', 'in', idsOrNone(placeIds))
      .execute();
    return rows.map(tourRowOf);
  }

  /** The tours with a station that stands for one of the trip places `placeIds`, once per tour and place. */
  async implicitTours(placeIds: readonly number[]): Promise<ActivityTourRow[]> {
    const rows = await this.tourQuery()
      .innerJoin('tour_waypoints as w', 'w.place_id', 't.place_id')
      .select('w.linked_place_id as source_id')
      .where('w.linked_place_id', 'in', idsOrNone(placeIds))
      .execute();
    // Several stations of one tour can stand for the same place; DISTINCT would
    // refuse the ORDER BY on lower(name) on Postgres, so the pairs are kept once here.
    const seen = new Set<string>();
    return rows.map(tourRowOf).filter((row) => {
      const key = `${row.tour_id}:${row.source_id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  /** Every tour of the trip, for the candidates; `source_id` is 0. */
  async tripTours(tripId: number): Promise<ActivityTourRow[]> {
    const rows = await this.tourQuery().where('tp.trip_id', '=', tripId).execute();
    return rows.map((row) => tourRowOf({ ...row, source_id: 0 }));
  }

  /**
   * The kept tours the saved places `collectionPlaceIds` are linked to, of the
   * list each place is in now: a place moved to another list keeps the links
   * of its old one unread, and has them again when it moves back.
   */
  async linkedKeptTours(collectionPlaceIds: readonly number[]): Promise<ActivityKeptTourRow[]> {
    const rows = await this.db()
      .selectFrom('place_activity_links as l')
      .innerJoin('collection_places as cp', 'cp.id', 'l.collection_place_id')
      .innerJoin('collection_tours as ct', (join) =>
        join.onRef('ct.id', '=', 'l.collection_tour_id').onRef('ct.collection_id', '=', 'cp.collection_id'),
      )
      .innerJoin('collections as c', 'c.id', 'ct.collection_id')
      .select([
        'l.collection_place_id as source_id',
        'ct.collection_id',
        'c.name as collection_name',
        'ct.id as collection_tour_id',
        'ct.name as title',
        'ct.tour_type',
      ])
      .where('l.collection_place_id', 'in', idsOrNone(collectionPlaceIds))
      .orderBy((eb) => eb.fn<string>('lower', ['ct.name']))
      .orderBy('ct.id')
      .execute();
    return rows.map((row) => ({ ...row, source_id: Number(row.source_id) }));
  }

  /** Every tour kept in the list, for the candidates; `source_id` is 0. */
  async keptTours(collectionId: number): Promise<ActivityKeptTourRow[]> {
    const rows = await this.db()
      .selectFrom('collection_tours as ct')
      .innerJoin('collections as c', 'c.id', 'ct.collection_id')
      .select([
        'ct.collection_id',
        'c.name as collection_name',
        'ct.id as collection_tour_id',
        'ct.name as title',
        'ct.tour_type',
      ])
      .where('ct.collection_id', '=', collectionId)
      .orderBy((eb) => eb.fn<string>('lower', ['ct.name']))
      .orderBy('ct.id')
      .execute();
    return rows.map((row) => ({ ...row, source_id: 0 }));
  }

  /** The booking columns the place detail shows, by time (none last), then by id. */
  private bookingQuery() {
    return (
      this.db()
        .selectFrom('reservations as r')
        .innerJoin('trips as tr', 'tr.id', 'r.trip_id')
        .leftJoin('days as d', 'd.id', 'r.day_id')
        .select([
          'r.trip_id',
          'tr.title as trip_title',
          'r.id as reservation_id',
          'r.title',
          'r.type',
          'r.status',
          'r.reservation_time',
          'r.reservation_end_time',
          'd.date',
          'd.day_number',
        ])
        // Without a time last on both engines (SQLite sorts NULL first, Postgres last).
        .orderBy((eb) => eb.case().when('r.reservation_time', 'is', null).then(eb.lit(1)).else(eb.lit(0)).end())
        .orderBy('r.reservation_time')
        .orderBy('r.id')
    );
  }

  /** The tour columns the place detail shows, with the first day it is planned on, by name, then by id. */
  private tourQuery() {
    return this.db()
      .selectFrom('tours as t')
      .innerJoin('places as tp', 'tp.id', 't.place_id')
      .innerJoin('trips as tr', 'tr.id', 'tp.trip_id')
      .select((eb) => [
        'tp.trip_id',
        'tr.title as trip_title',
        't.place_id as tour_id',
        'tp.name as title',
        't.tour_type',
        eb
          .selectFrom('day_assignments as da')
          .innerJoin('days as dd', 'dd.id', 'da.day_id')
          .select('dd.date')
          .whereRef('da.place_id', '=', 'tp.id')
          .orderBy('dd.day_number')
          .limit(1)
          .as('date'),
        eb
          .selectFrom('day_assignments as da')
          .innerJoin('days as dd', 'dd.id', 'da.day_id')
          .select('dd.day_number')
          .whereRef('da.place_id', '=', 'tp.id')
          .orderBy('dd.day_number')
          .limit(1)
          .as('day_number'),
      ])
      .orderBy((eb) => eb.fn<string>('lower', ['tp.name']))
      .orderBy('t.place_id');
  }
}
