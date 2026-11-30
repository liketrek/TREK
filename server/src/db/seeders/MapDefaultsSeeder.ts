import { resolveEngine } from '../engine';
import { writeTransaction } from '../engine/write-transaction';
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
    await writeTransaction(em, resolveEngine(), async (tx) => {
      const db = (tx as SqlEntityManager).getKysely<Pick<DB, 'app_settings' | 'schema_version' | 'users'>>();
      // SchemaVersionSeeder writes this marker after the first bootstrap even on
      // SSO-only installations that are still waiting for their first account.
      const initialized = await db.selectFrom('schema_version').select('id').limit(1).executeTakeFirst();
      if (initialized) return;
      const user = await db.selectFrom('users').select('id').limit(1).executeTakeFirst();
      if (user) return;

      const provider = await db
        .insertInto('app_settings')
        .values({ key: PROVIDER, value: JSON.stringify('maplibre-gl') })
        .onConflict((conflict) => conflict.column('key').doNothing())
        .returning('key')
        .executeTakeFirst();
      if (!provider) return;
      await db
        .insertInto('app_settings')
        .values({ key: STYLE, value: JSON.stringify(OPENFREEMAP_DEFAULT_STYLE) })
        .onConflict((conflict) => conflict.column('key').doNothing())
        .execute();
    });
  }
}
