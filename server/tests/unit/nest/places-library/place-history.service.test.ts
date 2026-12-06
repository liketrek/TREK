/**
 * PlaceHistoryService, PlaceHistoryController and PlaceHistoryMcp (PLC-14)
 * over a scripted library and change log: the entry is resolved with the
 * reader's reach, only the changes of the origins in it are asked for, each
 * change carries its origin and editor, the page goes on by its cursor, and
 * REST and MCP hand the same reader and input to the same method. The real
 * reach and SQL run in tests/e2e/place-history.e2e.test.ts.
 */
import type { PlaceChangeRow } from '../../../../src/db/repositories/PlaceChangeLog.repository';
import type { McpContext } from '../../../../src/nest-mcp';
import { getEntry, type ClassRef } from '../../../../src/nest-mcp/metadata';
import { AddonsService } from '../../../../src/nest/addons/addons.service';
import { DomainError } from '../../../../src/nest/common/domain-error';
import { RESPONSE_CONTRACT_KEY } from '../../../../src/nest/common/response-contract';
import { McpToolGuardsService } from '../../../../src/nest/mcp-shared/mcp-tool-guards.service';
import { PlaceChangesService } from '../../../../src/nest/place-changes/place-changes.service';
import { PlaceHistoryController } from '../../../../src/nest/places-library/place-history.controller';
import { PlaceHistoryMcp } from '../../../../src/nest/places-library/place-history.mcp';
import { PlaceHistoryService } from '../../../../src/nest/places-library/place-history.service';
import { PlacesLibraryService } from '../../../../src/nest/places-library/places-library.service';
import type { User } from '../../../../src/types';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { createTestModule, type TestModule } from '../../../helpers/test-module';
import { placeHistoryPageResponseSchema } from '@trek/shared';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const reach = { userId: 7, tripIds: [1], collectionIds: [4] };
const rows = {
  trips: [{ id: 10, trip_id: 1, trip_title: 'Alps' }],
  saved: [{ id: 20, collection_id: 4, collection_name: 'Food' }],
};

const library = {
  reach: vi.fn(),
  anchorOfUse: vi.fn(),
  rows: vi.fn(),
};
const changes = { page: vi.fn() };
const guards = { isAdminUser: vi.fn() };

const row = (over: Partial<PlaceChangeRow>): PlaceChangeRow => ({
  id: 1,
  place_id: null,
  collection_place_id: null,
  field: 'name',
  old_value: 'A',
  new_value: 'B',
  user_id: 7,
  username: 'ann',
  avatar: null,
  automatic: 0,
  created_at: '2026-11-29 10:00:00',
  ...over,
});

const db = createSnapshotTestDb();
let t: TestModule;
let service: PlaceHistoryService;

beforeAll(async () => {
  t = await createTestModule({
    db,
    imports: [],
    providers: [
      PlaceHistoryService,
      PlaceHistoryMcp,
      { provide: PlacesLibraryService, useValue: library },
      { provide: PlaceChangesService, useValue: changes },
      { provide: McpToolGuardsService, useValue: guards },
      { provide: AddonsService, useValue: {} },
    ],
  });
  service = t.get(PlaceHistoryService);
});
beforeEach(() => {
  vi.resetAllMocks();
  library.reach.mockResolvedValue(reach);
  library.anchorOfUse.mockResolvedValue(41);
  library.rows.mockResolvedValue([rows]);
  changes.page.mockResolvedValue([]);
  guards.isAdminUser.mockResolvedValue(false);
});
afterAll(async () => {
  await t.close();
  db.close();
});

const me = { id: 7, role: 'user' };

async function status(promise: Promise<unknown>): Promise<number> {
  try {
    await promise;
  } catch (err) {
    expect(err).toBeInstanceOf(DomainError);
    return (err as DomainError).getStatus();
  }
  return 200;
}

describe('PlaceHistoryService', () => {
  it('PHIST-001: reads the changes of the origins the reader reaches, each with its origin and editor', async () => {
    changes.page.mockResolvedValue([
      row({ id: 3, collection_place_id: 20, field: 'status', old_value: 'idea', new_value: 'want' }),
      row({ id: 2, place_id: 10, field: 'address', user_id: null, username: null, automatic: 1 }),
      row({ id: 1, place_id: 10, avatar: 'a.png' }),
    ]);
    const page = await service.history(me, 'trip', 10, {});
    expect(library.anchorOfUse).toHaveBeenCalledWith(reach, 'trip', 10);
    expect(library.rows).toHaveBeenCalledWith(reach, [41]);
    expect(changes.page).toHaveBeenCalledWith([10], [20], null, 51);
    expect(placeHistoryPageResponseSchema.parse(page)).toEqual(page);
    expect(page.next_cursor).toBeNull();
    expect(page.entries).toEqual([
      expect.objectContaining({
        id: 3,
        field: 'status',
        origin: { kind: 'list', collection_id: 4, collection_name: 'Food', collection_place_id: 20 },
        editor: { id: 7, username: 'ann', avatar_url: null },
        automatic: false,
      }),
      expect.objectContaining({ id: 2, editor: null, automatic: true }),
      expect.objectContaining({
        id: 1,
        origin: { kind: 'trip', trip_id: 1, trip_title: 'Alps', place_id: 10 },
        editor: { id: 7, username: 'ann', avatar_url: '/uploads/avatars/a.png' },
      }),
    ]);
  });

  it('PHIST-002: pages by the id of the last change, and leaves out a field it does not follow', async () => {
    changes.page.mockResolvedValue([
      row({ id: 9, place_id: 10 }),
      row({ id: 8, place_id: 10, field: 'price' }),
      row({ id: 7, place_id: 10 }),
    ]);
    const page = await service.history(me, 'list', 20, { cursor: '12', limit: 2 });
    expect(changes.page).toHaveBeenCalledWith([10], [20], 12, 3);
    expect(page.entries.map((entry) => entry.id)).toEqual([9]);
    expect(page.next_cursor).toBe('8');
  });

  it('PHIST-003: an entry the reader does not reach is not found', async () => {
    library.anchorOfUse.mockResolvedValueOnce(null);
    expect(await status(service.history(me, 'trip', 10, {}))).toBe(404);
    library.rows.mockResolvedValueOnce([]);
    expect(await status(service.history(me, 'trip', 10, {}))).toBe(404);
    expect(changes.page).not.toHaveBeenCalled();
  });
});

describe('PlaceHistoryController and PlaceHistoryMcp', () => {
  it('PHIST-004: both routes hand the reader, the origin and the page to the service', async () => {
    const answer = { entries: [], next_cursor: null };
    const history = vi.fn().mockResolvedValue(answer);
    const controller = new PlaceHistoryController({ history } as unknown as PlaceHistoryService);
    const user = { id: 7, role: 'user' } as User;
    expect(await controller.tripPlace(user, 10, { limit: 5 })).toBe(answer);
    expect(await controller.savedPlace(user, 20, {})).toBe(answer);
    expect(history).toHaveBeenNthCalledWith(1, me, 'trip', 10, { limit: 5 });
    expect(history).toHaveBeenNthCalledWith(2, me, 'list', 20, {});
    const contract = (handler: unknown) => Reflect.getMetadata(RESPONSE_CONTRACT_KEY, handler as object) as unknown;
    expect(contract(PlaceHistoryController.prototype.tripPlace)).toBe(placeHistoryPageResponseSchema);
    expect(contract(PlaceHistoryController.prototype.savedPlace)).toBe(placeHistoryPageResponseSchema);
  });

  it('PHIST-005: the tool reads the same history as an admin or a user, read only and behind the addon', async () => {
    const mcp = t.get(PlaceHistoryMcp);
    const ctx = { userId: 7, scopes: null } as unknown as McpContext;
    guards.isAdminUser.mockResolvedValueOnce(true);
    const result = await mcp.getLibraryPlaceHistory({ kind: 'list', id: 20, cursor: '5', limit: 3 }, ctx);
    expect(changes.page).toHaveBeenCalledWith([10], [20], 5, 4);
    expect(JSON.stringify(result)).toContain('next_cursor');
    expect(library.reach).toHaveBeenCalledWith(7, { trips: true, lists: true });

    const entry = getEntry(PlaceHistoryMcp as unknown as ClassRef, 'getLibraryPlaceHistory');
    if (entry?.kind !== 'tool') throw new Error('getLibraryPlaceHistory is no tool');
    expect(entry.options.name).toBe('get_library_place_history');
    expect(entry.options.annotations?.readOnlyHint).toBe(true);
    expect(typeof entry.options.when).toBe('function');
    const access = entry.options.access as (c: McpContext) => boolean;
    expect(access({ scopes: ['collections:read', 'trips:read'] } as unknown as McpContext)).toBe(true);
    expect(access({ scopes: ['collections:read'] } as unknown as McpContext)).toBe(false);
  });
});
