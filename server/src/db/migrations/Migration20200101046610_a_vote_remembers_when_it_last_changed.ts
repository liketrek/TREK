import { engineDdl } from '../migration-utils';
import { Migration } from '@mikro-orm/migrations';

/**
 * A vote belongs to its person and is the same on every copy of a place they
 * have (All places), so where two copies still disagree, the one the person
 * changed last is their vote. `created_at` only says when a vote was first
 * cast, because changing a vote updates its row in place.
 *
 * `updated_at` on `place_ratings` and `collection_place_ratings` is set on
 * every write of a vote from now on. It stays empty on every existing row,
 * which then reads as changed when it was cast, exactly what TREK could tell
 * about it before this step.
 */
export class Migration20200101046610_a_vote_remembers_when_it_last_changed extends Migration {
  override name = 'Migration20200101046610_a_vote_remembers_when_it_last_changed';

  override up(): void {
    engineDdl(this, {
      sqlite: [
        'ALTER TABLE place_ratings ADD COLUMN updated_at DATETIME',
        'ALTER TABLE collection_place_ratings ADD COLUMN updated_at DATETIME',
      ],
      postgres: [
        'alter table "place_ratings" add "updated_at" text null',
        'alter table "collection_place_ratings" add "updated_at" text null',
      ],
    });
  }
}
