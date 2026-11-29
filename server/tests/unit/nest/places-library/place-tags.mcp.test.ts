/**
 * PlaceTagsMcp (PLC-21): the personal tag tools over the same service as
 * REST, with the addon gate and the scopes they need, and the tag filter of
 * list_all_places. Taken from the container over a snapshot db.
 */
import type { McpContext } from '../../../../src/nest-mcp';
import { getEntry, type ClassRef } from '../../../../src/nest-mcp/metadata';
import { AddonsService } from '../../../../src/nest/addons/addons.service';
import { PlaceTagsMcp } from '../../../../src/nest/places-library/place-tags.mcp';
import { PlacesLibraryMcp } from '../../../../src/nest/places-library/places-library.mcp';
import { PlacesLibraryModule } from '../../../../src/nest/places-library/places-library.module';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { makeTag } from '../../../helpers/factories/places';
import { seedLibrary, type LibraryFixture } from '../../../helpers/places-library-fixture';
import { resetTestDb } from '../../../helpers/test-db';
import { createTestModule, type TestModule } from '../../../helpers/test-module';
import { createTestOrm, type TestOrm } from '../../../helpers/test-orm';
import { placesLibraryQuerySchema } from '@trek/shared';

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
let mcp: PlaceTagsMcp;
let f: LibraryFixture;

beforeAll(async () => {
  t = await createTestModule({ db, imports: [PlacesLibraryModule] });
  mcp = t.get(PlaceTagsMcp);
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
  const entry = getEntry(PlaceTagsMcp as unknown as ClassRef, name);
  if (entry?.kind !== 'tool') throw new Error(`${name} is no tool`);
  return entry.options;
};

describe('PlaceTagsMcp', () => {
  it('PTAG-MCP-001: sets, adds and removes tags as REST does, and list_all_places filters by them', async () => {
    const wine = await makeTag(orm, f.me.id, { name: 'Wine' });
    const view = await makeTag(orm, f.me.id, { name: 'View' });
    const cafe = `trip:${f.places.cafe.id}`;
    const set = read(await mcp.setLibraryPlaceTags({ key: cafe, tag_ids: [wine.id] }, ctx(f.me.id)));
    expect(set.entry.tags.map((tag: { name: string }) => tag.name)).toEqual(['Wine']);
    const bulk = read(
      await mcp.tagLibraryPlaces(
        { keys: [cafe, `list:${f.saved.pantheon.id}`], add: [view.id], remove: [wine.id] },
        ctx(f.me.id),
      ),
    );
    expect(bulk.entries.map((entry: { tags: { name: string }[] }) => entry.tags.map((tag) => tag.name))).toEqual([
      ['View'],
      ['View'],
    ]);
    const library = t.get(PlacesLibraryMcp);
    const page = read(
      await library.listAllPlaces(placesLibraryQuerySchema.parse({ tag_ids: String(view.id) }), ctx(f.me.id)),
    );
    expect(page.total).toBe(2);
    await expect(mcp.tagLibraryPlaces({ keys: [cafe] }, ctx(f.me.id))).rejects.toThrow('Name tags to add or to remove');
  });

  it('PTAG-MCP-002: the tools are there only with Collections on, and for tokens that may write lists', async () => {
    const enabled = vi.spyOn(t.get(AddonsService), 'isAddonEnabled').mockResolvedValue(false);
    expect(await options('setLibraryPlaceTags').when?.(ctx(1), mcp)).toBe(false);
    enabled.mockResolvedValue(true);
    expect(await options('tagLibraryPlaces').when?.(ctx(1), mcp)).toBe(true);
    const allowed = (name: string, scopes: string[]) => {
      const access = options(name).access;
      return typeof access === 'function' ? access({ userId: 1, scopes } as McpContext) : access;
    };
    for (const name of ['setLibraryPlaceTags', 'tagLibraryPlaces']) {
      expect(allowed(name, ['collections:write', 'trips:read'])).toBe(true);
      expect(allowed(name, ['collections:read', 'trips:read'])).toBe(false);
      expect(allowed(name, ['collections:write'])).toBe(false);
      expect(options(name).annotations?.readOnlyHint).not.toBe(true);
    }
  });
});
