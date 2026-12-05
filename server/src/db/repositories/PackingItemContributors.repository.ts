import type { PackingItemContributors } from '../entities/PackingItemContributors.entity';
import type { DB } from '../kysely/db';
import { TrekRepository } from './_shared/trek-repository';

/** PK3's contributor projection (`enrichItems`). */
export interface PackingItemContributorRow {
  item_id: number;
  user_id: number;
  status: string;
  username: string;
}

type PackingItemContributorsKyselyDB = Pick<DB, 'packing_item_contributors' | 'users'>;

/**
 * `packing_item_contributors` — "I can bring that too" co-contributors on a
 * Common item (#858). Unlike `packing_item_recipients`/`packing_bag_members`
 * (folded onto `PackingItemsRepository`/`PackingBagsRepository` — see their
 * class docstrings), this pivot HAS its own entity
 * (`PackingItemContributors.entity.ts`, `.pivotEntity(...)`-declared on
 * `PackingItems`) with a genuine composite primary key (`item` + `user`,
 * both `.primary()` — R5, confirmed against
 * `Migration20200101022900_three_tier_packing_sharing.ts:23-30`'s own
 * `PRIMARY KEY (item_id, user_id)`), the only join table in this cluster
 * shaped that way (every sibling uses a surrogate `id` PK + a `uniques`
 * array instead). Both columns identify a contribution, including when a
 * bulk write keeps an existing person's record.
 */
export class PackingItemContributorsRepository extends TrekRepository<PackingItemContributors> {
  /**
   * PK3 (`enrichItems`'s contributor read) — `SELECT c.item_id, c.user_id,
   * c.status, COALESCE(u.display_name, u.username) AS username FROM
   * packing_item_contributors c JOIN users u ON u.id = c.user_id WHERE
   * c.item_id IN (${…})`. Kysely: `item_id` is `persist(false)` (the
   * physical mirror of the composite-PK `item` relation).
   */
  async listForItems(item_ids: number[]): Promise<PackingItemContributorRow[]> {
    if (item_ids.length === 0) return [];
    return await this.kysely<PackingItemContributorsKyselyDB>()
      .selectFrom('packing_item_contributors as c')
      .innerJoin('users as u', 'u.id', 'c.user_id')
      .select([
        'c.item_id',
        'c.user_id',
        'c.status',
        (eb) => eb.fn.coalesce('u.display_name', 'u.username').as('username'),
      ])
      .where('c.item_id', 'in', item_ids)
      .execute();
  }

  /** Keep an existing bringer's record when the same person is selected again. */
  async insertIgnore(item_id: number, user_id: number): Promise<void> {
    await this.insertManyIgnore(item_id, [user_id]);
  }

  async insertManyIgnore(item_id: number, user_ids: number[]): Promise<void> {
    if (user_ids.length === 0) return;
    await this.kysely<PackingItemContributorsKyselyDB>()
      .insertInto('packing_item_contributors')
      .values(user_ids.map((user_id) => ({ item_id, user_id, status: 'accepted' })))
      .onConflict((conflict) => conflict.columns(['item_id', 'user_id']).doNothing())
      .execute();
  }

  /** Remove former bringers when an editor replaces the whole selection. */
  async deleteExcept(item_id: number, user_ids: number[]): Promise<void> {
    if (user_ids.length === 0) return this.deleteForItem(item_id);
    await this.kysely<PackingItemContributorsKyselyDB>()
      .deleteFrom('packing_item_contributors')
      .where('item_id', '=', item_id)
      .where('user_id', 'not in', user_ids)
      .execute();
  }

  /** PK18 (`setItemSharing`'s leaving-Common cleanup) — `DELETE FROM packing_item_contributors WHERE item_id = ?`. */
  async deleteForItem(item_id: number): Promise<void> {
    await this.nativeDelete({ item: item_id });
  }

  /** PK22 (`removeContributor`) — `DELETE FROM packing_item_contributors WHERE item_id = ? AND user_id = ?`, the composite-PK match target. */
  async deleteOne(item_id: number, user_id: number): Promise<void> {
    await this.nativeDelete({ item: item_id, user: user_id });
  }
}
