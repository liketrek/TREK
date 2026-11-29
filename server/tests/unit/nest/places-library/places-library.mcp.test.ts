/**
 * PlacesLibraryMcp (PLC-07/PLC-08): list_all_places and get_library_place over
 * the same service and checks as REST, with the addon gate and the scopes the
 * tools need. The suite takes its subject from the container over a snapshot
 * test db.
 */
import type { McpContext } from '../../../../src/nest-mcp';
import { getEntry, type ClassRef } from '../../../../src/nest-mcp/metadata';
import { AddonsService } from '../../../../src/nest/addons/addons.service';
import { McpToolGuardsService } from '../../../../src/nest/mcp-shared/mcp-tool-guards.service';
import { PermissionsService } from '../../../../src/nest/permissions/permissions.service';
import { PlacesLibraryMcp } from '../../../../src/nest/places-library/places-library.mcp';
import { PlacesLibraryModule } from '../../../../src/nest/places-library/places-library.module';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { expectedKeysByName, seedLibrary, type LibraryFixture } from '../../../helpers/places-library-fixture';
import { resetTestDb } from '../../../helpers/test-db';
import { createTestModule, type TestModule } from '../../../helpers/test-module';
import { createTestOrm, type TestOrm } from '../../../helpers/test-orm';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;
let orm: TestOrm;
let mcp: PlacesLibraryMcp;
let f: LibraryFixture;

beforeAll(async () => {
  t = await createTestModule({ db, imports: [PlacesLibraryModule] });
  mcp = t.get(PlacesLibraryMcp);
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
  const text = result.content[0]?.text ?? '';
  return result.isError ? { error: text } : JSON.parse(text);
}

const options = (name: string) => {
  const entry = getEntry(PlacesLibraryMcp as unknown as ClassRef, name);
  if (entry?.kind !== 'tool') throw new Error(`${name} is no tool`);
  return entry.options;
};

describe('PlacesLibraryMcp', () => {
  it('PLIB-MCP-001: list_all_places pages through the user’s places as REST lists them', async () => {
    const page = read(await mcp.listAllPlaces({}, ctx(f.me.id)));
    expect(page.entries.map((entry: { key: string }) => entry.key)).toEqual(expectedKeysByName(f));
    expect(page.counts).toEqual({ all: 10, trip: 5, list: 7 });
    expect(read(await mcp.listAllPlaces({ kind: 'trip', trip_id: f.rome.id }, ctx(f.me.id))).entries).toHaveLength(1);
  });

  it('PLIB-MCP-002: get_library_place reads one entry with what each origin keeps', async () => {
    const answer = read(await mcp.getLibraryPlace({ kind: 'list', id: f.saved.savedCafe.id }, ctx(f.me.id)));
    expect(answer.entry.key).toBe(`trip:${f.places.cafe.id}`);
    expect(answer.details.map((detail: { kind: string; notes: string }) => [detail.kind, detail.notes])).toEqual([
      ['trip', 'Book a table'],
      ['list', 'Try the cake'],
    ]);
  });

  it('PLIB-MCP-003: refuses what REST refuses, as the service words it', async () => {
    await expect(mcp.getLibraryPlace({ kind: 'trip', id: f.places.hidden.id }, ctx(f.me.id))).rejects.toThrow(
      'Place not found',
    );
    await expect(mcp.listAllPlaces({ kind: 'list', trip_id: f.alps.id }, ctx(f.me.id))).rejects.toThrow(
      'Filter by a trip or by a list, not both',
    );
  });

  it('PLIB-MCP-004: an admin may edit every trip place; the role is read for the check', async () => {
    const admin = vi.spyOn(t.get(McpToolGuardsService), 'isAdminUser').mockResolvedValue(true);
    const check = vi.spyOn(t.get(PermissionsService), 'checkPermission');
    await mcp.listAllPlaces({ trip_id: f.rome.id }, ctx(f.me.id));
    expect(admin).toHaveBeenCalledWith(f.me.id);
    expect(check).toHaveBeenCalledWith('place_edit', 'admin', null, f.me.id, true);
  });

  it('PLIB-MCP-005: the tools are there only with Collections on, and for tokens that read lists and trips', async () => {
    const enabled = vi.spyOn(t.get(AddonsService), 'isAddonEnabled').mockResolvedValue(true);
    const gate = options('listAllPlaces').when;
    expect(await gate?.(ctx(1), mcp)).toBe(true);
    enabled.mockResolvedValue(false);
    expect(await gate?.(ctx(1), mcp)).toBe(false);

    const allowed = (name: string, scopes: string[] | null) => {
      const access = options(name).access;
      return typeof access === 'function' ? access({ userId: 1, scopes } as McpContext) : access;
    };
    for (const name of ['listAllPlaces', 'getLibraryPlace']) {
      expect(allowed(name, ['collections:read', 'trips:read'])).toBe(true);
      expect(allowed(name, ['collections:read'])).toBe(false);
      expect(allowed(name, ['trips:read'])).toBe(false);
      expect(allowed(name, null)).toBe(true);
      expect(options(name).annotations).toMatchObject({ readOnlyHint: true });
    }
  });
});
