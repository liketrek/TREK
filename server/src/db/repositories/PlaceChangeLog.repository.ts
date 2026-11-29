import type { PlaceChangeLog } from '../entities/PlaceChangeLog.entity';
import type { DB } from '../kysely/db';
import { TrekRepository } from './_shared/trek-repository';

type PlaceChangeLogDB = Pick<
  DB,
  'place_change_log' | 'places' | 'tours' | 'collection_places' | 'categories' | 'users'
>;

/** Kysely cannot bind an empty IN list and no row has the id 0, so none reads as this. */
const idsOrNone = (ids: readonly number[]): number[] => (ids.length > 0 ? [...ids] : [0]);

/** The details of a place its history follows, as the row stores them, with its category's name. */
export interface PlaceDetailsRow {
  id: number;
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  category_name: string | null;
  description: string | null;
  notes: string | null;
  website: string | null;
  phone: string | null;
  image_url: string | null;
}

/** A trip place's details; only a trip place keeps opening hours. */
export interface TripPlaceDetailsRow extends PlaceDetailsRow {
  opening_hours: string | null;
}

/** A saved place's details; only a saved place has a list status. */
export interface SavedPlaceDetailsRow extends PlaceDetailsRow {
  status: string;
}

/** One change to write: one field of one trip place or saved place. */
export interface PlaceChangeWrite {
  place_id: number | null;
  collection_place_id: number | null;
  field: string;
  old_value: string | null;
  new_value: string | null;
  user_id: number | null;
  automatic: number;
}

/** The fields cleared on one trip place or saved place, whose changes go. */
export interface PlaceChangeClear {
  place_id: number | null;
  collection_place_id: number | null;
  fields: string[];
}

/** A change as the history reads it, with who made it. */
export interface PlaceChangeRow {
  id: number;
  place_id: number | null;
  collection_place_id: number | null;
  field: string;
  old_value: string | null;
  new_value: string | null;
  user_id: number | null;
  username: string | null;
  avatar: string | null;
  automatic: number;
  created_at: string | null;
}

/**
 * `place_change_log` (PLC-14): what changed in the details of a trip place or
 * a saved place. Every method takes ids the caller decided on; who may read
 * which place is the caller's question, never this repository's.
 */
export class PlaceChangeLogRepository extends TrekRepository<PlaceChangeLog> {
  private db() {
    return this.kysely<PlaceChangeLogDB>();
  }

  /**
   * The details of the trip places `ids` that still exist and are no tour. A
   * tour keeps no history: All places leaves tours out, and the planner's save
   * of a route rewrites its name and start as a whole, so a tour's details are
   * the tour's own, read with the tour.
   */
  async tripPlaceDetails(ids: readonly number[]): Promise<TripPlaceDetailsRow[]> {
    return this.db()
      .selectFrom('places as p')
      .leftJoin('categories as c', 'c.id', 'p.category_id')
      .select([
        'p.id',
        'p.name',
        'p.address',
        'p.lat',
        'p.lng',
        'c.name as category_name',
        'p.description',
        'p.notes',
        'p.website',
        'p.phone',
        'p.image_url',
        'p.opening_hours',
      ])
      .where('p.id', 'in', idsOrNone(ids))
      .where((eb) =>
        eb.not(eb.exists(eb.selectFrom('tours as t').select('t.place_id').whereRef('t.place_id', '=', 'p.id'))),
      )
      .execute();
  }

  /** The details of the saved places `ids` that still exist. */
  async savedPlaceDetails(ids: readonly number[]): Promise<SavedPlaceDetailsRow[]> {
    return this.db()
      .selectFrom('collection_places as cp')
      .leftJoin('categories as c', 'c.id', 'cp.category_id')
      .select([
        'cp.id',
        'cp.name',
        'cp.address',
        'cp.lat',
        'cp.lng',
        'c.name as category_name',
        'cp.description',
        'cp.notes',
        'cp.website',
        'cp.phone',
        'cp.image_url',
        'cp.status',
      ])
      .where('cp.id', 'in', idsOrNone(ids))
      .execute();
  }

  /** The trip places with this Google id and no picture, which the photo cache fills in (the write's own filter). */
  async tripPlaceIdsWithoutImage(googlePlaceId: string): Promise<number[]> {
    const rows = await this.db()
      .selectFrom('places')
      .select('id')
      .where('google_place_id', '=', googlePlaceId)
      .where((eb) => eb.or([eb('image_url', 'is', null), eb('image_url', '=', '')]))
      .execute();
    return rows.map((row) => row.id);
  }

  /** Writes the changes; a saved place's change names the list the place is in now, where it was made. */
  async insertChanges(rows: readonly PlaceChangeWrite[]): Promise<void> {
    if (rows.length === 0) return;
    const savedIds = rows.flatMap((row) => (row.collection_place_id === null ? [] : [row.collection_place_id]));
    const lists = savedIds.length
      ? await this.db()
          .selectFrom('collection_places')
          .select(['id', 'collection_id'])
          .where('id', 'in', savedIds)
          .execute()
      : [];
    const listOf = new Map(lists.map((row) => [row.id, row.collection_id]));
    await this.db()
      .insertInto('place_change_log')
      .values(
        rows.map((row) => ({
          ...row,
          collection_id: row.collection_place_id === null ? null : (listOf.get(row.collection_place_id) ?? null),
        })),
      )
      .execute();
  }

  /** Drops every change of the cleared fields, one statement for all of them. */
  async deleteCleared(clears: readonly PlaceChangeClear[]): Promise<void> {
    const wanted = clears.filter((clear) => clear.fields.length > 0);
    if (wanted.length === 0) return;
    await this.db()
      .deleteFrom('place_change_log')
      .where((eb) =>
        eb.or(
          wanted.map((clear) =>
            eb.and([
              clear.place_id === null
                ? eb('collection_place_id', '=', clear.collection_place_id ?? 0)
                : eb('place_id', '=', clear.place_id),
              eb('field', 'in', clear.fields),
            ]),
          ),
        ),
      )
      .execute();
  }

  /**
   * The changes of the trip places `placeIds` and the saved places `savedIds`,
   * newest first, before the change `beforeId` when given, `limit` at most. Of
   * a saved place only the changes made in the list it is in now: one moved
   * from another list does not bring along who edited it there.
   */
  async page(
    placeIds: readonly number[],
    savedIds: readonly number[],
    beforeId: number | null,
    limit: number,
  ): Promise<PlaceChangeRow[]> {
    if (placeIds.length === 0 && savedIds.length === 0) return [];
    let query = this.db()
      .selectFrom('place_change_log as l')
      .leftJoin('users as u', 'u.id', 'l.user_id')
      .leftJoin('collection_places as cp', 'cp.id', 'l.collection_place_id')
      .select([
        'l.id',
        'l.place_id',
        'l.collection_place_id',
        'l.field',
        'l.old_value',
        'l.new_value',
        'l.user_id',
        'u.username',
        'u.avatar',
        'l.automatic',
        'l.created_at',
      ])
      .where((eb) =>
        eb.or([
          eb('l.place_id', 'in', idsOrNone(placeIds)),
          eb.and([
            eb('l.collection_place_id', 'in', idsOrNone(savedIds)),
            eb('l.collection_id', '=', eb.ref('cp.collection_id')),
          ]),
        ]),
      );
    if (beforeId !== null) query = query.where('l.id', '<', beforeId);
    return query.orderBy('l.id', 'desc').limit(limit).execute();
  }
}
