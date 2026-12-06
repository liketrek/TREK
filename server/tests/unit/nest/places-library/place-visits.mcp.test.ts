/**
 * PlaceVisitsMcp (D7/PLC-10 to PLC-23): the read-only visit tools over the
 * same services and checks as REST, with the scopes and the addon gate they
 * need. Taken from the container over a snapshot db, the visit clock pinned
 * on the second day of the fixture's trip Alps.
 */
import { TripMembers } from '../../../../src/db/entities/TripMembers.entity';
import type { McpContext } from '../../../../src/nest-mcp';
import { getEntry, type ClassRef } from '../../../../src/nest-mcp/metadata';
import { AddonsService } from '../../../../src/nest/addons/addons.service';
import { PlaceMediaService } from '../../../../src/nest/places-library/place-media.service';
import { PlaceVisitsClock } from '../../../../src/nest/places-library/place-visits.clock';
import { PlaceVisitsMcp } from '../../../../src/nest/places-library/place-visits.mcp';
import { PlaceVisitsModule } from '../../../../src/nest/places-library/place-visits.module';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { makeDayAssignment } from '../../../helpers/factories/itinerary';
import { deleteRows } from '../../../helpers/factories/rows';
import { makeDay } from '../../../helpers/factories/trips';
import { seedLibrary, type LibraryFixture } from '../../../helpers/places-library-fixture';
import { resetTestDb } from '../../../helpers/test-db';
import { createTestModule, type TestModule } from '../../../helpers/test-module';
import { createTestOrm, type TestOrm } from '../../../helpers/test-orm';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;
let orm: TestOrm;
let mcp: PlaceVisitsMcp;
let f: LibraryFixture;

beforeAll(async () => {
  t = await createTestModule({ db, imports: [PlaceVisitsModule] });
  mcp = t.get(PlaceVisitsMcp);
  orm = await createTestOrm(db);
});
beforeEach(async () => {
  resetTestDb(db);
  orm.clear();
  vi.restoreAllMocks();
  vi.spyOn(t.get(PlaceVisitsClock), 'today').mockReturnValue('2026-07-02');
  f = await seedLibrary(orm);
});
afterAll(async () => {
  await orm.close();
  await t.close();
  db.close();
});

const visitScopes = ['places:read', 'trips:read', 'collections:read'];
const ctx = (userId: number, scopes = visitScopes) => ({ userId, scopes }) as McpContext;

function read(result: { content: Array<{ type: string; text: string }>; isError?: boolean }) {
  return JSON.parse(result.content[0]?.text ?? '');
}

const options = (owner: unknown, name: string) => {
  const entry = getEntry(owner as ClassRef, name);
  if (entry?.kind !== 'tool') throw new Error(`${name} is no tool`);
  return entry.options;
};

describe('PlaceVisitsMcp', () => {
  it('passes the granted media sources to the library reader', async () => {
    const media = vi
      .spyOn(t.get(PlaceMediaService), 'media')
      .mockResolvedValue({ images: [], files: [], journey_photos: [] });
    const scopes = ['collections:read', 'trips:read', 'places:read', 'journey:read'];
    await mcp.getLibraryPlaceMedia({ kind: 'trip', id: f.places.cafe.id }, { ...ctx(f.me.id), scopes });
    expect(media).toHaveBeenCalledWith({ id: f.me.id, role: 'user' }, 'trip', f.places.cafe.id, {
      sources: { trips: true, lists: true },
      journey: true,
      files: false,
    });
  });

  it('PV-MCP-001: lists the visits, the history of a place and the trip places visited, as REST does', async () => {
    const day = await makeDay(orm, f.rome.id, { date: '2026-06-01' });
    await makeDayAssignment(orm, day.id, f.places.forum.id);

    const listed = read(await mcp.listPlaceVisits({}, ctx(f.me.id)));
    expect(listed.total).toBe(2);
    expect(listed.visits[0]).toMatchObject({ visited_on: '2026-07-01', place_id: f.places.cafe.id });
    expect(read(await mcp.listPlaceVisits({ trip_id: f.rome.id }, ctx(f.me.id))).total).toBe(1);
    expect(read(await mcp.getPlaceVisitHistory({ kind: 'trip', id: f.places.cafe.id }, ctx(f.me.id)))).toMatchObject({
      visit_count: 1,
      last_visit: '2026-07-01',
    });
    expect(read(await mcp.listMyVisitedTripPlaces({ tripId: f.alps.id }, ctx(f.me.id))).place_ids).toEqual([
      f.places.cafe.id,
    ]);
    expect(read(await mcp.getLibraryPlaceMedia({ kind: 'trip', id: f.places.cafe.id }, ctx(f.me.id)))).toMatchObject({
      journey_photos: [],
    });
  });

  it('PV-MCP-002: the same rights as REST: a trip out of reach is not found, a trip left counts no more', async () => {
    await expect(mcp.listMyVisitedTripPlaces({ tripId: f.elsewhere.id }, ctx(f.me.id))).rejects.toThrow(
      'Trip not found',
    );
    await expect(mcp.getPlaceVisitHistory({ kind: 'trip', id: f.places.hidden.id }, ctx(f.me.id))).rejects.toThrow(
      'Place not found',
    );
    const day = await makeDay(orm, f.rome.id, { date: '2026-06-01' });
    await makeDayAssignment(orm, day.id, f.places.forum.id);
    await deleteRows(orm, TripMembers, { trip: f.rome.id, user: f.me.id });
    expect(read(await mcp.listPlaceVisits({ trip_id: f.rome.id }, ctx(f.me.id))).total).toBe(0);
  });

  it('PV-MCP-003: every tool reads; the media tool follows the Collections addon', async () => {
    const enabled = vi.spyOn(t.get(AddonsService), 'isAddonEnabled').mockResolvedValue(false);
    expect(await options(PlaceVisitsMcp, 'getLibraryPlaceMedia').when?.(ctx(1), mcp)).toBe(false);
    enabled.mockResolvedValue(true);
    expect(await options(PlaceVisitsMcp, 'getLibraryPlaceMedia').when?.(ctx(1), mcp)).toBe(true);
    for (const name of ['listPlaceVisits', 'getPlaceVisitHistory']) {
      const { access, annotations } = options(PlaceVisitsMcp, name);
      expect(annotations).toMatchObject({ readOnlyHint: true });
      if (typeof access !== 'function') throw new Error(`${name} must check both scopes`);
      expect(access(ctx(1, ['trips:read', 'places:read']))).toBe(true);
      expect(access(ctx(1, ['places:read']))).toBe(false);
      expect(access(ctx(1, ['trips:read']))).toBe(false);
    }
    expect(options(PlaceVisitsMcp, 'listMyVisitedTripPlaces')).toMatchObject({
      access: { group: 'places', mode: 'read' },
      annotations: { readOnlyHint: true },
    });
    expect(options(PlaceVisitsMcp, 'getLibraryPlaceMedia').access).toEqual({ group: 'collections', mode: 'read' });
    const tools = Object.getOwnPropertyNames(PlaceVisitsMcp.prototype).filter(
      (name) => getEntry(PlaceVisitsMcp as unknown as ClassRef, name)?.kind === 'tool',
    );
    expect(tools.sort()).toEqual(
      ['getLibraryPlaceMedia', 'getPlaceVisitHistory', 'listMyVisitedTripPlaces', 'listPlaceVisits'].sort(),
    );
  });
});
