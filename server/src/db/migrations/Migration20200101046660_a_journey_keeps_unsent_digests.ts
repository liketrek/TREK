import { engineDdl } from '../migration-utils';
import { Migration } from '@mikro-orm/migrations';

export class Migration20200101046660_a_journey_keeps_unsent_digests extends Migration {
  override name = 'Migration20200101046660_a_journey_keeps_unsent_digests';

  override up(): void {
    engineDdl(this, {
      sqlite: ['ALTER TABLE journey_share_subscribers ADD COLUMN pending_digest_entries TEXT'],
      postgres: ['alter table "journey_share_subscribers" add "pending_digest_entries" text null'],
    });
  }
}
