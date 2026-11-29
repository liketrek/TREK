import type { DB } from '../kysely/db';
import type { EntityManager } from '@mikro-orm/core';
import type { SqlEntityManager } from '@mikro-orm/sql';

import type { Kysely } from 'kysely';

type ContextDB = Pick<
  DB,
  | 'places'
  | 'trips'
  | 'trip_members'
  | 'users'
  | 'days'
  | 'day_assignments'
  | 'assignment_participants'
  | 'journeys'
  | 'journey_entries'
  | 'journey_entry_photos'
  | 'journey_photos'
  | 'trek_photos'
  | 'trip_files'
  | 'file_links'
>;

/** Kysely cannot bind an empty IN list and no row has the id 0, so none reads as this. */
const idsOrNone = (ids: readonly number[]): number[] => (ids.length > 0 ? [...ids] : [0]);

/**
 * A place planned on a dated day of a trip up to a given day, one row per
 * assignment: the raw material a visit is derived from.
 */
export interface PlannedVisitRow {
  assignment_id: number;
  place_id: number;
  name: string;
  trip_id: number;
  trip_title: string;
  day_id: number;
  day_number: number;
  date: string;
  order_index: number | null;
  assignment_time: string | null;
  place_time: string | null;
}

/** Someone an assignment names as taking part, or someone with an account on a trip. */
export interface VisitPersonRow {
  id: number;
  username: string;
  avatar: string | null;
}

interface VisitAssignmentPersonRow extends VisitPersonRow {
  assignment_id: number;
}

interface VisitTripPersonRow extends VisitPersonRow {
  trip_id: number;
}

/** A photo of a journey entry made from one of the places. */
interface VisitJourneyPhotoRow {
  place_id: number;
  journey_id: number;
  journey_title: string;
  entry_id: number;
  entry_date: string;
  journey_photo_id: number;
  photo_id: number;
  caption: string | null;
  provider: string;
  asset_id: string | null;
  owner_id: number | null;
  file_path: string | null;
  thumbnail_path: string | null;
  width: number | null;
  height: number | null;
  media_type: string;
  taken_at: string | null;
}

/** A trip file attached to one of the places, by a link or by its own place. */
interface VisitFileRow {
  file_id: number;
  trip_id: number;
  place_id: number;
  original_name: string;
  mime_type: string | null;
  file_size: number | null;
  created_at: string | null;
}

/**
 * What the visits of All places (D7, PLC-10, PLC-19, PLC-20, PLC-23) read: the
 * places planned on the days of trips that have come, the people taking part,
 * and the journey photos and files that hang on a trip place. Visits are not
 * stored; they are read from the day plans every time. Not bound to an entity,
 * like `PlacesLibraryRepository`; the places-library module provides it over
 * the context-resolving EntityManager. Read only, and it checks no trip
 * access: every trip and place id it takes is one the caller reaches.
 */
export class PlaceVisitContextRepository {
  constructor(private readonly em: EntityManager) {}

  private db(): Kysely<ContextDB> {
    return (this.em.getContext() as SqlEntityManager).getKysely<ContextDB>();
  }

  /**
   * The assignments that count as a visit of `userId`: a place of the trip on
   * a day with a date up to `today` (YYYY-MM-DD), the assignment naming no one
   * or naming the user among who takes part. A day without a date never counts.
   */
  private planned(userId: number, today: string) {
    return this.db()
      .selectFrom('day_assignments as da')
      .innerJoin('days as d', 'd.id', 'da.day_id')
      .innerJoin('places as p', 'p.id', 'da.place_id')
      .innerJoin('trips as t', 't.id', 'd.trip_id')
      .select([
        'da.id as assignment_id',
        'p.id as place_id',
        'p.name',
        't.id as trip_id',
        't.title as trip_title',
        'd.id as day_id',
        'd.day_number',
        'd.date',
        'da.order_index',
        'da.assignment_time',
        'p.place_time',
      ])
      .whereRef('p.trip_id', '=', 'd.trip_id')
      .where('d.date', 'is not', null)
      .where('d.date', '<=', today)
      .where((eb) =>
        eb.or([
          eb.not(
            eb.exists(
              eb.selectFrom('assignment_participants as ap').select('ap.id').whereRef('ap.assignment_id', '=', 'da.id'),
            ),
          ),
          eb.exists(
            eb
              .selectFrom('assignment_participants as ap')
              .select('ap.id')
              .whereRef('ap.assignment_id', '=', 'da.id')
              .where('ap.user_id', '=', userId),
          ),
        ]),
      )
      .orderBy('d.date', 'desc')
      .orderBy('t.id')
      .orderBy('d.day_number')
      .orderBy('da.order_index')
      .orderBy('da.id');
  }

  /** The visits of `userId` at the trip places `placeIds`, up to `today`. */
  async plannedAtPlaces(userId: number, today: string, placeIds: number[]): Promise<PlannedVisitRow[]> {
    const rows = await this.planned(userId, today).where('p.id', 'in', idsOrNone(placeIds)).execute();
    return rows.flatMap((row) => (row.date === null ? [] : [{ ...row, date: row.date }]));
  }

  /** The visits of `userId` on the trips `tripIds`, up to `today`. */
  async plannedOnTrips(userId: number, today: string, tripIds: number[]): Promise<PlannedVisitRow[]> {
    const rows = await this.planned(userId, today).where('d.trip_id', 'in', idsOrNone(tripIds)).execute();
    return rows.flatMap((row) => (row.date === null ? [] : [{ ...row, date: row.date }]));
  }

  /** Who the assignments name as taking part, by assignment. */
  async assignmentPeople(assignmentIds: number[]): Promise<VisitAssignmentPersonRow[]> {
    return await this.db()
      .selectFrom('assignment_participants as ap')
      .innerJoin('users as u', 'u.id', 'ap.user_id')
      .select(['ap.assignment_id', 'u.id', 'u.username', 'u.avatar'])
      .where('ap.assignment_id', 'in', idsOrNone(assignmentIds))
      .orderBy('ap.assignment_id')
      .orderBy('ap.id')
      .execute();
  }

  /** The owner and the members with an account of each trip, the owner first. */
  async tripPeople(tripIds: number[]): Promise<VisitTripPersonRow[]> {
    const db = this.db();
    const owners = await db
      .selectFrom('trips as t')
      .innerJoin('users as u', 'u.id', 't.user_id')
      .select(['t.id as trip_id', 'u.id', 'u.username', 'u.avatar'])
      .where('t.id', 'in', idsOrNone(tripIds))
      .where('u.is_guest', '=', 0)
      .execute();
    const members = await db
      .selectFrom('trip_members as m')
      .innerJoin('users as u', 'u.id', 'm.user_id')
      .select(['m.trip_id', 'u.id', 'u.username', 'u.avatar'])
      .where('m.trip_id', 'in', idsOrNone(tripIds))
      .where('u.is_guest', '=', 0)
      .orderBy('m.added_at')
      .orderBy('m.id')
      .execute();
    return [...owners, ...members];
  }

  /** Every place id of the trip. */
  async tripPlaceIds(tripId: number): Promise<number[]> {
    const rows = await this.db().selectFrom('places').select('id').where('trip_id', '=', tripId).execute();
    return rows.map((row) => row.id);
  }

  /**
   * The photos of the journey entries made from the trip places, by entry
   * date and photo order; none of an entry set aside or not filled yet.
   */
  async journeyPhotosOfPlaces(placeIds: number[]): Promise<VisitJourneyPhotoRow[]> {
    const rows = await this.db()
      .selectFrom('journey_entries as je')
      .innerJoin('journeys as j', 'j.id', 'je.journey_id')
      .innerJoin('journey_entry_photos as jep', 'jep.entry_id', 'je.id')
      .innerJoin('journey_photos as gp', 'gp.id', 'jep.journey_photo_id')
      .innerJoin('trek_photos as tp', 'tp.id', 'gp.photo_id')
      .select([
        'je.source_place_id as place_id',
        'j.id as journey_id',
        'j.title as journey_title',
        'je.id as entry_id',
        'je.entry_date',
        'gp.id as journey_photo_id',
        'gp.photo_id',
        'gp.caption',
        'tp.provider',
        'tp.asset_id',
        'tp.owner_id',
        'tp.file_path',
        'tp.thumbnail_path',
        'tp.width',
        'tp.height',
        'tp.media_type',
        'tp.taken_at',
      ])
      .where('je.source_place_id', 'in', idsOrNone(placeIds))
      .where('je.dismissed', '=', 0)
      .where('je.type', '!=', 'skeleton')
      .orderBy('je.entry_date', 'desc')
      .orderBy('je.id')
      .orderBy('jep.sort_order')
      .orderBy('gp.id')
      .execute();
    return rows.flatMap((row) => (row.place_id === null ? [] : [{ ...row, place_id: row.place_id }]));
  }

  /**
   * The files not in the trash attached to the trip places: through a link
   * (`file_links.place_id`) or as the file's own place (`trip_files.place_id`).
   */
  async filesOfPlaces(placeIds: number[]): Promise<VisitFileRow[]> {
    const db = this.db();
    const columns = [
      'f.id as file_id',
      'f.trip_id',
      'f.original_name',
      'f.mime_type',
      'f.file_size',
      'f.created_at',
    ] as const;
    const linked = await db
      .selectFrom('file_links as l')
      .innerJoin('trip_files as f', 'f.id', 'l.file_id')
      .innerJoin('places as p', 'p.id', 'l.place_id')
      .select([...columns, 'p.id as place_id'])
      .where('l.place_id', 'in', idsOrNone(placeIds))
      .whereRef('p.trip_id', '=', 'f.trip_id')
      .where('f.deleted_at', 'is', null)
      .execute();
    const own = await db
      .selectFrom('trip_files as f')
      .innerJoin('places as p', 'p.id', 'f.place_id')
      .select([...columns, 'p.id as place_id'])
      .where('f.place_id', 'in', idsOrNone(placeIds))
      .whereRef('p.trip_id', '=', 'f.trip_id')
      .where('f.deleted_at', 'is', null)
      .execute();
    const seen = new Set<string>();
    return [...linked, ...own]
      .filter((row) => {
        const key = `${row.file_id}:${row.place_id}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => a.file_id - b.file_id || a.place_id - b.place_id);
  }
}
