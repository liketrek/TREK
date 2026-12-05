import { engineDdl } from '../migration-utils';
import { Migration } from '@mikro-orm/migrations';

/**
 * PLC-14: what changed in the details of a place, and who changed it. One row
 * is one field of one place that went from one value to another: of a trip
 * place (`place_id`) or of a saved place (`collection_place_id`), exactly one
 * of the two, as the CHECK holds. A saved place's change also names the list
 * it was made in (`collection_id`): a place moved to another list shows the
 * new list's members only what was changed there, never who edited it in the
 * old one, and the old changes come back with a move back.
 *
 * The rows go with their place, so a deleted place takes its history along,
 * and with their list, so a deleted list takes the changes made in it.
 * `user_id` names who made the change and is kept as unknown when that
 * account goes; `automatic` marks a value TREK filled in itself (a lookup
 * after an import, a picture from the photo cache), which nobody typed.
 *
 * A value that was cleared is no row of its own: clearing a field removes the
 * rows of that field, so what was deleted on purpose does not live on here.
 * Nothing existing is read or rewritten, so the history starts empty.
 */
export class Migration20200101046550_a_place_keeps_the_history_of_its_details extends Migration {
  override name = 'Migration20200101046550_a_place_keeps_the_history_of_its_details';

  override up(): void {
    engineDdl(this, {
      sqlite: [
        `CREATE TABLE place_change_log (
          id INTEGER PRIMARY KEY,
          place_id INTEGER REFERENCES places(id) ON DELETE CASCADE,
          collection_place_id INTEGER REFERENCES collection_places(id) ON DELETE CASCADE,
          collection_id INTEGER REFERENCES collections(id) ON DELETE CASCADE
            CHECK ((place_id IS NULL) <> (collection_place_id IS NULL) AND (collection_id IS NULL) = (collection_place_id IS NULL)),
          field TEXT NOT NULL,
          old_value TEXT,
          new_value TEXT,
          user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          automatic INTEGER NOT NULL DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`,
        'CREATE INDEX idx_place_change_log_place_id ON place_change_log(place_id)',
        'CREATE INDEX idx_place_change_log_collection_place_id ON place_change_log(collection_place_id)',
        'CREATE INDEX idx_place_change_log_collection_id ON place_change_log(collection_id)',
        'CREATE INDEX idx_place_change_log_user_id ON place_change_log(user_id)',
      ],
      postgres: [
        'create table "place_change_log" ("id" bigserial primary key, "place_id" bigint null, "collection_place_id" bigint null, "collection_id" bigint null, "field" text not null, "old_value" text null, "new_value" text null, "user_id" bigint null, "automatic" bigint not null default 0, "created_at" text null default to_char((CURRENT_TIMESTAMP AT TIME ZONE \'UTC\'), \'YYYY-MM-DD HH24:MI:SS\'))',
        'create index "idx_place_change_log_place_id" on "place_change_log" ("place_id")',
        'create index "idx_place_change_log_collection_place_id" on "place_change_log" ("collection_place_id")',
        'create index "idx_place_change_log_collection_id" on "place_change_log" ("collection_id")',
        'create index "idx_place_change_log_user_id" on "place_change_log" ("user_id")',
        'alter table "place_change_log" add constraint "place_change_log_collection_id_check" check ((place_id IS NULL) <> (collection_place_id IS NULL) AND (collection_id IS NULL) = (collection_place_id IS NULL))',
        'alter table "place_change_log" add constraint "place_change_log_place_id_foreign" foreign key ("place_id") references "places" ("id") on delete cascade',
        'alter table "place_change_log" add constraint "place_change_log_collection_place_id_foreign" foreign key ("collection_place_id") references "collection_places" ("id") on delete cascade',
        'alter table "place_change_log" add constraint "place_change_log_collection_id_foreign" foreign key ("collection_id") references "collections" ("id") on delete cascade',
        'alter table "place_change_log" add constraint "place_change_log_user_id_foreign" foreign key ("user_id") references "users" ("id") on delete set null',
      ],
    });
  }
}
