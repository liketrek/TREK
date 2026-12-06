/**
 * PlaceActivitiesMcp and SavedPlaceActivitiesMcp (PLC-18): the same services,
 * permissions and checks as REST, the addon gate of the list tools, the scopes
 * and the assistant groups they load with. From the container over a snapshot
 * db; broadcasts go to the FakeRealtimeService.
 */
import type { McpContext } from '../../../../src/nest-mcp';
import { getEntry, type ClassRef } from '../../../../src/nest-mcp/metadata';
import { AddonsService } from '../../../../src/nest/addons/addons.service';
import { groupOf } from '../../../../src/nest/assistant/assistant-tool-offer';
import { PlaceActivitiesMcp } from '../../../../src/nest/place-activities/place-activities.mcp';
import { PlaceActivitiesModule } from '../../../../src/nest/place-activities/place-activities.module';
import { SavedPlaceActivitiesMcp } from '../../../../src/nest/place-activities/saved-place-activities.mcp';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { setAddonEnabled } from '../../../helpers/factories/settings';
import { seedPlaceActivities, type PlaceActivitiesFixture } from '../../../helpers/place-activities-fixture';
import { resetTestDb } from '../../../helpers/test-db';
import { createTestModule, type TestModule } from '../../../helpers/test-module';
import { createTestOrm, type TestOrm } from '../../../helpers/test-orm';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;
let orm: TestOrm;
let mcp: PlaceActivitiesMcp;
let saved: SavedPlaceActivitiesMcp;
let f: PlaceActivitiesFixture;

beforeAll(async () => {
  t = await createTestModule({ db, imports: [PlaceActivitiesModule] });
  mcp = t.get(PlaceActivitiesMcp);
  saved = t.get(SavedPlaceActivitiesMcp);
  orm = await createTestOrm(db);
});
beforeEach(async () => {
  resetTestDb(db);
  orm.clear();
  vi.restoreAllMocks();
  t.realtime.reset();
  f = await seedPlaceActivities(orm);
  await setAddonEnabled(orm, 'tours', true);
  await setAddonEnabled(orm, 'collections', true);
});
afterAll(async () => {
  await orm.close();
  await t.close();
  db.close();
});

const ctx = (userId: number) => ({ userId }) as McpContext;
const read = (result: { content: Array<{ type: string; text: string }> }) => JSON.parse(result.content[0]?.text ?? '');
const options = (name: string) => {
  const entry =
    getEntry(PlaceActivitiesMcp as unknown as ClassRef, name) ??
    getEntry(SavedPlaceActivitiesMcp as unknown as ClassRef, name);
  if (entry?.kind !== 'tool') throw new Error(`${name} is no tool`);
  return entry.options;
};
const allowed = (name: string, scopes: string[]) => {
  const access = options(name).access;
  return typeof access === 'function' ? access({ userId: 1, scopes } as McpContext) : access;
};

describe('PlaceActivitiesMcp and SavedPlaceActivitiesMcp', () => {
  it('PAM-001: links, reads and unlinks a booking of a trip place, with the event marked as MCP', async () => {
    const input = { tripId: f.alps.id, placeId: f.places.cafe.id };
    const candidates = read(await mcp.listPlaceActivityCandidates(input, ctx(f.me.id))).candidates;
    expect(candidates.map((c: { title: string }) => c.title)).toContain('Guided tour');
    const linked = read(await mcp.linkPlaceActivity({ ...input, reservation_id: f.bookings.guided.id }, ctx(f.me.id)));
    expect(linked.activities.map((a: { title: string }) => a.title)).toEqual(['Guided tour', 'Dinner']);
    expect(t.realtime.broadcastMock).toHaveBeenCalledWith(f.alps.id, 'placeActivities:changed', {
      placeId: f.places.cafe.id,
      _source: 'mcp',
    });
    expect(read(await mcp.listPlaceActivities(input, ctx(f.me.id))).can_link).toBe(true);
    const after = read(await mcp.unlinkPlaceActivity({ ...input, reservation_id: f.bookings.guided.id }, ctx(f.me.id)));
    expect(after.activities.map((a: { title: string }) => a.title)).toEqual(['Dinner']);
    await expect(mcp.unlinkPlaceActivity(input, ctx(f.me.id))).rejects.toThrow('Give either reservation_id or tour_id');
  });

  it('PAM-002: refuses a trip out of reach and a booking of another trip', async () => {
    await expect(
      mcp.listPlaceActivities({ tripId: f.elsewhere.id, placeId: f.places.hidden.id }, ctx(f.me.id)),
    ).rejects.toThrow();
    await expect(
      mcp.linkPlaceActivity({ tripId: f.alps.id, placeId: f.places.cafe.id, tour_id: f.places.forum.id }, ctx(f.me.id)),
    ).rejects.toThrow('Tour not found');
  });

  it('PAM-003: links and unlinks a kept tour of a saved place and reads an entry of All places', async () => {
    const input = { collection_place_id: f.saved.savedCafe.id, collection_tour_id: f.kept.keptLake.id };
    expect(read(await saved.linkSavedPlaceTour(input, ctx(f.me.id))).activities).toHaveLength(1);
    expect(
      read(await saved.listSavedPlaceActivityCandidates({ collection_place_id: f.saved.savedCafe.id }, ctx(f.me.id)))
        .candidates,
    ).toHaveLength(1);
    expect(
      read(await saved.listSavedPlaceActivities({ collection_place_id: f.saved.savedCafe.id }, ctx(f.me.id))).can_link,
    ).toBe(true);
    const entry = read(await saved.getLibraryPlaceActivities({ kind: 'trip', id: f.places.cafe.id }, ctx(f.me.id)));
    expect(entry.activities.map((a: { title: string }) => a.title).sort()).toEqual(['Dinner', 'Kept lake loop']);
    expect(entry.sources).toHaveLength(2);
    expect(read(await saved.unlinkSavedPlaceTour(input, ctx(f.me.id))).activities).toEqual([]);
  });

  it('PAM-004: the list tools only with Collections on, and every tool for the tokens that may', async () => {
    const enabled = vi.spyOn(t.get(AddonsService), 'isAddonEnabled').mockResolvedValue(false);
    expect(await options('linkSavedPlaceTour').when?.(ctx(1), saved)).toBe(false);
    expect(await options('getLibraryPlaceActivities').when?.(ctx(1), saved)).toBe(false);
    enabled.mockResolvedValue(true);
    expect(await options('linkSavedPlaceTour').when?.(ctx(1), saved)).toBe(true);
    expect(options('linkPlaceActivity').when).toBeUndefined();

    for (const name of ['linkPlaceActivity', 'unlinkPlaceActivity']) {
      expect(allowed(name, ['places:write', 'reservations:read'])).toBe(true);
      expect(allowed(name, ['places:read', 'reservations:read'])).toBe(false);
      expect(allowed(name, ['places:write'])).toBe(false);
    }
    for (const name of ['listPlaceActivities', 'listPlaceActivityCandidates']) {
      expect(allowed(name, ['places:read', 'reservations:read'])).toBe(true);
      expect(allowed(name, ['places:read'])).toBe(false);
      expect(options(name).annotations).toMatchObject({ readOnlyHint: true });
    }
    for (const name of ['linkSavedPlaceTour', 'unlinkSavedPlaceTour']) {
      expect(allowed(name, ['collections:write'])).toBe(true);
      expect(allowed(name, ['collections:read'])).toBe(false);
    }
    for (const name of ['listSavedPlaceActivities', 'listSavedPlaceActivityCandidates']) {
      expect(allowed(name, ['collections:read'])).toBe(true);
      expect(allowed(name, ['places:read'])).toBe(false);
    }
    expect(
      allowed('getLibraryPlaceActivities', ['collections:read', 'trips:read', 'places:read', 'reservations:read']),
    ).toBe(true);
    expect(allowed('getLibraryPlaceActivities', ['collections:read', 'trips:read'])).toBe(false);
  });

  it('PAM-005: the assistant loads the trip tools with the bookings and the list tools with the collections', () => {
    expect(groupOf({ className: 'PlaceActivitiesMcp' })).toBe('bookings');
    expect(groupOf({ className: 'SavedPlaceActivitiesMcp' })).toBe('collections');
    expect(groupOf({ className: 'PlaceHistoryMcp' })).toBe('collections');
  });
});
