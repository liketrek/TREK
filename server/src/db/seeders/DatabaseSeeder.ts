import { AddonSeeder } from './AddonSeeder';
import { AdminSeeder } from './AdminSeeder';
import { CategorySeeder } from './CategorySeeder';
import { DocumentProviderSeeder } from './DocumentProviderSeeder';
import { MapDefaultsSeeder } from './MapDefaultsSeeder';
import { PhotoProviderSeeder } from './PhotoProviderSeeder';
import { SchemaVersionSeeder } from './SchemaVersionSeeder';
import type { EntityManager } from '@mikro-orm/core';
import { Seeder } from '@mikro-orm/seeder';

/**
 * The default seeder, replacing `db/seeds.ts::runSeeds()`.
 *
 * Map defaults are set before the first admin is created. The provider seeders
 * run after `AddonSeeder` so their addon already exists.
 */
export class DatabaseSeeder extends Seeder {
  async run(em: EntityManager): Promise<void> {
    await this.call(em, [
      MapDefaultsSeeder,
      AdminSeeder,
      CategorySeeder,
      AddonSeeder,
      PhotoProviderSeeder,
      DocumentProviderSeeder,
      SchemaVersionSeeder,
    ]);
  }
}
