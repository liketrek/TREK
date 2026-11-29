import { engineDdl } from '../migration-utils';
import { Migration } from '@mikro-orm/migrations';

/**
 * PLC-18: a place names the bookings and tours it is about. One row ties one
 * place to one activity of the same trip or the same list, never both kinds:
 * a trip place (`place_id`) to a booking (`reservation_id`) or a tour
 * (`tour_place_id`, the tour's own place) of its trip, or a saved place
 * (`collection_place_id`) to a tour kept in its list (`collection_tour_id`).
 * The CHECK holds that shape; that both ends belong to the same trip or list
 * is checked by the write, which reads both.
 *
 * A row goes with either end, so deleting the place, the booking or the tour
 * takes the link along and nothing else. `linked_by` names who linked it and
 * is kept as unknown when that account goes. Nothing existing is read or
 * rewritten: a booking that names its place already is shown from the
 * booking itself, never copied in here.
 */
export class Migration20200101046570_a_place_links_the_tours_and_bookings_it_is_about extends Migration {
  override name = 'Migration20200101046570_a_place_links_the_tours_and_bookings_it_is_about';

  override up(): void {
    engineDdl(this, {
      sqlite: [
        `CREATE TABLE place_activity_links (
          id INTEGER PRIMARY KEY,
          place_id INTEGER REFERENCES places(id) ON DELETE CASCADE,
          reservation_id INTEGER REFERENCES reservations(id) ON DELETE CASCADE,
          tour_place_id INTEGER REFERENCES tours(place_id) ON DELETE CASCADE,
          collection_place_id INTEGER REFERENCES collection_places(id) ON DELETE CASCADE,
          collection_tour_id INTEGER REFERENCES collection_tours(id) ON DELETE CASCADE
            CHECK ((place_id IS NOT NULL AND collection_place_id IS NULL AND collection_tour_id IS NULL AND (reservation_id IS NULL) <> (tour_place_id IS NULL)) OR (place_id IS NULL AND reservation_id IS NULL AND tour_place_id IS NULL AND collection_place_id IS NOT NULL AND collection_tour_id IS NOT NULL)),
          linked_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          UNIQUE (place_id, reservation_id),
          UNIQUE (place_id, tour_place_id),
          UNIQUE (collection_place_id, collection_tour_id)
        )`,
        'CREATE INDEX idx_place_activity_links_reservation_id ON place_activity_links(reservation_id)',
        'CREATE INDEX idx_place_activity_links_tour_place_id ON place_activity_links(tour_place_id)',
        'CREATE INDEX idx_place_activity_links_collection_tour_id ON place_activity_links(collection_tour_id)',
        'CREATE INDEX idx_place_activity_links_linked_by ON place_activity_links(linked_by)',
      ],
      postgres: [
        'create table "place_activity_links" ("id" bigserial primary key, "place_id" bigint null, "reservation_id" bigint null, "tour_place_id" bigint null, "collection_place_id" bigint null, "collection_tour_id" bigint null, "created_at" text null default to_char((CURRENT_TIMESTAMP AT TIME ZONE \'UTC\'), \'YYYY-MM-DD HH24:MI:SS\'), "linked_by" bigint null)',
        'create index "idx_place_activity_links_reservation_id" on "place_activity_links" ("reservation_id")',
        'create index "idx_place_activity_links_tour_place_id" on "place_activity_links" ("tour_place_id")',
        'create index "idx_place_activity_links_collection_tour_id" on "place_activity_links" ("collection_tour_id")',
        'create index "idx_place_activity_links_linked_by" on "place_activity_links" ("linked_by")',
        'alter table "place_activity_links" add constraint "place_activity_links_collection_place_id_collection_tour_id_unique" unique ("collection_place_id", "collection_tour_id")',
        'alter table "place_activity_links" add constraint "place_activity_links_place_id_tour_place_id_unique" unique ("place_id", "tour_place_id")',
        'alter table "place_activity_links" add constraint "place_activity_links_place_id_reservation_id_unique" unique ("place_id", "reservation_id")',
        'alter table "place_activity_links" add constraint "place_activity_links_collection_tour_id_check" check ((place_id IS NOT NULL AND collection_place_id IS NULL AND collection_tour_id IS NULL AND (reservation_id IS NULL) <> (tour_place_id IS NULL)) OR (place_id IS NULL AND reservation_id IS NULL AND tour_place_id IS NULL AND collection_place_id IS NOT NULL AND collection_tour_id IS NOT NULL))',
        'alter table "place_activity_links" add constraint "place_activity_links_place_id_foreign" foreign key ("place_id") references "places" ("id") on delete cascade',
        'alter table "place_activity_links" add constraint "place_activity_links_reservation_id_foreign" foreign key ("reservation_id") references "reservations" ("id") on delete cascade',
        'alter table "place_activity_links" add constraint "place_activity_links_tour_place_id_foreign" foreign key ("tour_place_id") references "tours" ("place_id") on delete cascade',
        'alter table "place_activity_links" add constraint "place_activity_links_collection_place_id_foreign" foreign key ("collection_place_id") references "collection_places" ("id") on delete cascade',
        'alter table "place_activity_links" add constraint "place_activity_links_collection_tour_id_foreign" foreign key ("collection_tour_id") references "collection_tours" ("id") on delete cascade',
        'alter table "place_activity_links" add constraint "place_activity_links_linked_by_foreign" foreign key ("linked_by") references "users" ("id") on delete set null',
      ],
    });
  }
}
