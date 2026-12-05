import type { UserPlaceMerges } from '../entities/UserPlaceMerges.entity';
import type { DB } from '../kysely/db';
import { TrekRepository } from './_shared/trek-repository';

type UserPlaceMergesDB = Pick<DB, 'user_place_merges'>;

/** A merge as its undo reads it; `moved_link_ids` is the stored JSON, decoded by the service. */
interface UserPlaceMergeRow {
  id: number;
  leading_id: number;
  merged_id: number;
  moved_link_ids: string;
}

/** `user_place_merges`: what a merge of two own places moved, kept until it is undone or nothing of it is left. */
export class UserPlaceMergesRepository extends TrekRepository<UserPlaceMerges> {
  private db() {
    return this.kysely<UserPlaceMergesDB>();
  }

  async record(userId: number, leadingId: number, mergedId: number, movedLinkIds: string): Promise<number> {
    const row = await this.db()
      .insertInto('user_place_merges')
      .values({ user_id: userId, leading_id: leadingId, merged_id: mergedId, moved_link_ids: movedLinkIds })
      .returning('id')
      .executeTakeFirstOrThrow();
    return row.id;
  }

  async findOwn(userId: number, id: number): Promise<UserPlaceMergeRow | null> {
    const row = await this.db()
      .selectFrom('user_place_merges')
      .select(['id', 'leading_id', 'merged_id', 'moved_link_ids'])
      .where('id', '=', id)
      .where('user_id', '=', userId)
      .executeTakeFirst();
    return row ?? null;
  }

  /** The merges of `userId`, of everyone when null. */
  async list(userId: number | null): Promise<UserPlaceMergeRow[]> {
    return await this.db()
      .selectFrom('user_place_merges')
      .select(['id', 'leading_id', 'merged_id', 'moved_link_ids'])
      .$if(userId !== null, (qb) => qb.where('user_id', '=', userId ?? 0))
      .orderBy('id')
      .execute();
  }

  async deleteIds(ids: number[]): Promise<void> {
    if (ids.length === 0) return;
    await this.db().deleteFrom('user_place_merges').where('id', 'in', ids).execute();
  }
}
