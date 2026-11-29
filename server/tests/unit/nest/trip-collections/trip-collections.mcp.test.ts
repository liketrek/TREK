/**
 * TripCollectionsMcp (PLC-15/PLC-16): the same service, permission and list
 * checks as REST, the addon gate and the scopes. From the container over a
 * snapshot db; broadcasts go to the FakeRealtimeService.
 */
import type { McpContext } from '../../../../src/nest-mcp';
import { getEntry, type ClassRef } from '../../../../src/nest-mcp/metadata';
import { AddonsService } from '../../../../src/nest/addons/addons.service';
import { TripCollectionsMcp } from '../../../../src/nest/trip-collections/trip-collections.mcp';
import { TripCollectionsModule } from '../../../../src/nest/trip-collections/trip-collections.module';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { seedLibrary, type LibraryFixture } from '../../../helpers/places-library-fixture';
import { resetTestDb } from '../../../helpers/test-db';
import { createTestModule, type TestModule } from '../../../helpers/test-module';
import { createTestOrm, type TestOrm } from '../../../helpers/test-orm';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;
let orm: TestOrm;
let mcp: TripCollectionsMcp;
let f: LibraryFixture;

beforeAll(async () => {
  t = await createTestModule({ db, imports: [TripCollectionsModule] });
  mcp = t.get(TripCollectionsMcp);
  orm = await createTestOrm(db);
});
beforeEach(async () => {
  resetTestDb(db);
  orm.clear();
  vi.restoreAllMocks();
  t.realtime.reset();
  f = await seedLibrary(orm);
});
afterAll(async () => {
  await orm.close();
  await t.close();
  db.close();
});

const ctx = (userId: number) => ({ userId }) as McpContext;
const read = (result: { content: Array<{ type: string; text: string }> }) => JSON.parse(result.content[0]?.text ?? '');
const options = (name: string) => {
  const entry = getEntry(TripCollectionsMcp as unknown as ClassRef, name);
  if (entry?.kind !== 'tool') throw new Error(`${name} is no tool`);
  return entry.options;
};

describe('TripCollectionsMcp', () => {
  it('TCL-MCP-001: links, reads, maps and unlinks a list, with the event marked as MCP', async () => {
    const input = { tripId: f.alps.id, collection_id: f.lists.food.id };
    expect(read(await mcp.linkCollectionToTrip(input, ctx(f.me.id))).links).toHaveLength(1);
    expect(t.realtime.broadcastMock).toHaveBeenCalledWith(f.alps.id, 'tripCollections:changed', { _source: 'mcp' });
    expect(read(await mcp.listTripCollections({ tripId: f.alps.id }, ctx(f.me.id))).can_link).toBe(true);
    expect(read(await mcp.getTripCollectionPlaces({ tripId: f.alps.id }, ctx(f.me.id))).places.length).toBeGreaterThan(
      0,
    );
    expect(read(await mcp.unlinkCollectionFromTrip(input, ctx(f.me.id))).links).toEqual([]);
  });

  it('TCL-MCP-002: refuses a trip out of reach and a list the caller cannot see', async () => {
    await expect(mcp.listTripCollections({ tripId: f.elsewhere.id }, ctx(f.me.id))).rejects.toThrow();
    await expect(
      mcp.linkCollectionToTrip({ tripId: f.alps.id, collection_id: f.lists.secrets.id }, ctx(f.me.id)),
    ).rejects.toThrow('Collection not found');
  });

  it('TCL-MCP-003: there only with Collections on, and for tokens that may', async () => {
    const enabled = vi.spyOn(t.get(AddonsService), 'isAddonEnabled').mockResolvedValue(false);
    expect(await options('linkCollectionToTrip').when?.(ctx(1), mcp)).toBe(false);
    enabled.mockResolvedValue(true);
    expect(await options('linkCollectionToTrip').when?.(ctx(1), mcp)).toBe(true);
    const allowed = (name: string, scopes: string[]) => {
      const access = options(name).access;
      return typeof access === 'function' ? access({ userId: 1, scopes } as McpContext) : access;
    };
    for (const name of ['linkCollectionToTrip', 'unlinkCollectionFromTrip']) {
      expect(allowed(name, ['places:write', 'collections:read'])).toBe(true);
      expect(allowed(name, ['places:read', 'collections:read'])).toBe(false);
    }
    for (const name of ['listTripCollections', 'getTripCollectionPlaces']) {
      expect(allowed(name, ['trips:read', 'collections:read'])).toBe(true);
      expect(allowed(name, ['trips:read'])).toBe(false);
      expect(options(name).annotations).toMatchObject({ readOnlyHint: true });
    }
  });
});
