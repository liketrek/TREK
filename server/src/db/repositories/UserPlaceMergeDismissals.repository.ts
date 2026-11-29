import type { UserPlaceMergeDismissals } from '../entities/UserPlaceMergeDismissals.entity';
import type { DB } from '../kysely/db';
import { TrekRepository } from './_shared/trek-repository';

type DismissalsDB = Pick<DB, 'user_place_merge_dismissals'>;

/** A turned-down suggestion by one use of each side (`trip:<id>`, `list:<id>`), the smaller first. */
interface DismissedPair {
  key_a: string;
  key_b: string;
}

/** `user_place_merge_dismissals`: the duplicate suggestions a person turned down, so they do not come back. */
export class UserPlaceMergeDismissalsRepository extends TrekRepository<UserPlaceMergeDismissals> {
  private db() {
    return this.kysely<DismissalsDB>();
  }

  /** Keeps the pair; turning it down twice changes nothing. */
  async dismiss(userId: number, pair: DismissedPair): Promise<void> {
    await this.db()
      .insertInto('user_place_merge_dismissals')
      .values({ user_id: userId, key_a: pair.key_a, key_b: pair.key_b })
      .onConflict((oc) => oc.columns(['user_id', 'key_a', 'key_b']).doNothing())
      .execute();
  }

  async listForUser(userId: number): Promise<DismissedPair[]> {
    return await this.db()
      .selectFrom('user_place_merge_dismissals')
      .select(['key_a', 'key_b'])
      .where('user_id', '=', userId)
      .execute();
  }
}
