/**
 * `Migration20200101046630_a_journey_gathers_comments_and_followers`: the two
 * switches on `journey_share_tokens`, `journey_entries.announced`, and the
 * comment and follower tables (#1702, #1669). Migrate to the step before it
 * with a journey and its link already there, apply just this one, and check
 * that the link comes through with both switches off and that every entry a
 * reader already sees counts as told, so the first digest after an upgrade
 * never names a journey's whole past. On Postgres the same step runs in the
 * Postgres lane, where PARITY-PG holds the result to the entities.
 */
import { createMigrationOrm, migrateTo, pendingNames, rawExec, rawQuery } from '../../helpers/migration-step';

import { describe, expect, it } from 'vitest';

const TARGET = 'Migration20200101046630_a_journey_gathers_comments_and_followers';

describe('journey comments and followers migration', () => {
  it('JSOCIAL-MIG-001: the switches start off, what readers see counts as told, the tables arrive', async () => {
    const orm = await createMigrationOrm();
    try {
      const names = await pendingNames(orm);
      const previous = names[names.indexOf(TARGET) - 1];
      if (!previous) throw new Error('no step before the target');
      await migrateTo(orm, previous);
      await rawExec(orm, "INSERT INTO users (id, username, email, password_hash) VALUES (1, 'owner', 'o@test', 'x')");
      await rawExec(
        orm,
        "INSERT INTO journeys (id, user_id, title, created_at, updated_at) VALUES (5, 1, 'Iceland', 0, 0)",
      );
      await rawExec(
        orm,
        "INSERT INTO journey_share_tokens (id, journey_id, token, created_by, share_timeline) VALUES (9, 5, 'tok', 1, 1)",
      );
      const entry = (id: number, type: string, draft: number, dismissed: number) =>
        rawExec(
          orm,
          `INSERT INTO journey_entries (id, journey_id, author_id, type, entry_date, created_at, updated_at, is_draft, dismissed) VALUES (${id}, 5, 1, '${type}', '2026-01-01', 0, 0, ${draft}, ${dismissed})`,
        );
      await entry(1, 'entry', 0, 0);
      await entry(2, 'entry', 1, 0);
      await entry(3, 'skeleton', 0, 0);
      await entry(4, 'entry', 0, 1);

      await migrateTo(orm, TARGET);

      expect(
        await rawQuery(orm, 'SELECT allow_comments, allow_subscriptions FROM journey_share_tokens WHERE id = 9'),
      ).toEqual([{ allow_comments: 0, allow_subscriptions: 0 }]);
      expect(await rawQuery(orm, 'SELECT id, announced FROM journey_entries ORDER BY id')).toEqual([
        { id: 1, announced: 1 },
        { id: 2, announced: 0 },
        { id: 3, announced: 0 },
        { id: 4, announced: 0 },
      ]);
      const tables = await rawQuery<{ name: string }>(
        orm,
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('journey_entry_comments', 'journey_share_subscribers') ORDER BY name",
      );
      expect(tables.map((t) => t.name)).toEqual(['journey_entry_comments', 'journey_share_subscribers']);
    } finally {
      await orm.close(true);
    }
  });
});
