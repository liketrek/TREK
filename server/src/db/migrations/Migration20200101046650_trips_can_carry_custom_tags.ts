import { engineDdl } from '../migration-utils';
import { Migration } from '@mikro-orm/migrations';

export class Migration20200101046650_trips_can_carry_custom_tags extends Migration {
  override name = 'Migration20200101046650_trips_can_carry_custom_tags';

  override up(): void {
    engineDdl(this, {
      sqlite: ['ALTER TABLE trips ADD COLUMN tags_json TEXT'],
      postgres: ['ALTER TABLE "trips" ADD COLUMN "tags_json" text'],
    });
  }
}
