import { engineDdl } from '../migration-utils';
import { Migration } from '@mikro-orm/migrations';

/**
 * `Migration20200101046570_a_place_links_the_tours_and_bookings_it_is_about`
 * named the unique key of a saved place and a list tour with 66 characters.
 * Postgres keeps the first 63 of them, so the key landed as
 * `..._collection_tour_id_uni`, while MikroORM names one that long by a hash
 * of the full name, which is what the entities describe.
 *
 * The key is renamed on Postgres. Every Postgres database that ran 046570
 * holds the truncated name, so the rename cannot miss. SQLite keeps the key
 * as an unnamed table constraint and has nothing to change.
 */
export class Migration20200101046600_a_list_tour_link_keeps_its_full_unique_name extends Migration {
  override name = 'Migration20200101046600_a_list_tour_link_keeps_its_full_unique_name';

  override up(): void {
    engineDdl(this, {
      sqlite: [],
      postgres: [
        'alter table "place_activity_links" rename constraint "place_activity_links_collection_place_id_collection_tour_id_uni" to "place_activity_links_collection_place_id_collecti_252bd_unique"',
      ],
    });
  }
}
