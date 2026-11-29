import type { PersonalPlaceTags } from '../entities/PersonalPlaceTags.entity';
import type { DB } from '../kysely/db';
import { TrekRepository } from './_shared/trek-repository';

type PersonalPlaceTagsDB = Pick<DB, 'personal_place_tags' | 'tags' | 'user_places'>;

/** Kysely cannot bind an empty IN list and no row has the id 0, so none reads as this. */
const idsOrNone = (ids: readonly number[]): number[] => (ids.length > 0 ? [...ids] : [0]);

/** How many assignments one INSERT writes at most (four bound values each). */
const INSERT_BLOCK = 500;

/** A personal tag as the places library shows it. */
interface PersonalTagRow {
  id: number;
  name: string;
  color: string | null;
}

/**
 * What a tag sits on: the person's own places (and the ones merged into
 * them), trip places and saved places. Each list may be empty.
 */
interface PersonalTagTargets {
  identityIds: readonly number[];
  placeIds: readonly number[];
  collectionPlaceIds: readonly number[];
}

/** One tag on one target, exactly one of the three set. */
export interface PersonalTagAssignment {
  tag_id: number;
  user_place_id: number | null;
  place_id: number | null;
  collection_place_id: number | null;
}

/**
 * PLC-21: which entry of "All places" carries which personal tag of its
 * owner. Every statement is bounded by the owner: a tag counts only while it
 * is `userId`'s and personal (`trip_id` null), so no call reaches another
 * person's tags or a trip's. Which targets a person may tag is the caller's
 * check (the library's reach); this class checks no access itself.
 */
export class PersonalPlaceTagsRepository extends TrekRepository<PersonalPlaceTags> {
  private db() {
    return this.kysely<PersonalPlaceTagsDB>();
  }

  /** The personal tags of `userId` among `ids`, by name. */
  async ownTags(userId: number, ids: readonly number[]): Promise<PersonalTagRow[]> {
    if (ids.length === 0) return [];
    return await this.db()
      .selectFrom('tags')
      .select(['id', 'name', 'color'])
      .where('user_id', '=', userId)
      .where('trip_id', 'is', null)
      .where('id', 'in', [...ids])
      .orderBy('name')
      .orderBy('id')
      .execute();
  }

  /**
   * Puts the tags on their targets; one already there stays as it is. In
   * blocks, one after the other, so a large change stays under the engines'
   * limits on bound parameters.
   */
  async add(rows: readonly PersonalTagAssignment[]): Promise<void> {
    const blocks = Array.from({ length: Math.ceil(rows.length / INSERT_BLOCK) }, (_, index) =>
      rows.slice(index * INSERT_BLOCK, (index + 1) * INSERT_BLOCK),
    );
    await blocks.reduce<Promise<void>>(async (previous, block) => {
      await previous;
      await this.db()
        .insertInto('personal_place_tags')
        .values(block.map((row) => ({ ...row })))
        .onConflict((oc) => oc.doNothing())
        .execute();
    }, Promise.resolve());
  }

  /**
   * Takes `userId`'s tags (all of them, or `tagIds`) off the targets, an own
   * place's included the ones merged into it. Returns how many came off.
   */
  async remove(userId: number, targets: PersonalTagTargets, tagIds: readonly number[] | null): Promise<number> {
    if (tagIds !== null && tagIds.length === 0) return 0;
    const db = this.db();
    const own = db
      .selectFrom('tags')
      .select('id')
      .where('user_id', '=', userId)
      .where('trip_id', 'is', null)
      .$if(tagIds !== null, (qb) => qb.where('id', 'in', idsOrNone(tagIds ?? [])));
    const identities = db
      .selectFrom('user_places')
      .select('id')
      .where('user_id', '=', userId)
      .where((eb) =>
        eb.or([
          eb('id', 'in', idsOrNone(targets.identityIds)),
          eb('merged_into_id', 'in', idsOrNone(targets.identityIds)),
        ]),
      );
    const result = await db
      .deleteFrom('personal_place_tags')
      .where('tag_id', 'in', own)
      .where((eb) =>
        eb.or([
          eb('user_place_id', 'in', identities),
          eb('place_id', 'in', idsOrNone(targets.placeIds)),
          eb('collection_place_id', 'in', idsOrNone(targets.collectionPlaceIds)),
        ]),
      )
      .executeTakeFirst();
    return Number(result.numDeletedRows);
  }
}
