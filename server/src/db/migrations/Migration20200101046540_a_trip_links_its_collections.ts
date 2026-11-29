import { engineDdl } from '../migration-utils';
import { Migration } from '@mikro-orm/migrations';

/**
 * PLC-15/PLC-16: a trip can name lists of saved places it draws on. The link
 * gives nobody access: a member of the trip sees a linked list only when the
 * list is open to them anyway. It goes with the trip and with the list;
 * `linked_by` names who linked it, kept as unknown when that account goes.
 */
export class Migration20200101046540_a_trip_links_its_collections extends Migration {
  override name = 'Migration20200101046540_a_trip_links_its_collections';

  override up(): void {
    engineDdl(this, {
      sqlite: [
        `CREATE TABLE trip_collection_links (
          id INTEGER PRIMARY KEY,
          trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
          collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
          linked_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          UNIQUE (trip_id, collection_id)
        )`,
        'CREATE INDEX idx_trip_collection_links_collection_id ON trip_collection_links(collection_id)',
        'CREATE INDEX idx_trip_collection_links_linked_by ON trip_collection_links(linked_by)',
      ],
      postgres: [
        'create table "trip_collection_links" ("id" bigserial primary key, "trip_id" bigint not null, "collection_id" bigint not null, "created_at" text null default to_char((CURRENT_TIMESTAMP AT TIME ZONE \'UTC\'), \'YYYY-MM-DD HH24:MI:SS\'), "linked_by" bigint null)',
        'create index "idx_trip_collection_links_collection_id" on "trip_collection_links" ("collection_id")',
        'create index "idx_trip_collection_links_linked_by" on "trip_collection_links" ("linked_by")',
        'alter table "trip_collection_links" add constraint "trip_collection_links_trip_id_collection_id_unique" unique ("trip_id", "collection_id")',
        'alter table "trip_collection_links" add constraint "trip_collection_links_trip_id_foreign" foreign key ("trip_id") references "trips" ("id") on delete cascade',
        'alter table "trip_collection_links" add constraint "trip_collection_links_collection_id_foreign" foreign key ("collection_id") references "collections" ("id") on delete cascade',
        'alter table "trip_collection_links" add constraint "trip_collection_links_linked_by_foreign" foreign key ("linked_by") references "users" ("id") on delete set null',
      ],
    });
  }
}
