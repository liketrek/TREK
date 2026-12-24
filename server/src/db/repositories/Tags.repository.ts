import type { Tags } from '../entities/Tags.entity';
import type { DB } from '../kysely/db';
import { findOwnedByUser, listForOwner } from './_shared/owned-lookup';
import { toRow, type AssertRowKeys } from './_shared/rows';
import { TrekRepository } from './_shared/trek-repository';

/** A `tags` row as the API emits it. `trip_id` is null on a personal tag and names the trip on one of its own. */
export interface TagRow {
  id: number;
  user_id: number;
  name: string;
  color: string | null;
  created_at: string | null;
  trip_id: number | null;
}

const _tagRowKeys: AssertRowKeys<TagRow, Tags> = true;

/**
 * One tag attached to one place, from `QueryHelpersService.loadTagsByPlaceIds`
 * (QH1). `user_id` is present only on the non-compact projection — `listForPlaces`
 * selects a narrower column set when `compact` is set, so a compact row never
 * carries the key at all (matching the legacy's destructuring, which drops it
 * rather than nulling it).
 */
export interface TagForPlaceRow {
  place_id: number;
  id: number;
  user_id?: number;
  name: string;
  color: string | null;
  created_at: string | null;
}

/**
 * `place_tags` (`place_id`, `tag_id`, `PRIMARY KEY (place_id, tag_id)`,
 * `Migration20200101000000_baseline_schema.ts:195-199` — verified against
 * the migration, not assumed) as `Places.entity.ts`'s own `place_tags`
 * many-to-many relation declares it — a PLAIN pivot table
 * (`p.manyToMany(Tags).pivotTable('place_tags')...`) with no owning entity of
 * its own (unlike `PackingItems`' `packing_item_contributors`, which has a
 * `pivotEntity`). Neither `em.upsert` nor `qb()` can target a table with no
 * entity mapping — both are bound to exactly one mapped entity — so
 * `TrekRepository.kysely()` (D3's sanctioned next escape hatch) is the only
 * API that reaches it.
 */
type PlaceTagsKyselyDB = Pick<DB, 'place_tags'>;

/** `tags` alone, for the reads that name their columns. */
type TagsKyselyDB = Pick<DB, 'tags'>;

/**
 * `place_tags` joined to `places` for TP46 (`trips.service.ts::copy`'s
 * place-tags read). The `trip_id` the caller passes stays `number | string`
 * (D4's T5 escape hatch, `TripsRepository.findAccessible`'s precedent, to
 * match `TripsService.copy`'s own `sourceTripId: string | number`) and is
 * cast to the column type only at the bind.
 */
type PlaceTagsForTripKyselyDB = Pick<DB, 'place_tags' | 'places'>;

/** The same join with the tags themselves, for the personal ones on a trip's places. */
type PersonalTagsOnTripKyselyDB = Pick<DB, 'tags' | 'place_tags' | 'places'>;

export class TagsRepository extends TrekRepository<Tags> {
  /**
   * `SELECT * FROM tags WHERE user_id = ? ORDER BY name ASC`, via the shared
   * `listForOwner` helper (`tags.user_id` is `NOT NULL`, a strictly-owned
   * entity — see `_shared/owned-lookup.ts`).
   */
  async listByUser(userId: number): Promise<TagRow[]> {
    const tags = await listForOwner<Tags, 'user', 'name'>(this, 'user', userId, 'name');
    return tags.map((tag) => toRow(tag) as TagRow);
  }

  /**
   * `SELECT * FROM tags WHERE id = ? AND user_id = ?`, via the shared
   * `findOwnedByUser` helper — an ownership check (RPC/MCP writes re-verify
   * with this before mutating), not a re-select following this repository's
   * own write (`createTag`/`patch` refresh/return their own entity
   * directly).
   *
   * `disableIdentityMap: true` by the base class's default (`_shared/
   * trek-repository.ts`, Plan 3b interlude B), per `findOwnedByUser`'s own
   * docstring — this is a "rows out" read, converted via `toRow` and
   * discarded.
   */
  async findByIdAndUser(id: number, userId: number): Promise<TagRow | null> {
    const tag = await findOwnedByUser<Tags, 'user'>(this, id, 'user', userId);
    return tag ? (toRow(tag) as TagRow) : null;
  }

  /**
   * The column set of the legacy INSERT:
   * `INSERT INTO tags (user_id, name, color) VALUES (?, ?, ?)`. The
   * `#10b981` defaulting stays in `TagsService` (D4's defaults rule) — this
   * writes exactly what it is given.
   *
   * `this.insert` (Plan 3b interlude B, finishing F2's sweep), never
   * `create()` + `persist().flush()`, same reasoning as
   * `CategoriesRepository.createCategory`: `flush()` commits the *whole*
   * unit of work of the request's `EntityManager`, not just this row.
   * Followed by a read-back (`findOne({ id })`, `disableIdentityMap: true`
   * by the base class's default): the returned row carries the generated
   * `id` and the `defaultRaw` `created_at` the same way a legacy
   * INSERT-then-reselect pair did.
   */
  async createTag(input: {
    user_id: number;
    name: string;
    color: string | null;
    /** The trip the tag is for; left out, it is `user_id`'s personal one. */
    trip_id?: number;
  }): Promise<TagRow> {
    const id = await this.insert({
      user: input.user_id,
      name: input.name,
      color: input.color,
      ...(input.trip_id === undefined ? {} : { trip: input.trip_id }),
    });
    const inserted = await this.findOne({ id });
    if (!inserted) {
      throw new Error('createTag: read-back after insert found no row');
    }
    return toRow(inserted) as TagRow;
  }

  /**
   * `UPDATE tags SET name = COALESCE(?, name), color = COALESCE(?, color)
   * WHERE id = ?`, re-selected — no `user_id` filter, matching the legacy
   * statement exactly. `nativeUpdate` only writes the keys present on
   * `changes` (the entity-API equivalent of `COALESCE` against a bind
   * parameter), so `TagsService` omits a field entirely, rather than
   * passing it as `undefined`, to leave it untouched — reproducing the
   * legacy `|| null` coalesce-away-empty-string behaviour. Returns `null`
   * when no row matches `id`, mirroring the legacy re-select's `undefined`.
   *
   * **Converted from `findOne({ refresh: true })` + `assign` + `flush()`
   * to `nativeUpdate` + a typed partial (Plan 3b interlude B, per
   * `task-1-rereview.md`'s ruling on `CategoriesRepository.patch`, applied
   * here identically): "convert them, don't complete the sweep on the
   * read."** `nativeUpdate` writes the given columns directly, with no ORM
   * change-set diff against an in-memory snapshot — that removes the whole
   * class of staleness `refresh: true` existed to guard against (Task 3
   * review, Important 1: an untouched column reading stale, a patch
   * silently dropped because it happened to match a stale in-memory value,
   * and a patch after `remove()` fabricating a row), not just the one B1
   * shape the rest of the program's `disableIdentityMap: true` ruling
   * closes. When `changes` is non-empty, `nativeUpdate`'s own affected-row
   * count IS the existence check (0 ⇒ `null`, no separate read); when
   * `changes` is empty, a plain existence read (`disableIdentityMap: true`
   * by the base class's default, like every other read in this repository
   * now) stands in for it. Either way the return value is a fresh read, not
   * the entity `assign` used to mutate in place.
   */
  async patch(id: number, changes: { name?: string; color?: string }): Promise<TagRow | null> {
    if (Object.keys(changes).length > 0) {
      const affected = await this.nativeUpdate({ id }, changes);
      if (affected === 0) return null;
    } else {
      const existing = await this.findOne({ id }, { fields: ['id'] });
      if (!existing) return null;
    }
    const tag = await this.findOne({ id });
    return tag ? (toRow(tag) as TagRow) : null;
  }

  /** `DELETE FROM tags WHERE id = ?`. Returns the affected row count. */
  async remove(id: number): Promise<number> {
    return this.nativeDelete({ id });
  }

  /**
   * `SELECT t.*, pt.place_id FROM tags t JOIN place_tags pt ON t.id = pt.tag_id
   *  WHERE pt.place_id IN (${…})` (`query-helpers.service.ts:41-45`, QH1) —
   * ONE method, TWO projections (Plan 3c Task 1 ruling): `compact` selects
   * `{id, name, color, created_at, place_id}`; the non-compact path selects
   * every `tags` column except the join key (`{id, user_id, name, color,
   * created_at, place_id}`), exactly the legacy's `t.*` minus `place_id`.
   *
   * Joined through `t.place_tags_inverse` (the inverse side of `Places.place_tags`,
   * a many-to-many over the `place_tags` pivot table): selecting the joined
   * place's own `id` as `place_id` is the same value the legacy's `pt.place_id`
   * read off the pivot row directly (the pivot's `place_id` column IS the
   * places row it points at), so this is not an approximation.
   *
   * Empty `placeIds` short-circuits before any query, matching the legacy
   * service method.
   */
  async listForPlaces(placeIds: number[], options?: { compact?: boolean }): Promise<TagForPlaceRow[]> {
    if (placeIds.length === 0) return [];
    if (options?.compact) {
      return this.qb('t')
        .join('t.place_tags_inverse', 'p')
        .select(['t.id', 't.name', 't.color', 't.created_at', 'p.id as place_id'])
        .where({ 'p.id': { $in: placeIds } })
        .execute<TagForPlaceRow[]>('all', false);
    }
    return this.qb('t')
      .join('t.place_tags_inverse', 'p')
      .select(['t.id', 't.user', 't.name', 't.color', 't.created_at', 'p.id as place_id'])
      .where({ 'p.id': { $in: placeIds } })
      .execute<TagForPlaceRow[]>('all', false);
  }

  // ---------------------------------------------------------------------------
  // Plan 3c Task 4 (`PlacesService`) — additive methods.
  // ---------------------------------------------------------------------------

  /**
   * PL2 (`PlacesService.tagsOnTrip`) — `` SELECT id, user_id, trip_id FROM tags
   * WHERE id IN (${…}) ``, what decides whether a trip may put a tag on a
   * place: the caller keeps a trip's own tag for that trip and a personal one
   * (`trip_id` null) while its `user_id` is on the roster, and every other id
   * drops silently.
   */
  async findByIds(ids: number[]): Promise<{ id: number; user_id: number; trip_id: number | null }[]> {
    if (ids.length === 0) return [];
    return await this.kysely<TagsKyselyDB>()
      .selectFrom('tags')
      .select(['id', 'user_id', 'trip_id'])
      .where('id', 'in', ids)
      .execute();
  }

  // ---------------------------------------------------------------------------
  // A trip's own tags (`trip_id` set): one list for everybody on the trip.
  // ---------------------------------------------------------------------------

  /** `SELECT * FROM tags WHERE trip_id = ? ORDER BY name ASC`: the trip's own tags, whoever created them. */
  async listByTrip(tripId: number): Promise<TagRow[]> {
    const tags = await this.find({ trip: tripId }, { orderBy: { name: 'asc' } });
    return tags.map((tag) => toRow(tag) as TagRow);
  }

  /**
   * `SELECT * FROM tags WHERE id = ? AND trip_id = ?`: one tag of the trip, or
   * null for a personal tag and for another trip's, so a write scoped to a trip
   * cannot reach either.
   */
  async findByIdAndTrip(id: number, tripId: number): Promise<TagRow | null> {
    const tag = await this.findOne({ id, trip: tripId });
    return tag ? (toRow(tag) as TagRow) : null;
  }

  // ---------------------------------------------------------------------------
  // Plan 3c Task 4 (`PlacesService.create`/`applyUpdate`, PL5/PL12/PL13) —
  // `place_tags` writes. `PlaceTagsKyselyDB` above documents why Kysely.
  // ---------------------------------------------------------------------------

  /**
   * PL5/PL13 — `INSERT OR IGNORE INTO place_tags (place_id, tag_id) VALUES
   * (?, ?)`, the legacy statement run once per tag id. One batched Kysely
   * insert with `onConflict((oc) => oc.columns(['place_id', 'tag_id'])
   * .doNothing())` on the pivot's real composite `PRIMARY KEY (place_id,
   * tag_id)` — SQLite's `ON CONFLICT (...) DO NOTHING` (supported since
   * SQLite 3.24, well within better-sqlite3's bundled version) is the
   * upsert-API-less equivalent of `INSERT OR IGNORE` for a table with no
   * entity mapping. Same end state as the legacy per-row loop (every
   * genuinely new pair inserted, every duplicate silently skipped); the
   * caller (`PlacesService.tagsOnTrip`) always hands an already
   * roster-scoped, deduplicated tag id list — the empty-array guard here is
   * defensive, matching every other batch-write method in this program.
   */
  async insertIgnore(place_id: number, tag_ids: number[]): Promise<void> {
    if (tag_ids.length === 0) return;
    await this.kysely<PlaceTagsKyselyDB>()
      .insertInto('place_tags')
      .values(tag_ids.map((tag_id) => ({ place_id, tag_id })))
      .onConflict((oc) => oc.columns(['place_id', 'tag_id']).doNothing())
      .execute();
  }

  /** PL12 — `DELETE FROM place_tags WHERE place_id = ?` (the replace-all half of an update). */
  async deleteForPlace(place_id: number): Promise<void> {
    await this.kysely<PlaceTagsKyselyDB>().deleteFrom('place_tags').where('place_id', '=', place_id).execute();
  }

  // ---------------------------------------------------------------------------
  // Plan 3c Task 8 (`TripsService.copy`) — additive.
  // ---------------------------------------------------------------------------

  /**
   * TP46 (`trips.service.ts::copy`'s place-tags read) — `SELECT pt.* FROM
   * place_tags pt JOIN places p ON p.id = pt.place_id WHERE p.trip_id = ?`,
   * every `place_tags` pair for every place in a trip. Kysely (the pivot has
   * no entity mapping of its own, `PlaceTagsKyselyDB`'s own docstring); TP47
   * (the `INSERT OR IGNORE` write half) reuses {@link insertIgnore} above,
   * called once per row with a single-element `tag_ids` array — the same
   * shape the legacy per-row loop wrote in.
   */
  async listPlaceTagsForTrip(trip_id: number | string): Promise<{ place_id: number; tag_id: number }[]> {
    return await this.kysely<PlaceTagsForTripKyselyDB>()
      .selectFrom('place_tags as pt')
      .innerJoin('places as p', 'p.id', 'pt.place_id')
      .select(['pt.place_id', 'pt.tag_id'])
      .where('p.trip_id', '=', trip_id as number)
      .execute();
  }

  /** The personal tags on a trip's places that belong to anybody but `userId`, each once and by name. */
  async listPersonalOfOthers(
    trip_id: number | string,
    userId: number,
  ): Promise<{ id: number; name: string; color: string | null }[]> {
    return await this.kysely<PersonalTagsOnTripKyselyDB>()
      .selectFrom('tags as t')
      .innerJoin('place_tags as pt', 'pt.tag_id', 't.id')
      .innerJoin('places as p', 'p.id', 'pt.place_id')
      .select(['t.id', 't.name', 't.color'])
      .distinct()
      .where('p.trip_id', '=', trip_id as number)
      .where('t.trip_id', 'is', null)
      .where('t.user_id', '!=', userId)
      .orderBy('t.name')
      .orderBy('t.id')
      .execute();
  }
}
