/**
 * PlaceActivitiesService and PlaceActivitiesLibraryService (PLC-18) over the
 * real repository on a migrated test db: what a trip place, a saved place and
 * an entry of All places show (linked, by their own place, stay, plan entry
 * or station), linking and unlinking with the permission, the same-trip and
 * same-list checks, Tours on or off, and the events. Broadcasts go to a
 * FakeRealtimeService.
 */
import { CollectionPlaces } from '../../../../src/db/entities/CollectionPlaces.entity';
import { PlaceActivityLinks } from '../../../../src/db/entities/PlaceActivityLinks.entity';
import { Reservations } from '../../../../src/db/entities/Reservations.entity';
import { DomainError } from '../../../../src/nest/common/domain-error';
import { restTripWriter } from '../../../../src/nest/common/trip-writer';
import { PermissionsService } from '../../../../src/nest/permissions/permissions.service';
import { PlaceActivitiesLibraryService } from '../../../../src/nest/place-activities/place-activities-library.service';
import { PlaceActivitiesModule } from '../../../../src/nest/place-activities/place-activities.module';
import { PlaceActivitiesService } from '../../../../src/nest/place-activities/place-activities.service';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { makeCollection } from '../../../helpers/factories/collections';
import { linkPlaceActivity } from '../../../helpers/factories/place-activities';
import { makeReservation } from '../../../helpers/factories/reservations';
import { countRows, findRow, updateRows } from '../../../helpers/factories/rows';
import { setAddonEnabled, setTripAddon } from '../../../helpers/factories/settings';
import { seedPlaceActivities, type PlaceActivitiesFixture } from '../../../helpers/place-activities-fixture';
import { resetTestDb } from '../../../helpers/test-db';
import { createTestModule, type TestModule } from '../../../helpers/test-module';
import { createTestOrm, type TestOrm } from '../../../helpers/test-orm';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;
let orm: TestOrm;
let service: PlaceActivitiesService;
let library: PlaceActivitiesLibraryService;
let f: PlaceActivitiesFixture;

beforeAll(async () => {
  t = await createTestModule({ db, imports: [PlaceActivitiesModule] });
  service = t.get(PlaceActivitiesService);
  library = t.get(PlaceActivitiesLibraryService);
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

const reader = (id: number) => ({ id, role: 'user' });
const writer = (id: number, tripId = f.alps.id) => restTripWriter(t.realtime, tripId, reader(id), 'sock-1');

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

describe('PlaceActivitiesService, trip places', () => {
  it('PAS-001: shows the bookings that belong to a place by themselves, which cannot be unlinked', async () => {
    const hotel = await service.tripPlace(f.alps.id, f.places.hotel.id, reader(f.me.id));
    expect(hotel.can_link).toBe(true);
    expect(hotel.activities).toEqual([
      expect.objectContaining({
        title: 'Hotel Sonne',
        type: 'booking',
        explicit: false,
        implicit_via: 'place',
        can_unlink: false,
      }),
    ]);
    const camp = await service.tripPlace(f.alps.id, f.places.camp.id, reader(f.me.id));
    expect(camp.activities.map((a) => [a.title, a.implicit_via])).toEqual([['Lake cabin', 'stay']]);
    const cafe = await service.tripPlace(f.alps.id, f.places.cafe.id, reader(f.me.id));
    expect(cafe.activities.map((a) => [a.title, a.implicit_via])).toEqual([['Dinner', 'plan']]);
    const museum = await service.tripPlace(f.alps.id, f.places.museum.id, reader(f.me.id));
    expect(museum.activities).toEqual([
      expect.objectContaining({
        key: `tour:${f.places.ridge.id}`,
        type: 'tour',
        implicit_via: 'station',
        tour_type: 'hike',
      }),
    ]);
  });

  it('PAS-002: links a booking and a tour of the trip once each, tells the trip, and unlinks them', async () => {
    const first = await service.linkTrip(
      f.alps.id,
      f.places.cafe.id,
      { reservation_id: f.bookings.guided.id },
      writer(f.me.id),
    );
    expect(first.activities.map((a) => [a.title, a.explicit, a.can_unlink])).toEqual([
      ['Guided tour', true, true],
      ['Dinner', false, false],
    ]);
    expect(t.realtime.broadcastMock).toHaveBeenCalledWith(
      f.alps.id,
      'placeActivities:changed',
      { placeId: f.places.cafe.id },
      'sock-1',
    );
    t.realtime.reset();
    await service.linkTrip(f.alps.id, f.places.cafe.id, { reservation_id: f.bookings.guided.id }, writer(f.me.id));
    expect(t.realtime.broadcastMock).not.toHaveBeenCalled();
    const withTour = await service.linkTrip(f.alps.id, f.places.cafe.id, { tour_id: f.tours.walk.id }, writer(f.me.id));
    expect(withTour.activities.find((a) => a.type === 'tour')).toMatchObject({
      target: { kind: 'tour', trip_id: f.alps.id, tour_id: f.tours.walk.id },
      tour_type: 'walk',
      explicit: true,
    });
    const linked = await findRow(orm, PlaceActivityLinks, {
      place: f.places.cafe.id,
      reservation: f.bookings.guided.id,
    });
    expect(linked?.linked_by).toBe(f.me.id);

    await service.unlinkTrip(f.alps.id, f.places.cafe.id, { reservation_id: f.bookings.guided.id }, writer(f.me.id));
    const after = await service.unlinkTrip(f.alps.id, f.places.cafe.id, { tour_id: f.tours.walk.id }, writer(f.me.id));
    expect(after.activities.map((a) => a.title)).toEqual(['Dinner']);
    // Unlinking takes the link only: the booking is still there.
    expect(await findRow(orm, Reservations, { id: f.bookings.guided.id })).not.toBeNull();
    expect(
      await refusal(service.unlinkTrip(f.alps.id, f.places.cafe.id, { tour_id: f.tours.walk.id }, writer(f.me.id))),
    ).toEqual({ status: 404, message: 'This activity is not linked to the place' });
  });

  it('PAS-003: refuses what is not of the same trip, belongs already, is the place itself or names no one target', async () => {
    const rome = await makeReservation(orm, f.rome.id, { title: 'Rome dinner' });
    const cafe = f.places.cafe.id;
    expect(await refusal(service.linkTrip(f.alps.id, cafe, { reservation_id: rome.id }, writer(f.me.id)))).toEqual({
      status: 404,
      message: 'Booking not found',
    });
    expect(await refusal(service.linkTrip(f.alps.id, cafe, { tour_id: f.places.forum.id }, writer(f.me.id)))).toEqual({
      status: 404,
      message: 'Tour not found',
    });
    expect(
      await refusal(service.linkTrip(f.alps.id, f.places.forum.id, { tour_id: f.tours.walk.id }, writer(f.me.id))),
    ).toEqual({
      status: 404,
      message: 'Place not found',
    });
    expect(
      await refusal(service.linkTrip(f.alps.id, cafe, { reservation_id: f.bookings.dinner.id }, writer(f.me.id))),
    ).toEqual({ status: 409, message: 'This booking already belongs to the place' });
    expect(
      await refusal(service.linkTrip(f.alps.id, f.places.museum.id, { tour_id: f.places.ridge.id }, writer(f.me.id))),
    ).toEqual({ status: 409, message: 'This tour already belongs to the place' });
    expect(
      await refusal(service.linkTrip(f.alps.id, f.places.ridge.id, { tour_id: f.places.ridge.id }, writer(f.me.id))),
    ).toEqual({ status: 400, message: 'A tour cannot be linked to itself' });
    expect(await refusal(service.linkTrip(f.alps.id, cafe, {}, writer(f.me.id)))).toEqual({
      status: 400,
      message: 'Give either reservation_id or tour_id',
    });
    expect(await countRows(orm, PlaceActivityLinks, {})).toBe(0);
  });

  it('PAS-004: a trip out of reach is not found, a member without place_edit may read but not link', async () => {
    expect((await refusal(service.tripPlace(f.elsewhere.id, f.places.hidden.id, reader(f.me.id)))).status).toBe(404);
    expect(
      (
        await refusal(
          service.linkTrip(f.elsewhere.id, f.places.hidden.id, { tour_id: 1 }, writer(f.me.id, f.elsewhere.id)),
        )
      ).status,
    ).toBe(404);
    vi.spyOn(t.get(PermissionsService), 'checkPermission').mockResolvedValue(false);
    const read = await service.tripPlace(f.alps.id, f.places.hotel.id, reader(f.me.id));
    expect(read.can_link).toBe(false);
    expect(
      await refusal(
        service.linkTrip(f.alps.id, f.places.cafe.id, { reservation_id: f.bookings.guided.id }, writer(f.me.id)),
      ),
    ).toMatchObject({ status: 403 });
    expect(
      await refusal(
        service.unlinkTrip(f.alps.id, f.places.cafe.id, { reservation_id: f.bookings.guided.id }, writer(f.me.id)),
      ),
    ).toMatchObject({ status: 403 });
  });

  it('PAS-005: with Tours off for the trip its tours are left out and cannot be linked', async () => {
    await linkPlaceActivity(orm, { place: f.places.cafe.id, tourPlace: f.tours.walk.id });
    await setTripAddon(orm, f.alps.id, 'tours', false);
    const cafe = await service.tripPlace(f.alps.id, f.places.cafe.id, reader(f.me.id));
    expect(cafe.activities.every((a) => a.type === 'booking')).toBe(true);
    expect((await service.tripPlace(f.alps.id, f.places.museum.id, reader(f.me.id))).activities).toEqual([]);
    const candidates = await service.tripCandidates(f.alps.id, f.places.cafe.id, reader(f.me.id));
    expect(candidates.candidates.every((c) => c.type === 'booking')).toBe(true);
    expect(
      await refusal(service.linkTrip(f.alps.id, f.places.hotel.id, { tour_id: f.places.ridge.id }, writer(f.me.id))),
    ).toEqual({ status: 404, message: 'Tour not found' });
  });

  it('PAS-006: the candidates are what is not related to the place yet, the tour itself left out', async () => {
    await linkPlaceActivity(orm, { place: f.places.ridge.id, reservation: f.bookings.guided.id });
    const { candidates } = await service.tripCandidates(f.alps.id, f.places.ridge.id, reader(f.me.id));
    expect(candidates.map((c) => c.key).sort()).toEqual(
      [
        `reservation:${f.bookings.dinner.id}`,
        `reservation:${f.bookings.cabin.id}`,
        `reservation:${(await findRow(orm, Reservations, { title: 'Hotel Sonne' }))?.id ?? 0}`,
        `tour:${f.tours.walk.id}`,
      ].sort(),
    );
  });
});

describe('PlaceActivitiesService, saved places', () => {
  it('PAS-101: links a kept tour of the same list, tells the list, and unlinks it', async () => {
    const empty = await service.savedPlace(f.me.id, f.saved.savedCafe.id);
    expect(empty).toEqual({ activities: [], can_link: true });
    const linked = await service.linkSaved(
      f.me.id,
      f.saved.savedCafe.id,
      { collection_tour_id: f.kept.keptRidge.id },
      'sock-1',
    );
    expect(linked.activities).toEqual([
      expect.objectContaining({
        key: `collection_tour:${f.kept.keptRidge.id}`,
        origin: { kind: 'list', collection_id: f.lists.food.id, collection_name: 'Food' },
        source: { kind: 'list', collection_id: f.lists.food.id, collection_place_id: f.saved.savedCafe.id },
        can_unlink: true,
      }),
    ]);
    expect(t.realtime.broadcastToUserMock).toHaveBeenCalledWith(
      f.me.id,
      { type: 'collections:updated', collectionId: f.lists.food.id },
      'sock-1',
    );
    const { candidates } = await service.savedCandidates(f.me.id, f.saved.savedCafe.id);
    expect(candidates.map((c) => c.title)).toEqual(['Kept lake loop']);
    t.realtime.reset();
    await service.linkSaved(f.me.id, f.saved.savedCafe.id, { collection_tour_id: f.kept.keptRidge.id });
    expect(t.realtime.broadcastToUserMock).not.toHaveBeenCalled();
    const after = await service.unlinkSaved(f.me.id, f.saved.savedCafe.id, f.kept.keptRidge.id);
    expect(after.activities).toEqual([]);
    expect(await refusal(service.unlinkSaved(f.me.id, f.saved.savedCafe.id, f.kept.keptRidge.id))).toEqual({
      status: 404,
      message: 'This activity is not linked to the place',
    });
  });

  it('PAS-102: a list out of reach is not found, a viewer reads but may not link, a tour of another list is not found', async () => {
    expect(await refusal(service.savedPlace(f.me.id, f.saved.secret.id))).toEqual({
      status: 404,
      message: 'Place not found',
    });
    expect(await service.savedPlace(f.me.id, f.saved.pantheon.id)).toEqual({ activities: [], can_link: false });
    expect(
      await refusal(service.linkSaved(f.me.id, f.saved.pantheon.id, { collection_tour_id: f.kept.keptRome.id })),
    ).toEqual({ status: 403, message: 'You have read-only access to this list' });
    expect(
      await refusal(service.linkSaved(f.me.id, f.saved.savedCafe.id, { collection_tour_id: f.kept.keptRome.id })),
    ).toEqual({ status: 404, message: 'Tour not found' });
  });

  it('PAS-103: with Tours off a list shows and takes no kept tours', async () => {
    await linkPlaceActivity(orm, { collectionPlace: f.saved.savedCafe.id, collectionTour: f.kept.keptRidge.id });
    await setAddonEnabled(orm, 'tours', false);
    expect(await service.savedPlace(f.me.id, f.saved.savedCafe.id)).toEqual({ activities: [], can_link: false });
    expect(await service.savedCandidates(f.me.id, f.saved.savedCafe.id)).toEqual({ candidates: [] });
    expect(
      await refusal(service.linkSaved(f.me.id, f.saved.savedCafe.id, { collection_tour_id: f.kept.keptLake.id })),
    ).toEqual({ status: 404, message: 'Tour not found' });
  });
});

describe('a saved place moved to another list', () => {
  it('PAS-104: reads and takes off none of the tours of its old list, and has them back on its return', async () => {
    await linkPlaceActivity(orm, { collectionPlace: f.saved.savedCafe.id, collectionTour: f.kept.keptRidge.id });
    const trips = await makeCollection(orm, f.me.id, { name: 'Trips to come' });
    await updateRows(orm, CollectionPlaces, { id: f.saved.savedCafe.id }, { collection: trips.id });
    expect(await service.savedPlace(f.me.id, f.saved.savedCafe.id)).toEqual({ activities: [], can_link: true });
    const entry = await library.entry(reader(f.me.id), 'list', f.saved.savedCafe.id);
    expect(entry.activities.map((a) => a.key)).not.toContain(`collection_tour:${f.kept.keptRidge.id}`);
    expect(await refusal(service.unlinkSaved(f.me.id, f.saved.savedCafe.id, f.kept.keptRidge.id))).toEqual({
      status: 404,
      message: 'This activity is not linked to the place',
    });
    expect(await countRows(orm, PlaceActivityLinks, { collectionPlace: f.saved.savedCafe.id })).toBe(1);
    await updateRows(orm, CollectionPlaces, { id: f.saved.savedCafe.id }, { collection: f.lists.food.id });
    const back = await service.savedPlace(f.me.id, f.saved.savedCafe.id);
    expect(back.activities.map((a) => a.title)).toEqual(['Kept ridge']);
  });
});

describe('PlaceActivitiesLibraryService', () => {
  it('PAS-201: an entry shows the activities of every origin it has once, with the origins to link through', async () => {
    await linkPlaceActivity(orm, { place: f.places.cafe.id, reservation: f.bookings.guided.id });
    await linkPlaceActivity(orm, { collectionPlace: f.saved.savedCafe.id, collectionTour: f.kept.keptRidge.id });
    const entry = await library.entry(reader(f.me.id), 'trip', f.places.cafe.id);
    expect(entry.activities.map((a) => a.title).sort()).toEqual(['Dinner', 'Guided tour', 'Kept ridge']);
    expect(entry.sources).toEqual(
      expect.arrayContaining([
        {
          source: { kind: 'trip', trip_id: f.alps.id, place_id: f.places.cafe.id },
          origin: { kind: 'trip', trip_id: f.alps.id, trip_title: 'Alps' },
          can_link: true,
        },
        {
          source: { kind: 'list', collection_id: f.lists.food.id, collection_place_id: f.saved.savedCafe.id },
          origin: { kind: 'list', collection_id: f.lists.food.id, collection_name: 'Food' },
          can_link: true,
        },
      ]),
    );
    expect((await library.entry(reader(f.me.id), 'list', f.saved.savedCafe.id)).activities).toHaveLength(3);
  });

  it('PAS-202: an entry out of reach is not found, and an origin out of reach adds nothing', async () => {
    expect(await refusal(library.entry(reader(f.me.id), 'list', f.saved.secret.id))).toEqual({
      status: 404,
      message: 'Place not found',
    });
    const friend = await library.entry(reader(f.friend.id), 'list', f.saved.pantheon.id);
    expect(friend.activities).toEqual([]);
    expect(friend.sources).toHaveLength(1);
  });
});
