/**
 * `Migration20200101046590_a_place_carries_the_tags_of_its_lists_and_trips`:
 * the private tags on the entries of All places go, and nothing else does. A
 * list's labels, a trip's tags, the personal tags themselves and every
 * assignment of them stay exactly as they were. On Postgres the same drop runs
 * in the Postgres lane, where PARITY-PG holds the migrated schema to the
 * entities, which no longer name the table.
 */
import { createMigrationOrm, migrateTo, pendingNames, rawExec, rawQuery } from '../../helpers/migration-step';
import type { MikroORM } from '@mikro-orm/sqlite';

import { describe, expect, it } from 'vitest';

const TARGET = 'Migration20200101046590_a_place_carries_the_tags_of_its_lists_and_trips';

async function ormBeforeTarget(): Promise<MikroORM> {
  const orm = await createMigrationOrm();
  const names = await pendingNames(orm);
  const index = names.indexOf(TARGET);
  expect(index).toBeGreaterThan(0);
  await migrateTo(orm, names[index - 1]);
  return orm;
}

/** The tables and indexes SQLite still has whose name mentions the dropped table. */
async function leftovers(orm: MikroORM): Promise<unknown[]> {
  return rawQuery(orm, "SELECT type, name FROM sqlite_master WHERE name LIKE '%personal_place_tags%' ORDER BY name");
}

describe('a place carries the tags of its lists and trips', () => {
  it('PPTDROP-001: drops the private tags with their indexes and keeps every list label and trip tag', async () => {
    const orm = await ormBeforeTarget();
    try {
      await rawExec(orm, "INSERT INTO users (id, username, email, password_hash) VALUES (1, 'owner', 'o@test', 'x')");
      await rawExec(orm, "INSERT INTO trips (id, user_id, title) VALUES (10, 1, 'Lisbon')");
      await rawExec(orm, "INSERT INTO places (id, trip_id, name) VALUES (20, 10, 'Belem Tower')");
      await rawExec(orm, "INSERT INTO collections (id, owner_id, name) VALUES (40, 1, 'Food')");
      await rawExec(
        orm,
        "INSERT INTO collection_places (id, collection_id, owner_id, name) VALUES (50, 40, 1, 'Cafe')",
      );
      await rawExec(
        orm,
        "INSERT INTO collection_labels (id, collection_id, name, color) VALUES (60, 40, 'Coffee', '#111111')",
      );
      await rawExec(orm, 'INSERT INTO collection_place_labels (collection_place_id, label_id) VALUES (50, 60)');
      await rawExec(
        orm,
        "INSERT INTO tags (id, user_id, trip_id, name, color) VALUES (30, 1, 10, 'Monument', '#222222')",
      );
      await rawExec(orm, "INSERT INTO tags (id, user_id, name, color) VALUES (31, 1, 'Mine', '#333333')");
      await rawExec(orm, 'INSERT INTO place_tags (place_id, tag_id) VALUES (20, 30)');
      await rawExec(orm, 'INSERT INTO collection_place_tags (collection_place_id, tag_id) VALUES (50, 31)');
      await rawExec(orm, 'INSERT INTO personal_place_tags (id, tag_id, place_id) VALUES (70, 31, 20)');
      await rawExec(orm, 'INSERT INTO personal_place_tags (id, tag_id, collection_place_id) VALUES (71, 31, 50)');
      expect(await leftovers(orm)).not.toEqual([]);

      await migrateTo(orm, TARGET);

      expect(await leftovers(orm)).toEqual([]);
      expect(await rawQuery(orm, 'SELECT id, user_id, trip_id, name, color FROM tags ORDER BY id')).toEqual([
        { id: 30, user_id: 1, trip_id: 10, name: 'Monument', color: '#222222' },
        { id: 31, user_id: 1, trip_id: null, name: 'Mine', color: '#333333' },
      ]);
      expect(await rawQuery(orm, 'SELECT place_id, tag_id FROM place_tags')).toEqual([{ place_id: 20, tag_id: 30 }]);
      expect(await rawQuery(orm, 'SELECT collection_place_id, tag_id FROM collection_place_tags')).toEqual([
        { collection_place_id: 50, tag_id: 31 },
      ]);
      expect(await rawQuery(orm, 'SELECT id, collection_id, name, color FROM collection_labels')).toEqual([
        { id: 60, collection_id: 40, name: 'Coffee', color: '#111111' },
      ]);
      expect(await rawQuery(orm, 'SELECT collection_place_id, label_id FROM collection_place_labels')).toEqual([
        { collection_place_id: 50, label_id: 60 },
      ]);
      // Deleting a tag, a place or a saved place no longer reaches for the dropped table.
      await rawExec(orm, 'DELETE FROM tags WHERE id = 31');
      await rawExec(orm, 'DELETE FROM places WHERE id = 20');
      await rawExec(orm, 'DELETE FROM collection_places WHERE id = 50');
    } finally {
      await orm.close(true);
    }
  }, 30000);
});
