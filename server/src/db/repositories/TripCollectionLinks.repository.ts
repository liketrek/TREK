import type { TripCollectionLinks } from '../entities/TripCollectionLinks.entity';
import type { DB } from '../kysely/db';
import { TrekRepository } from './_shared/trek-repository';
import { COORD_DEDUP_TOLERANCE } from '@trek/shared';

type TripCollectionLinksDB = Pick<
  DB,
  'trip_collection_links' | 'collections' | 'collection_places' | 'categories' | 'places'
>;

/** Kysely cannot bind an empty IN list and no row has the id 0, so none reads as this. */
const idsOrNone = (ids: readonly number[]): number[] => (ids.length > 0 ? [...ids] : [0]);

/** A list linked to a trip, with how many saved places it holds. */
interface TripCollectionLinkRow {
  collection_id: number;
  name: string;
  color: string | null;
  owner_id: number;
  linked_by: number | null;
  created_at: string | null;
  place_count: number;
}

/** A saved place of a linked list with a position, and the trip place it already is, if any. */
interface TripCollectionLayerRow {
  id: number;
  collection_id: number;
  name: string;
  lat: number;
  lng: number;
  status: string;
  category_id: number | null;
  category_name: string | null;
  category_color: string | null;
  category_icon: string | null;
  trip_place_id: number | null;
}

/**
 * `trip_collection_links` (PLC-15/PLC-16): the lists a trip draws on. Every
 * method takes ids the caller checked; who may see which list is decided in
 * the service, never here.
 */
export class TripCollectionLinksRepository extends TrekRepository<TripCollectionLinks> {
  private db() {
    return this.kysely<TripCollectionLinksDB>();
  }

  /** The lists linked to the trip, by list name (case ignored, the same on both engines), then by id. */
  async listForTrip(tripId: number): Promise<TripCollectionLinkRow[]> {
    const rows = await this.db()
      .selectFrom('trip_collection_links as l')
      .innerJoin('collections as c', 'c.id', 'l.collection_id')
      .select((eb) => [
        'l.collection_id',
        'c.name',
        'c.color',
        'c.owner_id',
        'l.linked_by',
        'l.created_at',
        eb
          .selectFrom('collection_places as cp')
          .select((inner) => inner.fn.countAll<number>().as('n'))
          .whereRef('cp.collection_id', '=', 'l.collection_id')
          .as('place_count'),
      ])
      .where('l.trip_id', '=', tripId)
      .orderBy((eb) => eb.fn<string>('lower', ['c.name']))
      .orderBy('l.collection_id')
      .execute();
    return rows.map((row) => ({ ...row, place_count: Number(row.place_count ?? 0) }));
  }

  /** Links the list to the trip; linking it twice keeps the first link. */
  async link(tripId: number, collectionId: number, userId: number): Promise<void> {
    await this.db()
      .insertInto('trip_collection_links')
      .values({ trip_id: tripId, collection_id: collectionId, linked_by: userId })
      .onConflict((oc) => oc.columns(['trip_id', 'collection_id']).doNothing())
      .execute();
  }

  /** Unlinks the list from the trip; answers whether there was a link. */
  async unlink(tripId: number, collectionId: number): Promise<boolean> {
    const result = await this.db()
      .deleteFrom('trip_collection_links')
      .where('trip_id', '=', tripId)
      .where('collection_id', '=', collectionId)
      .executeTakeFirst();
    return Number(result.numDeletedRows) > 0;
  }

  /**
   * The saved places with a position of `collectionIds`, each with the place
   * of the trip it already is, by the rule "All places" groups a saved place
   * with the trip place it came from: the same provider id, or the same name
   * (trimmed, case ignored) within `COORD_DEDUP_TOLERANCE` and no provider id
   * that differs. The stored source alone proves nothing, since any editor of
   * the list may have written it. By list, then by name (case ignored), then by id.
   */
  async layerPlaces(tripId: number, collectionIds: number[]): Promise<TripCollectionLayerRow[]> {
    const rows = await this.db()
      .selectFrom('collection_places as cp')
      .leftJoin('categories as c', 'c.id', 'cp.category_id')
      .select((eb) => [
        'cp.id',
        'cp.collection_id',
        'cp.name',
        'cp.lat',
        'cp.lng',
        'cp.status',
        'c.id as category_id',
        'c.name as category_name',
        'c.color as category_color',
        'c.icon as category_icon',
        eb
          .selectFrom('places as p')
          .select('p.id')
          .where('p.trip_id', '=', tripId)
          .where((m) => {
            const given = (ref: 'cp.google_place_id' | 'cp.google_ftid' | 'cp.osm_id') =>
              m.and([m(ref, 'is not', null), m(ref, '<>', '')]);
            const near = (saved: 'cp.lat' | 'cp.lng', trip: 'p.lat' | 'p.lng') =>
              m(m.fn<number>('abs', [m(saved, '-', m.ref(trip))]), '<=', COORD_DEDUP_TOLERANCE);
            const providers = [
              ['cp.google_place_id', 'p.google_place_id'],
              ['cp.google_ftid', 'p.google_ftid'],
              ['cp.osm_id', 'p.osm_id'],
            ] as const;
            const same = providers.map(([saved, trip]) => m.and([given(saved), m(saved, '=', m.ref(trip))]));
            const differ = providers.map(([saved, trip]) =>
              m.and([given(saved), m(trip, 'is not', null), m(trip, '<>', ''), m(saved, '<>', m.ref(trip))]),
            );
            return m.or([
              ...same,
              m.and([
                m(
                  m.fn<string>('lower', [m.fn<string>('trim', ['cp.name'])]),
                  '=',
                  m.fn<string>('lower', [m.fn<string>('trim', ['p.name'])]),
                ),
                near('cp.lat', 'p.lat'),
                near('cp.lng', 'p.lng'),
                m.not(m.or(differ)),
              ]),
            ]);
          })
          .orderBy('p.id')
          .limit(1)
          .as('trip_place_id'),
      ])
      .where('cp.collection_id', 'in', idsOrNone(collectionIds))
      .where('cp.lat', 'is not', null)
      .where('cp.lng', 'is not', null)
      .orderBy('cp.collection_id')
      .orderBy((eb) => eb.fn<string>('lower', ['cp.name']))
      .orderBy('cp.id')
      .execute();
    return rows.flatMap((row) =>
      row.lat === null || row.lng === null
        ? []
        : [
            {
              ...row,
              lat: row.lat,
              lng: row.lng,
              trip_place_id: row.trip_place_id === null ? null : Number(row.trip_place_id),
            },
          ],
    );
  }
}
