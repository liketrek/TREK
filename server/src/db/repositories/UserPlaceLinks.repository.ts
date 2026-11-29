import type { TUserPlaceLinksLinkedBy, UserPlaceLinks } from '../entities/UserPlaceLinks.entity';
import type { DB } from '../kysely/db';
import { TrekRepository } from './_shared/trek-repository';

type UserPlaceLinksDB = Pick<DB, 'user_place_links'>;

/** One use as a link names it: a trip place or a saved place. */
export interface LinkedUse {
  kind: 'trip' | 'list';
  id: number;
}

/** A link as the writes read it. */
interface UserPlaceLinkRef {
  id: number;
  user_place_id: number;
}

/** A link with the own place it is in and the use it names. */
export interface UserPlaceLinkUse extends LinkedUse {
  link: number;
  user_place_id: number;
}

/**
 * `user_place_links`: which use belongs to which own place of a person (D5).
 * A use belongs to one own place per person at most, which the unique keys on
 * (user, place) and (user, saved place) hold.
 */
export class UserPlaceLinksRepository extends TrekRepository<UserPlaceLinks> {
  private db() {
    return this.kysely<UserPlaceLinksDB>();
  }

  async findForUse(userId: number, use: LinkedUse): Promise<UserPlaceLinkRef | null> {
    const row = await this.db()
      .selectFrom('user_place_links')
      .select(['id', 'user_place_id'])
      .where('user_id', '=', userId)
      .where(use.kind === 'trip' ? 'place_id' : 'collection_place_id', '=', use.id)
      .executeTakeFirst();
    return row ?? null;
  }

  /** Takes the uses out of whichever own place of the user holds them. */
  async detach(userId: number, uses: readonly LinkedUse[]): Promise<void> {
    if (uses.length === 0) return;
    const placeIds = uses.filter((use) => use.kind === 'trip').map((use) => use.id);
    const savedIds = uses.filter((use) => use.kind === 'list').map((use) => use.id);
    await this.db()
      .deleteFrom('user_place_links')
      .where('user_id', '=', userId)
      .where((eb) =>
        eb.or([
          eb('place_id', 'in', placeIds.length > 0 ? placeIds : [0]),
          eb('collection_place_id', 'in', savedIds.length > 0 ? savedIds : [0]),
        ]),
      )
      .execute();
  }

  /** Links uses no own place of the user holds (`detach` first) to `userPlaceId`; answers the new ids. */
  async insertUses(
    userId: number,
    userPlaceId: number,
    uses: readonly LinkedUse[],
    linkedBy: TUserPlaceLinksLinkedBy,
  ): Promise<number[]> {
    if (uses.length === 0) return [];
    const rows = await this.db()
      .insertInto('user_place_links')
      .values(
        uses.map((use) => ({
          user_place_id: userPlaceId,
          user_id: userId,
          place_id: use.kind === 'trip' ? use.id : null,
          collection_place_id: use.kind === 'list' ? use.id : null,
          linked_by: linkedBy,
        })),
      )
      .returning('id')
      .execute();
    return rows.map((row) => row.id);
  }

  async deleteOwn(userId: number, id: number): Promise<void> {
    await this.db().deleteFrom('user_place_links').where('id', '=', id).where('user_id', '=', userId).execute();
  }

  /** The links the own place holds, each with the use it names, in id order. */
  async linksOf(userId: number, userPlaceId: number): Promise<UserPlaceLinkUse[]> {
    const rows = await this.db()
      .selectFrom('user_place_links')
      .select(['id', 'user_place_id', 'place_id', 'collection_place_id'])
      .where('user_id', '=', userId)
      .where('user_place_id', '=', userPlaceId)
      .orderBy('id')
      .execute();
    return rows.map(linkUseOf);
  }

  /** The links `ids` that still exist, each with the own place it is in and the use it names. */
  async byIds(ids: number[]): Promise<UserPlaceLinkUse[]> {
    if (ids.length === 0) return [];
    const rows = await this.db()
      .selectFrom('user_place_links')
      .select(['id', 'user_place_id', 'place_id', 'collection_place_id'])
      .where('id', 'in', ids)
      .orderBy('id')
      .execute();
    return rows.map(linkUseOf);
  }

  /** Moves the user's links `ids` to the own place `userPlaceId`; a link gone by now is skipped. */
  async moveTo(userId: number, ids: number[], userPlaceId: number): Promise<void> {
    if (ids.length === 0) return;
    await this.db()
      .updateTable('user_place_links')
      .set({ user_place_id: userPlaceId })
      .where('user_id', '=', userId)
      .where('id', 'in', ids)
      .execute();
  }

  /** Deletes the user's links `ids`; a link gone by now is skipped. */
  async deleteIds(userId: number, ids: number[]): Promise<void> {
    if (ids.length === 0) return;
    await this.db().deleteFrom('user_place_links').where('user_id', '=', userId).where('id', 'in', ids).execute();
  }
}

/** A link row as `UserPlaceLinkUse`: the use it names, a trip place or a saved place. */
function linkUseOf(row: {
  id: number;
  user_place_id: number;
  place_id: number | null;
  collection_place_id: number | null;
}): UserPlaceLinkUse {
  return {
    link: row.id,
    user_place_id: row.user_place_id,
    kind: row.place_id === null ? 'list' : 'trip',
    id: row.place_id ?? row.collection_place_id ?? 0,
  };
}
