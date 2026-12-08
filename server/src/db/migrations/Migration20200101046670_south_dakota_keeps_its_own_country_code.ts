import { Migration } from '@mikro-orm/migrations';

const OLD_CODE = 'SU-SD';
const NEW_CODE = 'US-SD';

/**
 * geoBoundaries shipped South Dakota as "SU-SD", so the region carried a code that
 * does not start with its country's. The bucket list only takes a region of the
 * item's own country, which made South Dakota the one US state nobody could wish
 * for (#3323). The bundle now carries US-SD, and the rows a user collected under
 * the old code move with it.
 *
 * visited_regions and hidden_regions are unique per user and code, so a row moves
 * only where the user holds no US-SD row yet and the rest is dropped as the
 * duplicate it would be. place_regions is keyed by place and cannot collide. The
 * bucket list never held the old code: every way in refused it for not belonging
 * to the US.
 */
export class Migration20200101046670_south_dakota_keeps_its_own_country_code extends Migration {
  override name = 'Migration20200101046670_south_dakota_keeps_its_own_country_code';

  override up(): void {
    for (const table of ['visited_regions', 'hidden_regions']) {
      this.addSql(`
        UPDATE ${table} SET region_code = '${NEW_CODE}'
        WHERE region_code = '${OLD_CODE}'
          AND NOT EXISTS (
            SELECT 1 FROM ${table} held WHERE held.user_id = ${table}.user_id AND held.region_code = '${NEW_CODE}'
          )
      `);
      this.addSql(`DELETE FROM ${table} WHERE region_code = '${OLD_CODE}'`);
    }
    this.addSql(`UPDATE place_regions SET region_code = '${NEW_CODE}' WHERE region_code = '${OLD_CODE}'`);
  }
}
