import type { DB } from '../kysely/db';
import type { EntityManager } from '@mikro-orm/core';
import { Seeder } from '@mikro-orm/seeder';
import type { SqlEntityManager } from '@mikro-orm/sql';
import { OPENFREEMAP_DEFAULT_STYLE } from '@trek/shared';

const PROVIDER = 'default_user_setting_map_provider';
const STYLE = 'default_user_setting_maplibre_style';

/** Give a new installation a starting basemap before its first user is created. */
export class MapDefaultsSeeder extends Seeder {
  async run(em: EntityManager): Promise<void> {
    const db = (em as SqlEntityManager).getKysely<Pick<DB, 'app_settings' | 'schema_version' | 'users'>>();
    const defaults = db
      .selectNoFrom((eb) => [eb.val<string>(PROVIDER).as('key'), eb.val(JSON.stringify('maplibre-gl')).as('value')])
      .unionAll(
        db.selectNoFrom((eb) => [
          eb.val<string>(STYLE).as('key'),
          eb.val(JSON.stringify(OPENFREEMAP_DEFAULT_STYLE)).as('value'),
        ]),
      )
      .as('map_defaults');

    // SchemaVersionSeeder marks completed first boots, including SSO-only installs
    // still waiting for a user. Check and insert together on the bound database.
    await db
      .insertInto('app_settings')
      .columns(['key', 'value'])
      .expression(
        db
          .selectFrom(defaults)
          .select(['key', 'value'])
          .where(({ not, exists, selectFrom }) => not(exists(selectFrom('schema_version').select('id'))))
          .where(({ not, exists, selectFrom }) => not(exists(selectFrom('users').select('id'))))
          .where(({ not, exists, selectFrom }) =>
            not(exists(selectFrom('app_settings').select('key').where('key', '=', PROVIDER))),
          ),
      )
      .onConflict((conflict) => conflict.column('key').doNothing())
      .execute();
  }
}
