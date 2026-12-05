import { engineDdl } from '../migration-utils';
import { Migration } from '@mikro-orm/migrations';

/**
 * D5/PLC-13: a person's own idea of which trip places and saved places are one
 * place. Nothing here is shared: every row belongs to one account and only
 * groups that account's "All places".
 *
 * `user_places` is one place as the user sees it, with the name and position
 * they chose for it. It is never written back into a trip or a list. A row
 * only comes into being by an explicit action (assigning or merging); one that
 * was merged into another keeps `merged_into_id` so the merge can be taken back.
 *
 * `user_place_links` ties one use (a trip place or a saved place, exactly one
 * of the two) to an identity. A use belongs to at most one identity per user.
 * The links go with the use, so a deleted place or list drops them; an identity
 * left without links is removed by the service, not here.
 *
 * `user_place_merges` keeps what a merge moved and made (each link id with the
 * use it names, JSON) so it can be undone, and `user_place_merge_dismissals`
 * the duplicate suggestions the user turned down, by one use of each side in order.
 */
export class Migration20200101046530_a_user_keeps_their_own_place_identities extends Migration {
  override name = 'Migration20200101046530_a_user_keeps_their_own_place_identities';

  override up(): void {
    engineDdl(this, {
      sqlite: [
        `CREATE TABLE user_places (
          id INTEGER PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          lat REAL,
          lng REAL,
          address TEXT,
          category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
          google_place_id TEXT,
          google_ftid TEXT,
          osm_id TEXT,
          merged_into_id INTEGER REFERENCES user_places(id) ON DELETE SET NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`,
        'CREATE INDEX idx_user_places_user_id ON user_places(user_id)',
        'CREATE INDEX idx_user_places_category_id ON user_places(category_id)',
        'CREATE INDEX idx_user_places_merged_into_id ON user_places(merged_into_id)',
        `CREATE TABLE user_place_links (
          id INTEGER PRIMARY KEY,
          user_place_id INTEGER NOT NULL REFERENCES user_places(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          place_id INTEGER REFERENCES places(id) ON DELETE CASCADE,
          collection_place_id INTEGER REFERENCES collection_places(id) ON DELETE CASCADE
            CHECK ((place_id IS NULL) <> (collection_place_id IS NULL)),
          linked_by TEXT NOT NULL DEFAULT 'user' CHECK (linked_by IN ('user', 'merge')),
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          UNIQUE (user_id, place_id),
          UNIQUE (user_id, collection_place_id)
        )`,
        'CREATE INDEX idx_user_place_links_user_place_id ON user_place_links(user_place_id)',
        'CREATE INDEX idx_user_place_links_place_id ON user_place_links(place_id)',
        'CREATE INDEX idx_user_place_links_collection_place_id ON user_place_links(collection_place_id)',
        `CREATE TABLE user_place_merges (
          id INTEGER PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          leading_id INTEGER NOT NULL REFERENCES user_places(id) ON DELETE CASCADE,
          merged_id INTEGER NOT NULL REFERENCES user_places(id) ON DELETE CASCADE,
          moved_link_ids TEXT NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`,
        'CREATE INDEX idx_user_place_merges_user_id ON user_place_merges(user_id)',
        'CREATE INDEX idx_user_place_merges_leading_id ON user_place_merges(leading_id)',
        'CREATE INDEX idx_user_place_merges_merged_id ON user_place_merges(merged_id)',
        `CREATE TABLE user_place_merge_dismissals (
          id INTEGER PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          key_a TEXT NOT NULL,
          key_b TEXT NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          UNIQUE (user_id, key_a, key_b)
        )`,
      ],
      postgres: [
        'create table "user_places" ("id" bigserial primary key, "user_id" bigint not null, "name" text not null, "lat" double precision null, "lng" double precision null, "address" text null, "category_id" bigint null, "google_place_id" text null, "google_ftid" text null, "osm_id" text null, "merged_into_id" bigint null, "created_at" text null default to_char((CURRENT_TIMESTAMP AT TIME ZONE \'UTC\'), \'YYYY-MM-DD HH24:MI:SS\'), "updated_at" text null default to_char((CURRENT_TIMESTAMP AT TIME ZONE \'UTC\'), \'YYYY-MM-DD HH24:MI:SS\'))',
        'create index "idx_user_places_user_id" on "user_places" ("user_id")',
        'create index "idx_user_places_category_id" on "user_places" ("category_id")',
        'create index "idx_user_places_merged_into_id" on "user_places" ("merged_into_id")',
        'create table "user_place_links" ("id" bigserial primary key, "user_place_id" bigint not null, "user_id" bigint not null, "place_id" bigint null, "collection_place_id" bigint null, "linked_by" text not null default \'user\', "created_at" text null default to_char((CURRENT_TIMESTAMP AT TIME ZONE \'UTC\'), \'YYYY-MM-DD HH24:MI:SS\'))',
        'create index "idx_user_place_links_user_place_id" on "user_place_links" ("user_place_id")',
        'create index "idx_user_place_links_place_id" on "user_place_links" ("place_id")',
        'create index "idx_user_place_links_collection_place_id" on "user_place_links" ("collection_place_id")',
        'alter table "user_place_links" add constraint "user_place_links_user_id_collection_place_id_unique" unique ("user_id", "collection_place_id")',
        'alter table "user_place_links" add constraint "user_place_links_user_id_place_id_unique" unique ("user_id", "place_id")',
        'alter table "user_place_links" add constraint "user_place_links_collection_place_id_check" check ((place_id IS NULL) <> (collection_place_id IS NULL))',
        'alter table "user_place_links" add constraint "user_place_links_linked_by_check" check ("linked_by" in (\'user\', \'merge\'))',
        'create table "user_place_merges" ("id" bigserial primary key, "user_id" bigint not null, "leading_id" bigint not null, "merged_id" bigint not null, "moved_link_ids" text not null, "created_at" text null default to_char((CURRENT_TIMESTAMP AT TIME ZONE \'UTC\'), \'YYYY-MM-DD HH24:MI:SS\'))',
        'create index "idx_user_place_merges_user_id" on "user_place_merges" ("user_id")',
        'create index "idx_user_place_merges_leading_id" on "user_place_merges" ("leading_id")',
        'create index "idx_user_place_merges_merged_id" on "user_place_merges" ("merged_id")',
        'create table "user_place_merge_dismissals" ("id" bigserial primary key, "user_id" bigint not null, "key_a" text not null, "key_b" text not null, "created_at" text null default to_char((CURRENT_TIMESTAMP AT TIME ZONE \'UTC\'), \'YYYY-MM-DD HH24:MI:SS\'))',
        'alter table "user_place_merge_dismissals" add constraint "user_place_merge_dismissals_user_id_key_a_key_b_unique" unique ("user_id", "key_a", "key_b")',
        'alter table "user_places" add constraint "user_places_user_id_foreign" foreign key ("user_id") references "users" ("id") on delete cascade',
        'alter table "user_places" add constraint "user_places_category_id_foreign" foreign key ("category_id") references "categories" ("id") on delete set null',
        'alter table "user_places" add constraint "user_places_merged_into_id_foreign" foreign key ("merged_into_id") references "user_places" ("id") on delete set null',
        'alter table "user_place_links" add constraint "user_place_links_user_place_id_foreign" foreign key ("user_place_id") references "user_places" ("id") on delete cascade',
        'alter table "user_place_links" add constraint "user_place_links_user_id_foreign" foreign key ("user_id") references "users" ("id") on delete cascade',
        'alter table "user_place_links" add constraint "user_place_links_place_id_foreign" foreign key ("place_id") references "places" ("id") on delete cascade',
        'alter table "user_place_links" add constraint "user_place_links_collection_place_id_foreign" foreign key ("collection_place_id") references "collection_places" ("id") on delete cascade',
        'alter table "user_place_merges" add constraint "user_place_merges_user_id_foreign" foreign key ("user_id") references "users" ("id") on delete cascade',
        'alter table "user_place_merges" add constraint "user_place_merges_leading_id_foreign" foreign key ("leading_id") references "user_places" ("id") on delete cascade',
        'alter table "user_place_merges" add constraint "user_place_merges_merged_id_foreign" foreign key ("merged_id") references "user_places" ("id") on delete cascade',
        'alter table "user_place_merge_dismissals" add constraint "user_place_merge_dismissals_user_id_foreign" foreign key ("user_id") references "users" ("id") on delete cascade',
      ],
    });
  }
}
