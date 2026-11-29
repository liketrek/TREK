import { containsIgnoringCaseKysely } from '../dialect/kysely-functions';
import type { DB } from '../kysely/db';
import { memberRoleOf } from './_shared/collection-role';
import type { EntityManager } from '@mikro-orm/core';
import type { SqlEntityManager } from '@mikro-orm/sql';
import { COORD_DEDUP_TOLERANCE } from '@trek/shared';
import { SERVICE_STOP_TYPES } from '@trek/shared/roadtrip';

import type { Expression, Kysely, SqlBool } from 'kysely';

type LibraryDB = Pick<
  DB,
  | 'places'
  | 'trips'
  | 'categories'
  | 'tours'
  | 'day_accommodations'
  | 'reservations'
  | 'collection_places'
  | 'collections'
  | 'collection_members'
  | 'collection_place_labels'
  | 'collection_labels'
  | 'collection_place_ratings'
  | 'place_ratings'
  | 'day_assignments'
  | 'days'
  | 'user_places'
  | 'user_place_links'
  | 'tags'
  | 'personal_place_tags'
>;

/**
 * Kysely cannot bind an empty IN list, and no row has the id 0, so an empty
 * set of ids reads as this one: the statement keeps its shape and matches
 * nothing.
 */
const NO_ROW = 0;
const idsOrNone = (ids: readonly number[]): number[] => (ids.length > 0 ? [...ids] : [NO_ROW]);

/** What reading an entry's uses matches: everything. */
const NO_MATCH: LibraryMatch = { search: null, categoryId: null, status: null, tags: null };

/**
 * The road trip stops that belong to the drive rather than to the places of
 * the trip. Lodging ('hotel') is a place like any other, as it is in Days.
 */
const DRIVE_STOP_TYPES = SERVICE_STOP_TYPES.filter((type) => type !== 'hotel');

/**
 * How one number names an entry: `id * 4 + kind`, the id being the user's own
 * place (D5), else the trip place, else the saved place the entry stands for.
 * Being one number, it orders, pages and counts like a column.
 */
export const ANCHOR_TRIP = 1;
export const ANCHOR_LIST = 2;
export const ANCHOR_OWN = 3;
export const ANCHOR_SPAN = 4;

/**
 * What the list reads. A side turned off by a filter (only lists, one trip)
 * comes with no ids for it; `reachableTripIds` stays every trip the user can
 * open, because a saved place groups with a place of any of them. `userId`
 * names whose own places group the entries.
 */
export interface LibraryArms {
  userId: number;
  /** The trips whose places are listed. */
  tripIds: number[];
  /** The lists whose saved places are listed. */
  collectionIds: number[];
  /** Every trip the user can open. */
  reachableTripIds: number[];
}

/** What every entry of the list is matched by; null matches all. */
export interface LibraryMatch {
  /** A part of the name or address, case ignored. */
  search: string | null;
  categoryId: number | null;
  /** A list's status; only saved places have one. */
  status: string | null;
  /** PLC-21: only entries carrying at least one of these personal tags of the user. */
  tags: LibraryTagMatch | null;
}

/**
 * The personal tags an entry must carry one of (PLC-21). `reach` is every trip
 * and list the user can open: a tag on any use of an entry counts, also on a
 * use another filter of the page leaves out.
 */
interface LibraryTagMatch {
  tagIds: number[];
  reach: LibraryArms;
}

/** One personal tag on one target, with the own place a merged one went into. */
export interface LibraryEntryTagRow {
  id: number;
  name: string;
  color: string | null;
  user_place_id: number | null;
  merged_into_id: number | null;
  place_id: number | null;
  collection_place_id: number | null;
}

/** Where an entry stands in the list's order: its sort value and its key. */
export interface LibraryPosition {
  value: string;
  key: number;
}

export type LibrarySort = 'name' | 'updated';

/** One entry of a page, named by its anchor (see `ANCHOR_SPAN`). */
export interface LibraryAnchorRow {
  anchor_key: number;
  sort_name: string;
  sort_time: string;
}

interface UnionRow extends LibraryAnchorRow {
  /** 1 when the row came from a list of saved places. */
  from_list: number;
  /** The trip place or saved place of the row. */
  use_id: number;
  /** 1 when the user assigned this use to an own place of theirs. */
  linked: number;
}

/** One use of an entry: a trip place (from_list 0) or a saved place, and whether the user linked it. */
export interface LibraryUseRow {
  anchor_key: number;
  from_list: number;
  use_id: number;
  linked: boolean;
}

interface LibraryCounts {
  all: number;
  trip: number;
  list: number;
}

interface PlaceFactsRow {
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  image_url: string | null;
  updated_at: string | null;
  description: string | null;
  website: string | null;
  phone: string | null;
  google_place_id: string | null;
  google_ftid: string | null;
  osm_id: string | null;
  category_id: number | null;
  category_name: string | null;
  category_color: string | null;
  category_icon: string | null;
}

export interface LibraryTripPlaceRow extends PlaceFactsRow {
  id: number;
  trip_id: number;
  trip_title: string;
  trip_start: string | null;
  trip_end: string | null;
  trip_owner_id: number;
  /** The trip's cover picture, for the card that names it. */
  trip_cover?: string | null;
}

export interface LibraryCollectionPlaceRow extends PlaceFactsRow {
  id: number;
  collection_id: number;
  collection_name: string;
  /** The list's own colour and symbol, as its rail row shows them. */
  collection_color?: string | null;
  collection_icon?: string | null;
  status: string;
}

/** A user's own place (D5), with its category. */
export interface LibraryIdentityRow {
  id: number;
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  google_place_id: string | null;
  google_ftid: string | null;
  osm_id: string | null;
  updated_at: string | null;
  category_id: number | null;
  category_name: string | null;
  category_color: string | null;
  category_icon: string | null;
}

interface LibraryCollectionRole {
  id: number;
  role: 'owner' | 'admin' | 'editor' | 'viewer';
}

interface LibraryNotesRow {
  id: number;
  notes: string | null;
}

interface LibraryLabelRow {
  collection_place_id: number;
  id: number;
  name: string;
  color: string | null;
}

export interface LibraryRatingRow {
  target_id: number;
  user_id: number;
  rating: number;
}

interface LibraryDayRow {
  place_id: number;
  day_id: number;
  day_number: number;
  date: string | null;
  title: string | null;
  time: string | null;
  end_time: string | null;
}

/**
 * PLC-07/PLC-08 "All places": the saved places of the lists a user can open
 * and the places of the trips they can open, read as one list. Not bound to an
 * entity: it reads across the collections and the trips, the way
 * `MaintenanceRepository` and `DemoRepository` stand outside the entity
 * repositories, and the places-library module provides it over the
 * context-resolving EntityManager. Read only; the ids every method takes are
 * the caller's own access-checked lists, this class checks no access itself.
 *
 * A saved place and a trip place are one entry only when the saved place
 * names that trip place as its source (`source_trip_id`/`source_place_id`),
 * the trip is one the user can open, the place is a normal place of it, and
 * the two agree: the same provider id, or the same name (trimmed, case
 * ignored) within `COORD_DEDUP_TOLERANCE` and no provider id that differs.
 * A name alone never groups anything.
 *
 * Above that, a use the user linked to an own place of theirs (D5,
 * `user_place_links`) stands for that place's entry, and so does a saved place
 * grouped with a linked trip place unless it is linked itself. Only uses the
 * user reaches today come out, so an own place none of whose uses is open to
 * them any more has no entry.
 */
export class PlacesLibraryRepository {
  constructor(private readonly em: EntityManager) {}

  /** The request's EntityManager, which throws outside a request context like every repository. */
  private db(): Kysely<LibraryDB> {
    return (this.em.getContext() as SqlEntityManager).getKysely<LibraryDB>();
  }

  /**
   * The ids of the trips' normal places: no tour, no track and no road trip
   * stop of the drive (a stop a stay or a booking points at counts as a
   * place, as in Days).
   */
  private normalPlaceIds(db: Kysely<LibraryDB>, tripIds: readonly number[]) {
    return db
      .selectFrom('places as np')
      .select('np.id')
      .where('np.trip_id', 'in', idsOrNone(tripIds))
      .where((eb) =>
        eb.and([
          eb.or([eb('np.route_geometry', 'is', null), eb('np.route_geometry', '=', '')]),
          eb.not(eb.exists(eb.selectFrom('tours as nt').select('nt.place_id').whereRef('nt.place_id', '=', 'np.id'))),
          eb.or([
            eb('np.stop_type', 'is', null),
            eb('np.stop_type', 'not in', [...DRIVE_STOP_TYPES]),
            eb.exists(
              eb.selectFrom('day_accommodations as nda').select('nda.id').whereRef('nda.place_id', '=', 'np.id'),
            ),
            eb.exists(eb.selectFrom('reservations as nr').select('nr.id').whereRef('nr.place_id', '=', 'np.id')),
          ]),
        ]),
      );
  }

  /** Each saved place that groups with a trip place, as the class docstring says, with that place's id. */
  private groupLinks(db: Kysely<LibraryDB>, reachableTripIds: readonly number[]) {
    return db
      .selectFrom('collection_places as lc')
      .innerJoin('places as lp', 'lp.id', 'lc.source_place_id')
      .select(['lc.id as collection_place_id', 'lp.id as place_id'])
      .whereRef('lp.trip_id', '=', 'lc.source_trip_id')
      .where('lp.trip_id', 'in', idsOrNone(reachableTripIds))
      .where('lp.id', 'in', this.normalPlaceIds(db, reachableTripIds))
      .where((eb) => {
        const providers = [
          ['lc.google_place_id', 'lp.google_place_id'],
          ['lc.google_ftid', 'lp.google_ftid'],
          ['lc.osm_id', 'lp.osm_id'],
        ] as const;
        const given = (ref: (typeof providers)[number][number]) => eb.and([eb(ref, 'is not', null), eb(ref, '<>', '')]);
        const same = providers.map(([saved, trip]) => eb.and([given(saved), eb(saved, '=', eb.ref(trip))]));
        const differ = providers.map(([saved, trip]) =>
          eb.and([given(saved), given(trip), eb(saved, '<>', eb.ref(trip))]),
        );
        const near = (saved: 'lc.lat' | 'lc.lng', trip: 'lp.lat' | 'lp.lng') =>
          eb(eb.fn<number>('abs', [eb(saved, '-', eb.ref(trip))]), '<=', COORD_DEDUP_TOLERANCE);
        const sameName = eb(
          eb.fn<string>('lower', [eb.fn<string>('trim', ['lc.name'])]),
          '=',
          eb.fn<string>('lower', [eb.fn<string>('trim', ['lp.name'])]),
        );
        return eb.or([
          ...same,
          eb.and([sameName, near('lc.lat', 'lp.lat'), near('lc.lng', 'lp.lng'), eb.not(eb.or(differ))]),
        ]);
      });
  }

  /** The trip places of the list, one row each; one the user linked stands for their own place's entry. */
  private tripArm(db: Kysely<LibraryDB>, arms: LibraryArms, match: LibraryMatch) {
    const platform = this.em.getPlatform();
    return db
      .selectFrom('places as p')
      .leftJoin('user_place_links as ul', (join) =>
        join.onRef('ul.place_id', '=', 'p.id').on('ul.user_id', '=', arms.userId),
      )
      .leftJoin('user_places as up', 'up.id', 'ul.user_place_id')
      .select((eb) => [
        eb.fn
          .coalesce(
            eb(
              eb('ul.user_place_id', '*', eb.lit(ANCHOR_SPAN)).$castTo<number>(),
              '+',
              eb.lit(ANCHOR_OWN),
            ).$castTo<number>(),
            eb(eb('p.id', '*', eb.lit(ANCHOR_SPAN)).$castTo<number>(), '+', eb.lit(ANCHOR_TRIP)).$castTo<number>(),
          )
          .as('anchor_key'),
        eb.fn<string>('lower', [eb.fn.coalesce('up.name', 'p.name')]).as('sort_name'),
        eb
          .case()
          .when('up.id', 'is not', null)
          .then(eb.fn.coalesce('up.updated_at', eb.val('')))
          .else(eb.fn.coalesce('p.updated_at', eb.val('')))
          .end()
          .as('sort_time'),
        eb.cast<number>(eb.lit(0), 'integer').as('from_list'),
        'p.id as use_id',
        eb.case().when('ul.id', 'is not', null).then(eb.lit(1)).else(eb.lit(0)).end().as('linked'),
      ])
      .where((eb) => {
        const conditions: Expression<SqlBool>[] = [
          // A status belongs to a list, so a status filter leaves no trip place.
          eb('p.trip_id', 'in', idsOrNone(match.status === null ? arms.tripIds : [])),
          eb('p.id', 'in', this.normalPlaceIds(db, arms.tripIds)),
        ];
        if (match.search !== null) {
          conditions.push(
            eb.or([
              containsIgnoringCaseKysely(platform, eb, 'p.name', match.search),
              containsIgnoringCaseKysely(platform, eb, 'p.address', match.search),
            ]),
          );
        }
        if (match.categoryId !== null) conditions.push(eb('p.category_id', '=', match.categoryId));
        return eb.and(conditions);
      })
      .$castTo<UnionRow>();
  }

  /**
   * The saved places of the list. One the user linked stands for their own
   * place's entry; one grouped with a trip place stands for that place's entry,
   * or for the own place that trip place is linked to.
   */
  private listArm(db: Kysely<LibraryDB>, arms: LibraryArms, match: LibraryMatch) {
    const platform = this.em.getPlatform();
    return db
      .selectFrom('collection_places as cp')
      .leftJoin(this.groupLinks(db, arms.reachableTripIds).as('gl'), 'gl.collection_place_id', 'cp.id')
      .leftJoin('places as g', 'g.id', 'gl.place_id')
      .leftJoin('user_place_links as ulc', (join) =>
        join.onRef('ulc.collection_place_id', '=', 'cp.id').on('ulc.user_id', '=', arms.userId),
      )
      .leftJoin('user_place_links as ulg', (join) =>
        join.onRef('ulg.place_id', '=', 'gl.place_id').on('ulg.user_id', '=', arms.userId),
      )
      .leftJoin('user_places as up', (join) =>
        join.on((eb) => eb('up.id', '=', eb.fn.coalesce('ulc.user_place_id', 'ulg.user_place_id'))),
      )
      .select((eb) => [
        eb.fn
          .coalesce(
            eb(
              eb('ulc.user_place_id', '*', eb.lit(ANCHOR_SPAN)).$castTo<number>(),
              '+',
              eb.lit(ANCHOR_OWN),
            ).$castTo<number>(),
            eb(
              eb('ulg.user_place_id', '*', eb.lit(ANCHOR_SPAN)).$castTo<number>(),
              '+',
              eb.lit(ANCHOR_OWN),
            ).$castTo<number>(),
            eb(
              eb('gl.place_id', '*', eb.lit(ANCHOR_SPAN)).$castTo<number>(),
              '+',
              eb.lit(ANCHOR_TRIP),
            ).$castTo<number>(),
            eb(eb('cp.id', '*', eb.lit(ANCHOR_SPAN)).$castTo<number>(), '+', eb.lit(ANCHOR_LIST)).$castTo<number>(),
          )
          .as('anchor_key'),
        eb.fn<string>('lower', [eb.fn.coalesce('up.name', 'g.name', 'cp.name')]).as('sort_name'),
        eb
          .case()
          .when('up.id', 'is not', null)
          .then(eb.fn.coalesce('up.updated_at', eb.val('')))
          .when('gl.place_id', 'is not', null)
          .then(eb.fn.coalesce('g.updated_at', eb.val('')))
          .else(eb.fn.coalesce('cp.updated_at', eb.val('')))
          .end()
          .as('sort_time'),
        eb.cast<number>(eb.lit(1), 'integer').as('from_list'),
        'cp.id as use_id',
        eb.case().when('ulc.id', 'is not', null).then(eb.lit(1)).else(eb.lit(0)).end().as('linked'),
      ])
      .where((eb) => {
        const conditions: Expression<SqlBool>[] = [eb('cp.collection_id', 'in', idsOrNone(arms.collectionIds))];
        if (match.search !== null) {
          conditions.push(
            eb.or([
              containsIgnoringCaseKysely(platform, eb, 'cp.name', match.search),
              containsIgnoringCaseKysely(platform, eb, 'cp.address', match.search),
            ]),
          );
        }
        if (match.categoryId !== null) conditions.push(eb('cp.category_id', '=', match.categoryId));
        if (match.status !== null) conditions.push(eb('cp.status', '=', match.status));
        return eb.and(conditions);
      })
      .$castTo<UnionRow>();
  }

  private entries(db: Kysely<LibraryDB>, arms: LibraryArms, match: LibraryMatch) {
    return this.tripArm(db, arms, match)
      .unionAll(this.listArm(db, arms, match))
      .as('u');
  }

  /** The user's personal tags among `tagIds`, the only tags a statement here matches. */
  private ownTagIds(db: Kysely<LibraryDB>, userId: number, tagIds: readonly number[]) {
    return db
      .selectFrom('tags as tg')
      .select('tg.id')
      .where('tg.user_id', '=', userId)
      .where('tg.trip_id', 'is', null)
      .where('tg.id', 'in', idsOrNone(tagIds));
  }

  /**
   * The entries that carry one of the tags (PLC-21): a tag on one of an
   * entry's uses, or on its own place or one merged into that.
   */
  private taggedAnchors(db: Kysely<LibraryDB>, tags: LibraryTagMatch) {
    const onUses = db
      .selectFrom(this.entries(db, tags.reach, NO_MATCH))
      .select('u.anchor_key')
      .where((eb) =>
        eb.exists(
          eb
            .selectFrom('personal_place_tags as pt')
            .select('pt.id')
            .where('pt.tag_id', 'in', this.ownTagIds(db, tags.reach.userId, tags.tagIds))
            .where((inner) =>
              inner.or([
                inner.and([inner('u.from_list', '=', 0), inner('pt.place_id', '=', inner.ref('u.use_id'))]),
                inner.and([inner('u.from_list', '=', 1), inner('pt.collection_place_id', '=', inner.ref('u.use_id'))]),
              ]),
            ),
        ),
      )
      .$castTo<{ anchor_key: number }>();
    const onIdentities = db
      .selectFrom('personal_place_tags as pi')
      .innerJoin('user_places as upi', 'upi.id', 'pi.user_place_id')
      .select((eb) =>
        eb(
          eb(eb.fn.coalesce('upi.merged_into_id', 'upi.id'), '*', eb.lit(ANCHOR_SPAN)).$castTo<number>(),
          '+',
          eb.lit(ANCHOR_OWN),
        )
          .$castTo<number>()
          .as('anchor_key'),
      )
      .where('upi.user_id', '=', tags.reach.userId)
      .where('pi.tag_id', 'in', this.ownTagIds(db, tags.reach.userId, tags.tagIds))
      .$castTo<{ anchor_key: number }>();
    return db.selectFrom(onUses.union(onIdentities).as('tagged')).select('tagged.anchor_key');
  }

  /** The union of the entries, narrowed to the ones carrying a tag when the match names tags. */
  private matching(db: Kysely<LibraryDB>, arms: LibraryArms, match: LibraryMatch) {
    const tags = match.tags;
    const all = db.selectFrom(this.entries(db, arms, match));
    return tags === null ? all : all.where('u.anchor_key', 'in', this.taggedAnchors(db, tags));
  }

  /** How many entries match: all of them, those with a trip place, those with a saved place. */
  async countEntries(arms: LibraryArms, match: LibraryMatch): Promise<LibraryCounts> {
    const db = this.db();
    const row = await this.matching(db, arms, match)
      .select((eb) => [
        eb.fn.count<number>('u.anchor_key').distinct().as('all'),
        eb.fn
          .count<number>(eb.case().when('u.from_list', '=', 0).then(eb.ref('u.anchor_key')).end())
          .distinct()
          .as('trip'),
        eb.fn
          .count<number>(eb.case().when('u.from_list', '=', 1).then(eb.ref('u.anchor_key')).end())
          .distinct()
          .as('list'),
      ])
      .executeTakeFirstOrThrow();
    return { all: Number(row.all), trip: Number(row.trip), list: Number(row.list) };
  }

  /** Up to `limit` entries in the list's order, after `after` when given. */
  async pageEntries(
    arms: LibraryArms,
    match: LibraryMatch,
    sort: LibrarySort,
    after: LibraryPosition | null,
    limit: number,
  ): Promise<LibraryAnchorRow[]> {
    const db = this.db();
    const value = after?.value ?? '';
    const key = after?.key ?? 0;
    const rows = await this.matching(db, arms, match)
      .select(['u.anchor_key', 'u.sort_name', 'u.sort_time'])
      .distinct()
      .$if(after !== null && sort === 'name', (qb) =>
        qb.where((eb) =>
          eb.or([eb('u.sort_name', '>', value), eb.and([eb('u.sort_name', '=', value), eb('u.anchor_key', '>', key)])]),
        ),
      )
      .$if(after !== null && sort === 'updated', (qb) =>
        qb.where((eb) =>
          eb.or([eb('u.sort_time', '<', value), eb.and([eb('u.sort_time', '=', value), eb('u.anchor_key', '<', key)])]),
        ),
      )
      .$if(sort === 'name', (qb) => qb.orderBy('u.sort_name', 'asc').orderBy('u.anchor_key', 'asc'))
      .$if(sort === 'updated', (qb) => qb.orderBy('u.sort_time', 'desc').orderBy('u.anchor_key', 'desc'))
      .limit(limit)
      .execute();
    return rows.map((row) => ({
      anchor_key: Number(row.anchor_key),
      sort_name: row.sort_name,
      sort_time: row.sort_time,
    }));
  }

  /**
   * The uses of the entries `anchors` the user reaches (every use when
   * `anchors` is null), with the entry each stands for: trip places first,
   * then saved places, each in id order.
   */
  async usesOf(arms: LibraryArms, anchors: number[] | null): Promise<LibraryUseRow[]> {
    const db = this.db();
    const rows = await db
      .selectFrom(this.entries(db, arms, NO_MATCH))
      .select(['u.anchor_key', 'u.from_list', 'u.use_id', 'u.linked'])
      .$if(anchors !== null, (qb) => qb.where('u.anchor_key', 'in', idsOrNone(anchors ?? [])))
      .orderBy('u.from_list')
      .orderBy('u.use_id')
      .execute();
    return rows.map(useRowOf);
  }

  /** Which of the uses (from_list 0: a trip place, 1: a saved place) the user reaches, each with its entry. */
  async reachedUses(arms: LibraryArms, uses: readonly { fromList: number; useId: number }[]): Promise<LibraryUseRow[]> {
    if (uses.length === 0) return [];
    const db = this.db();
    const rows = await db
      .selectFrom(this.entries(db, arms, NO_MATCH))
      .select(['u.anchor_key', 'u.from_list', 'u.use_id', 'u.linked'])
      .where((eb) =>
        eb.or(uses.map((use) => eb.and([eb('u.from_list', '=', use.fromList), eb('u.use_id', '=', use.useId)]))),
      )
      .orderBy('u.from_list')
      .orderBy('u.use_id')
      .execute();
    return rows.map(useRowOf);
  }

  /** The entry the use stands for (from_list 0: a trip place, 1: a saved place), when the user reaches it. */
  async anchorOfUse(arms: LibraryArms, fromList: number, useId: number): Promise<number | null> {
    const db = this.db();
    const row = await db
      .selectFrom(this.entries(db, arms, NO_MATCH))
      .select('u.anchor_key')
      .where('u.from_list', '=', fromList)
      .where('u.use_id', '=', useId)
      .executeTakeFirst();
    return row ? Number(row.anchor_key) : null;
  }

  /**
   * The user's personal tags on the targets (PLC-21), by name: on their own
   * places or ones merged into them, on trip places, on saved places. Only
   * the user's own personal tags, so nobody reads another person's.
   */
  async entryTags(
    userId: number,
    targets: { identityIds: number[]; placeIds: number[]; collectionPlaceIds: number[] },
  ): Promise<LibraryEntryTagRow[]> {
    const { identityIds, placeIds, collectionPlaceIds } = targets;
    if (identityIds.length + placeIds.length + collectionPlaceIds.length === 0) return [];
    return await this.db()
      .selectFrom('personal_place_tags as pt')
      .innerJoin('tags as tg', 'tg.id', 'pt.tag_id')
      .leftJoin('user_places as upt', 'upt.id', 'pt.user_place_id')
      .select([
        'tg.id',
        'tg.name',
        'tg.color',
        'pt.user_place_id',
        'upt.merged_into_id',
        'pt.place_id',
        'pt.collection_place_id',
      ])
      .where('tg.user_id', '=', userId)
      .where('tg.trip_id', 'is', null)
      .where((eb) =>
        eb.or([
          eb.and([
            eb('upt.user_id', '=', userId),
            eb.or([eb('upt.id', 'in', idsOrNone(identityIds)), eb('upt.merged_into_id', 'in', idsOrNone(identityIds))]),
          ]),
          eb('pt.place_id', 'in', idsOrNone(placeIds)),
          eb('pt.collection_place_id', 'in', idsOrNone(collectionPlaceIds)),
        ]),
      )
      .orderBy('tg.name')
      .orderBy('tg.id')
      .execute();
  }

  /** The trip places with their trip and category, for the entries of a page. */
  async tripPlaces(placeIds: number[], tripIds: number[]): Promise<LibraryTripPlaceRow[]> {
    return await this.db()
      .selectFrom('places as p')
      .innerJoin('trips as t', 't.id', 'p.trip_id')
      .leftJoin('categories as c', 'c.id', 'p.category_id')
      .select([
        'p.id',
        'p.trip_id',
        'p.name',
        'p.address',
        'p.lat',
        'p.lng',
        'p.image_url',
        'p.updated_at',
        'p.description',
        'p.website',
        'p.phone',
        'p.google_place_id',
        'p.google_ftid',
        'p.osm_id',
        'c.id as category_id',
        'c.name as category_name',
        'c.color as category_color',
        'c.icon as category_icon',
        't.title as trip_title',
        't.start_date as trip_start',
        't.end_date as trip_end',
        't.user_id as trip_owner_id',
        't.cover_image as trip_cover',
      ])
      .where('p.id', 'in', idsOrNone(placeIds))
      .where('p.trip_id', 'in', idsOrNone(tripIds))
      .orderBy('p.id')
      .execute();
  }

  /** The saved places `ids` of `collectionIds`, each with its list, ordered by list name. */
  async savedPlaces(collectionIds: number[], ids: number[]): Promise<LibraryCollectionPlaceRow[]> {
    return await this.db()
      .selectFrom('collection_places as cp')
      .innerJoin('collections as col', 'col.id', 'cp.collection_id')
      .leftJoin('categories as c', 'c.id', 'cp.category_id')
      .select([
        'cp.id',
        'cp.collection_id',
        'col.name as collection_name',
        'col.color as collection_color',
        'col.icon as collection_icon',
        'cp.status',
        'cp.name',
        'cp.address',
        'cp.lat',
        'cp.lng',
        'cp.image_url',
        'cp.updated_at',
        'cp.description',
        'cp.website',
        'cp.phone',
        'cp.google_place_id',
        'cp.google_ftid',
        'cp.osm_id',
        'c.id as category_id',
        'c.name as category_name',
        'c.color as category_color',
        'c.icon as category_icon',
      ])
      .where('cp.collection_id', 'in', idsOrNone(collectionIds))
      .where('cp.id', 'in', idsOrNone(ids))
      .orderBy('col.name')
      .orderBy('cp.id')
      .execute();
  }

  /** The user's own places `ids`, with their category. */
  async identities(userId: number, ids: number[]): Promise<LibraryIdentityRow[]> {
    return await this.db()
      .selectFrom('user_places as up')
      .leftJoin('categories as c', 'c.id', 'up.category_id')
      .select([
        'up.id',
        'up.name',
        'up.address',
        'up.lat',
        'up.lng',
        'up.google_place_id',
        'up.google_ftid',
        'up.osm_id',
        'up.updated_at',
        'c.id as category_id',
        'c.name as category_name',
        'c.color as category_color',
        'c.icon as category_icon',
      ])
      .where('up.user_id', '=', userId)
      .where('up.id', 'in', idsOrNone(ids))
      .execute();
  }

  /**
   * The user's role on each of `collectionIds`: owner, or an accepted member
   * row's role read the way `resolveCollectionRole` reads it. A list with
   * neither reads as viewer, so it is never editable by mistake.
   */
  async collectionRoles(userId: number, collectionIds: number[]): Promise<LibraryCollectionRole[]> {
    const db = this.db();
    const ids = idsOrNone(collectionIds);
    const lists = await db.selectFrom('collections').select(['id', 'owner_id']).where('id', 'in', ids).execute();
    const members = await db
      .selectFrom('collection_members')
      .select(['collection_id', 'role'])
      .where('user_id', '=', userId)
      .where('status', '=', 'accepted')
      .where('collection_id', 'in', ids)
      .execute();
    const memberRole = new Map(members.map((row) => [row.collection_id, row.role]));
    return lists.map((list) => {
      if (list.owner_id === userId) return { id: list.id, role: 'owner' as const };
      const stored = memberRole.get(list.id);
      return { id: list.id, role: stored === undefined ? ('viewer' as const) : memberRoleOf(stored) };
    });
  }

  async tripPlaceNotes(placeIds: number[]): Promise<LibraryNotesRow[]> {
    return await this.db()
      .selectFrom('places')
      .select(['id', 'notes'])
      .where('id', 'in', idsOrNone(placeIds))
      .execute();
  }

  async savedPlaceNotes(collectionPlaceIds: number[]): Promise<LibraryNotesRow[]> {
    return await this.db()
      .selectFrom('collection_places')
      .select(['id', 'notes'])
      .where('id', 'in', idsOrNone(collectionPlaceIds))
      .execute();
  }

  /** The labels of the saved places, in each list's label order. */
  async savedPlaceLabels(collectionPlaceIds: number[]): Promise<LibraryLabelRow[]> {
    return await this.db()
      .selectFrom('collection_place_labels as cpl')
      .innerJoin('collection_labels as l', 'l.id', 'cpl.label_id')
      .select(['cpl.collection_place_id', 'l.id', 'l.name', 'l.color'])
      .where('cpl.collection_place_id', 'in', idsOrNone(collectionPlaceIds))
      .orderBy('l.sort_order')
      .orderBy('l.id')
      .execute();
  }

  async savedPlaceRatings(collectionPlaceIds: number[]): Promise<LibraryRatingRow[]> {
    return await this.db()
      .selectFrom('collection_place_ratings')
      .select(['collection_place_id as target_id', 'user_id', 'rating'])
      .where('collection_place_id', 'in', idsOrNone(collectionPlaceIds))
      .execute();
  }

  async tripPlaceRatings(placeIds: number[]): Promise<LibraryRatingRow[]> {
    return await this.db()
      .selectFrom('place_ratings')
      .select(['place_id as target_id', 'user_id', 'rating'])
      .where('place_id', 'in', idsOrNone(placeIds))
      .execute();
  }

  /** The days each place is planned on, in day order, with the time set there. */
  async plannedDays(placeIds: number[]): Promise<LibraryDayRow[]> {
    return await this.db()
      .selectFrom('day_assignments as da')
      .innerJoin('days as d', 'd.id', 'da.day_id')
      .select([
        'da.place_id',
        'd.id as day_id',
        'd.day_number',
        'd.date',
        'd.title',
        'da.assignment_time as time',
        'da.assignment_end_time as end_time',
      ])
      .where('da.place_id', 'in', idsOrNone(placeIds))
      .orderBy('d.day_number')
      .orderBy('da.order_index')
      .orderBy('da.id')
      .execute();
  }

  /** Which of the places a stay points at, and which a booking points at. */
  async bookedPlaces(placeIds: number[]): Promise<{ stays: number[]; bookings: number[] }> {
    const db = this.db();
    const ids = idsOrNone(placeIds);
    const stays = await db
      .selectFrom('day_accommodations')
      .select('place_id')
      .distinct()
      .where('place_id', 'in', ids)
      .execute();
    const bookings = await db
      .selectFrom('reservations')
      .select('place_id')
      .distinct()
      .where('place_id', 'in', ids)
      .execute();
    const present = (rows: { place_id: number | null }[]) =>
      rows.flatMap((row) => (row.place_id === null ? [] : [row.place_id]));
    return { stays: present(stays), bookings: present(bookings) };
  }
}

/** A use as the union reads it, its numbers as numbers whatever the engine hands back. */
function useRowOf(row: { anchor_key: unknown; from_list: unknown; use_id: unknown; linked: unknown }): LibraryUseRow {
  return {
    anchor_key: Number(row.anchor_key),
    from_list: Number(row.from_list),
    use_id: Number(row.use_id),
    linked: Number(row.linked) === 1,
  };
}
