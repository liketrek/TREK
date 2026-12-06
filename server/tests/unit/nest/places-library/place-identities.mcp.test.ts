/**
 * PlaceIdentitiesMcp (D5/PLC-13): the own-place, duplicate and merge tools
 * over the same services as REST, with the addon gate and the scopes they
 * need, and the nightly sweep. Taken from the container over a snapshot db.
 */
import { UserPlaces } from '../../../../src/db/entities/UserPlaces.entity';
import type { McpContext } from '../../../../src/nest-mcp';
import { getEntry, type ClassRef } from '../../../../src/nest-mcp/metadata';
import { AddonsService } from '../../../../src/nest/addons/addons.service';
import { PlaceIdentitiesPruneJob } from '../../../../src/nest/places-library/place-identities-prune.job';
import { PlaceIdentitiesMcp } from '../../../../src/nest/places-library/place-identities.mcp';
import { PlaceIdentitiesService } from '../../../../src/nest/places-library/place-identities.service';
import { PlacesLibraryModule } from '../../../../src/nest/places-library/places-library.module';
import { CronRegistrarService } from '../../../../src/nest/scheduling/cron-registrar.service';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { countRows } from '../../../helpers/factories/rows';
import { makeUserPlace } from '../../../helpers/factories/user-places';
import { seedLibrary, type LibraryFixture } from '../../../helpers/places-library-fixture';
import { resetTestDb } from '../../../helpers/test-db';
import { createTestModule, type TestModule } from '../../../helpers/test-module';
import { createTestOrm, type TestOrm } from '../../../helpers/test-orm';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../src/nest/audit/audit-log.logger', () => ({
  LOG_LEVEL: 'error',
  logInfo: vi.fn(),
  logDebug: vi.fn(),
  logError: vi.fn(),
  logWarn: vi.fn(),
}));

const db = createSnapshotTestDb();
let t: TestModule;
let orm: TestOrm;
let mcp: PlaceIdentitiesMcp;
let f: LibraryFixture;

beforeAll(async () => {
  t = await createTestModule({ db, imports: [PlacesLibraryModule] });
  mcp = t.get(PlaceIdentitiesMcp);
  orm = await createTestOrm(db);
});
beforeEach(async () => {
  resetTestDb(db);
  orm.clear();
  vi.restoreAllMocks();
  f = await seedLibrary(orm);
});
afterAll(async () => {
  await orm.close();
  await t.close();
  db.close();
});

const ctx = (userId: number) => ({ userId }) as McpContext;

function read(result: { content: Array<{ type: string; text: string }>; isError?: boolean }) {
  return JSON.parse(result.content[0]?.text ?? '');
}

const options = (name: string) => {
  const entry = getEntry(PlaceIdentitiesMcp as unknown as ClassRef, name);
  if (entry?.kind !== 'tool') throw new Error(`${name} is no tool`);
  return entry.options;
};

describe('PlaceIdentitiesMcp', () => {
  it('PID-MCP-001: links, unlinks, merges and undoes as REST does', async () => {
    const linked = read(
      await mcp.linkLibraryPlaces(
        {
          uses: [
            { kind: 'trip', id: f.places.forum.id },
            { kind: 'list', id: f.saved.pantheon.id },
          ],
        },
        ctx(f.me.id),
      ),
    );
    expect(linked.entry.key).toBe(`own:${linked.entry.identity_id}`);
    const out = read(await mcp.unlinkLibraryPlace({ kind: 'list', id: f.saved.pantheon.id }, ctx(f.me.id)));
    expect(out.entry.key).toBe(`list:${f.saved.pantheon.id}`);

    const page = read(await mcp.listLibraryDuplicates({}, ctx(f.me.id)));
    expect(page.duplicates).toHaveLength(2);
    const [pair] = page.duplicates;
    const merged = read(await mcp.mergeLibraryPlaces({ leading: pair.a.key, other: pair.b.key }, ctx(f.me.id)));
    expect(merged.merge_id).toBeGreaterThan(0);
    expect(read(await mcp.undoLibraryMerge({ merge_id: merged.merge_id }, ctx(f.me.id)))).toEqual({ success: true });
    expect(read(await mcp.dismissLibraryDuplicate({ a: pair.a.key, b: pair.b.key }, ctx(f.me.id)))).toEqual({
      success: true,
    });
    await expect(
      mcp.linkLibraryPlaces({ uses: [{ kind: 'trip', id: f.places.hidden.id }] }, ctx(f.me.id)),
    ).rejects.toThrow('Place not found');
  });

  it('PID-MCP-002: the tools are there only with Collections on, and for tokens that may', async () => {
    const enabled = vi.spyOn(t.get(AddonsService), 'isAddonEnabled').mockResolvedValue(false);
    expect(await options('mergeLibraryPlaces').when?.(ctx(1), mcp)).toBe(false);
    enabled.mockResolvedValue(true);
    expect(await options('mergeLibraryPlaces').when?.(ctx(1), mcp)).toBe(true);
    const allowed = (name: string, scopes: string[]) => {
      const access = options(name).access;
      return typeof access === 'function' ? access({ userId: 1, scopes } as McpContext) : access;
    };
    for (const name of [
      'linkLibraryPlaces',
      'unlinkLibraryPlace',
      'dismissLibraryDuplicate',
      'mergeLibraryPlaces',
      'undoLibraryMerge',
    ]) {
      expect(allowed(name, ['collections:write', 'trips:read', 'places:read'])).toBe(true);
      expect(allowed(name, ['collections:read', 'trips:read'])).toBe(false);
      expect(options(name).annotations?.readOnlyHint).not.toBe(true);
    }
    expect(allowed('listLibraryDuplicates', ['collections:read', 'trips:read', 'places:read'])).toBe(true);
    expect(allowed('listLibraryDuplicates', ['collections:read'])).toBe(false);
    expect(options('listLibraryDuplicates').annotations).toMatchObject({ readOnlyHint: true });
  });

  it('PID-MCP-003: the nightly sweep removes own places nothing holds, and keeps going on a failure', async () => {
    await makeUserPlace(orm, f.me.id);
    const job = t.get(PlaceIdentitiesPruneJob);
    await job.tick();
    expect(await countRows(orm, UserPlaces, {})).toBe(0);
    vi.spyOn(t.get(PlaceIdentitiesService), 'pruneAll').mockRejectedValue(new Error('boom'));
    await expect(job.tick()).resolves.toBeUndefined();

    const registrar = t.get(CronRegistrarService);
    vi.spyOn(registrar, 'isEnabled').mockReturnValue(true);
    const register = vi.spyOn(registrar, 'register').mockImplementation(() => undefined);
    job.onApplicationBootstrap();
    expect(register).toHaveBeenCalledWith('place-identities-prune', '20 4 * * *', expect.any(Function));
  });
});
