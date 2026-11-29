import { engineDdl } from '../migration-utils';
import { Migration } from '@mikro-orm/migrations';

/**
 * PLC-21: a person puts their own tags on the entries of "All places". The
 * tags are the personal ones `tags` already holds (`trip_id` null); this
 * table says which entry carries which of them, and only ever for the person
 * who owns the tag, so nobody else on a trip or a list sees it.
 *
 * One row ties one tag to exactly one target, the one the entry is known by:
 * the person's own place (`user_place_id`, D5) where they put one together,
 * else the trip place (`place_id`) or the saved place
 * (`collection_place_id`) it stands for. The CHECK holds that shape, the
 * UNIQUEs that a tag sits on a target once. Every row goes with its tag and
 * with its target (ON DELETE CASCADE), so deleting a tag, an own place, a
 * trip place or a saved place takes its tags along and nothing else. Nothing
 * existing is read or rewritten.
 */
export class Migration20200101046580_a_person_tags_the_places_they_keep extends Migration {
  override name = 'Migration20200101046580_a_person_tags_the_places_they_keep';

  override up(): void {
    engineDdl(this, {
      sqlite: [
        `CREATE TABLE personal_place_tags (
          id INTEGER PRIMARY KEY,
          tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
          user_place_id INTEGER REFERENCES user_places(id) ON DELETE CASCADE,
          place_id INTEGER REFERENCES places(id) ON DELETE CASCADE,
          collection_place_id INTEGER REFERENCES collection_places(id) ON DELETE CASCADE
            CHECK ((user_place_id IS NOT NULL AND place_id IS NULL AND collection_place_id IS NULL) OR (user_place_id IS NULL AND place_id IS NOT NULL AND collection_place_id IS NULL) OR (user_place_id IS NULL AND place_id IS NULL AND collection_place_id IS NOT NULL)),
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          UNIQUE (tag_id, user_place_id),
          UNIQUE (tag_id, place_id),
          UNIQUE (tag_id, collection_place_id)
        )`,
        'CREATE INDEX idx_personal_place_tags_user_place_id ON personal_place_tags(user_place_id)',
        'CREATE INDEX idx_personal_place_tags_place_id ON personal_place_tags(place_id)',
        'CREATE INDEX idx_personal_place_tags_collection_place_id ON personal_place_tags(collection_place_id)',
      ],
      postgres: [
        'create table "personal_place_tags" ("id" bigserial primary key, "tag_id" bigint not null, "user_place_id" bigint null, "place_id" bigint null, "collection_place_id" bigint null, "created_at" text null default to_char((CURRENT_TIMESTAMP AT TIME ZONE \'UTC\'), \'YYYY-MM-DD HH24:MI:SS\'))',
        'create index "idx_personal_place_tags_user_place_id" on "personal_place_tags" ("user_place_id")',
        'create index "idx_personal_place_tags_place_id" on "personal_place_tags" ("place_id")',
        'create index "idx_personal_place_tags_collection_place_id" on "personal_place_tags" ("collection_place_id")',
        'alter table "personal_place_tags" add constraint "personal_place_tags_tag_id_collection_place_id_unique" unique ("tag_id", "collection_place_id")',
        'alter table "personal_place_tags" add constraint "personal_place_tags_tag_id_place_id_unique" unique ("tag_id", "place_id")',
        'alter table "personal_place_tags" add constraint "personal_place_tags_tag_id_user_place_id_unique" unique ("tag_id", "user_place_id")',
        'alter table "personal_place_tags" add constraint "personal_place_tags_collection_place_id_check" check ((user_place_id IS NOT NULL AND place_id IS NULL AND collection_place_id IS NULL) OR (user_place_id IS NULL AND place_id IS NOT NULL AND collection_place_id IS NULL) OR (user_place_id IS NULL AND place_id IS NULL AND collection_place_id IS NOT NULL))',
        'alter table "personal_place_tags" add constraint "personal_place_tags_tag_id_foreign" foreign key ("tag_id") references "tags" ("id") on delete cascade',
        'alter table "personal_place_tags" add constraint "personal_place_tags_user_place_id_foreign" foreign key ("user_place_id") references "user_places" ("id") on delete cascade',
        'alter table "personal_place_tags" add constraint "personal_place_tags_place_id_foreign" foreign key ("place_id") references "places" ("id") on delete cascade',
        'alter table "personal_place_tags" add constraint "personal_place_tags_collection_place_id_foreign" foreign key ("collection_place_id") references "collection_places" ("id") on delete cascade',
      ],
    });
  }
}
