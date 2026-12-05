import { engineDdl } from '../migration-utils';
import { Migration } from '@mikro-orm/migrations';

/**
 * PLC-21 takes back the tags a person kept on the entries of "All places" for
 * themselves alone (`Migration20200101046580_a_person_tags_the_places_they_keep`).
 * A place carries the tags of the lists and the trips it is in instead, which
 * every member of the list or the trip sees: a list's labels and a trip's
 * tags, both stored where they always were and left as they are.
 *
 * `personal_place_tags` goes, with its indexes and keys. It never shipped in a
 * release, and nothing else points at it. The personal tags themselves are
 * rows of `tags` (`trip_id` null) and stay, as do the list labels, the trip
 * tags and every assignment of them.
 */
export class Migration20200101046590_a_place_carries_the_tags_of_its_lists_and_trips extends Migration {
  override name = 'Migration20200101046590_a_place_carries_the_tags_of_its_lists_and_trips';

  override up(): void {
    engineDdl(this, {
      sqlite: ['DROP TABLE personal_place_tags'],
      postgres: ['drop table "personal_place_tags"'],
    });
  }
}
