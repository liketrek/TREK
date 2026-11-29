/**
 * TripCollectionsService (PLC-15/PLC-16) over the real repository on a
 * migrated test db: linking and unlinking a list, who sees a linked list
 * (only someone the list is open to), the permission and the list check, the
 * saved places for the trip map with whether the trip already has them, and
 * what a deleted list or a member leaving leaves. Broadcasts go to a
 * FakeRealtimeService.
 */
import { Collections } from '../../../../src/db/entities/Collections.entity';
import { TripCollectionLinks } from '../../../../src/db/entities/TripCollectionLinks.entity';
import { TripMembers } from '../../../../src/db/entities/TripMembers.entity';
import { DomainError } from '../../../../src/nest/common/domain-error';
import { restTripWriter } from '../../../../src/nest/common/trip-writer';
import { PermissionsService } from '../../../../src/nest/permissions/permissions.service';
import { TripCollectionsModule } from '../../../../src/nest/trip-collections/trip-collections.module';
import { TripCollectionsService } from '../../../../src/nest/trip-collections/trip-collections.service';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { addCollectionMember, makeCollection } from '../../../helpers/factories/collections';
import { countRows, deleteRows, findRows } from '../../../helpers/factories/rows';
import { addTripMember } from '../../../helpers/factories/trips';
import { linkTripCollection } from '../../../helpers/factories/user-places';
import { seedLibrary, type LibraryFixture } from '../../../helpers/places-library-fixture';
import { resetTestDb } from '../../../helpers/test-db';
import { createTestModule, type TestModule } from '../../../helpers/test-module';
import { createTestOrm, type TestOrm } from '../../../helpers/test-orm';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;
let orm: TestOrm;
let service: TripCollectionsService;
let f: LibraryFixture;

beforeAll(async () => {
  t = await createTestModule({ db, imports: [TripCollectionsModule] });
  service = t.get(TripCollectionsService);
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

const reader = (id: number) => ({ id, role: 'user' });
const writer = (id: number) => restTripWriter(t.realtime, f.alps.id, reader(id), 'sock-1');

async function refusal(promise: Promise<unknown>): Promise<{ status: number; message: string }> {
  try {
    await promise;
  } catch (err) {
    expect(err).toBeInstanceOf(DomainError);
    const error = err as DomainError;
    return { status: error.getStatus(), message: error.publicMessage };
  }
  throw new Error('expected a refusal');
}

describe('TripCollectionsService', () => {
  it('TCL-001: links a list once, says so to the trip, and lists it with the role and count', async () => {
    const broadcast = t.realtime.broadcastMock;
    const answer = await service.link(f.alps.id, f.lists.food.id, writer(f.me.id));
    expect(answer).toEqual({
      links: [
        expect.objectContaining({
          collection_id: f.lists.food.id,
          name: 'Food',
          role: 'owner',
          place_count: 6,
          linked_by: f.me.id,
        }),
      ],
      can_link: true,
    });
    await service.link(f.alps.id, f.lists.food.id, writer(f.me.id));
    expect(broadcast).toHaveBeenCalledTimes(1);
    expect(broadcast).toHaveBeenCalledWith(f.alps.id, 'tripCollections:changed', {}, 'sock-1');
    expect(await countRows(orm, TripCollectionLinks, {})).toBe(1);
  });

  it('TCL-002: a member sees a linked list only while it is open to them', async () => {
    await service.link(f.alps.id, f.lists.food.id, writer(f.me.id));
    expect(await refusal(service.list(f.alps.id, reader(f.friend.id)))).toMatchObject({ status: 404 });
    await addTripMember(orm, f.alps.id, f.friend.id);
    expect((await service.list(f.alps.id, reader(f.friend.id))).links).toEqual([]);
    expect((await service.layer(f.alps.id, reader(f.friend.id))).places).toEqual([]);
    await addCollectionMember(orm, f.lists.food.id, f.friend.id, { role: 'viewer', status: 'accepted' });
    expect((await service.list(f.alps.id, reader(f.friend.id))).links).toEqual([
      expect.objectContaining({ collection_id: f.lists.food.id, role: 'viewer' }),
    ]);
  });

  it('TCL-003: refuses a list the writer cannot see, and a writer without place_edit', async () => {
    expect(await refusal(service.link(f.alps.id, f.lists.secrets.id, writer(f.me.id)))).toEqual({
      status: 404,
      message: 'Collection not found',
    });
    await addTripMember(orm, f.alps.id, f.friend.id);
    vi.spyOn(t.get(PermissionsService), 'checkPermission').mockResolvedValue(false);
    expect(await refusal(service.link(f.alps.id, f.lists.sights.id, writer(f.friend.id)))).toMatchObject({
      status: 403,
    });
    expect((await service.list(f.alps.id, reader(f.friend.id))).can_link).toBe(false);
    expect(await countRows(orm, TripCollectionLinks, {})).toBe(0);
  });

  it('TCL-004: hands the map the saved places with a position and says which the trip already has', async () => {
    await service.link(f.alps.id, f.lists.food.id, writer(f.me.id));
    const { places } = await service.layer(f.alps.id, reader(f.me.id));
    const byId = new Map(places.map((place) => [place.id, place]));
    expect(byId.has(f.saved.savedMuseum.id)).toBe(false);
    expect(byId.get(f.saved.savedCafe.id)).toMatchObject({ in_trip: true, trip_place_id: f.places.cafe.id });
    expect(byId.get(f.saved.namesake.id)).toMatchObject({ in_trip: true, trip_place_id: f.places.museum.id });
    // A name of its own, or another provider id, is another place, whatever source it names.
    expect(byId.get(f.saved.lunch.id)).toMatchObject({ in_trip: false, trip_place_id: null });
    expect(byId.get(f.saved.conflicting.id)).toMatchObject({ in_trip: false });
    expect(byId.get(f.saved.hiddenCopy.id)).toMatchObject({ in_trip: false, collection_id: f.lists.food.id });
  });

  it('TCL-005: unlinks, refuses a list that is not linked, and a deleted list takes its link along', async () => {
    const broadcast = t.realtime.broadcastMock;
    await service.link(f.alps.id, f.lists.food.id, writer(f.me.id));
    expect((await service.unlink(f.alps.id, f.lists.food.id, writer(f.me.id))).links).toEqual([]);
    expect(broadcast).toHaveBeenCalledTimes(2);
    expect(await refusal(service.unlink(f.alps.id, f.lists.food.id, writer(f.me.id)))).toEqual({
      status: 404,
      message: 'This list is not linked to the trip',
    });
    await service.link(f.alps.id, f.lists.food.id, writer(f.me.id));
    await deleteRows(orm, Collections, { id: f.lists.food.id });
    expect(await countRows(orm, TripCollectionLinks, {})).toBe(0);
  });

  it('TCL-006: a writer with place_edit unlinks a list closed to them; a list not linked answers alike', async () => {
    await service.link(f.alps.id, f.lists.food.id, writer(f.me.id));
    await addTripMember(orm, f.alps.id, f.friend.id);
    vi.spyOn(t.get(PermissionsService), 'checkPermission').mockResolvedValue(true);
    expect((await service.unlink(f.alps.id, f.lists.food.id, writer(f.friend.id))).links).toEqual([]);
    expect(await countRows(orm, TripCollectionLinks, {})).toBe(0);
    const notLinked = { status: 404, message: 'This list is not linked to the trip' };
    expect(await refusal(service.unlink(f.alps.id, f.lists.secrets.id, writer(f.friend.id)))).toEqual(notLinked);
    expect(await refusal(service.unlink(f.alps.id, f.lists.food.id, writer(f.friend.id)))).toEqual(notLinked);
  });

  it('TCL-007: a member leaving takes the links nobody left on the trip can open, and only those', async () => {
    await addTripMember(orm, f.alps.id, f.friend.id);
    const own = await makeCollection(orm, f.friend.id, { name: 'Only mine' });
    await linkTripCollection(orm, f.alps.id, own.id, f.friend.id);
    // Rome sights is open to me as a viewer, so it stays once the friend is gone.
    await linkTripCollection(orm, f.alps.id, f.lists.sights.id, f.friend.id);
    await linkTripCollection(orm, f.alps.id, f.lists.food.id, f.me.id);
    await deleteRows(orm, TripMembers, { trip: f.alps.id, user: f.friend.id });
    await orm.repo(TripMembers).dropUnseenCollectionLinks(f.alps.id);
    const left = await findRows(orm, TripCollectionLinks, {}, { collection: 'asc' });
    expect(new Set(left.map((link) => link.collection_id))).toEqual(new Set([f.lists.food.id, f.lists.sights.id]));
    // A list the owner can open through a membership stays too.
    await addTripMember(orm, f.alps.id, f.friend.id);
    const shared = await makeCollection(orm, f.stranger.id, { name: 'Shared with me' });
    await addCollectionMember(orm, shared.id, f.me.id, { role: 'viewer' });
    await linkTripCollection(orm, f.alps.id, shared.id, f.friend.id);
    await orm.repo(TripMembers).dropUnseenCollectionLinks(f.alps.id);
    expect(await countRows(orm, TripCollectionLinks, { collection: shared.id })).toBe(1);
  });

  it('TCL-008: lists the linked lists by name with case ignored, then by id', async () => {
    const banana = await makeCollection(orm, f.me.id, { name: 'banana' });
    const apple = await makeCollection(orm, f.me.id, { name: 'Apple' });
    await service.link(f.alps.id, banana.id, writer(f.me.id));
    await service.link(f.alps.id, f.lists.food.id, writer(f.me.id));
    await service.link(f.alps.id, apple.id, writer(f.me.id));
    const { links } = await service.list(f.alps.id, reader(f.me.id));
    expect(links.map((link) => link.name)).toEqual(['Apple', 'banana', 'Food']);
  });
});
