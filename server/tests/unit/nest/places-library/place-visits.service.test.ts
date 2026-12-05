/**
 * PlaceVisitsService and the visit counts of All places (D7/PLC-10, PLC-23)
 * over the real repositories on a migrated test db. A visit is never entered:
 * it is read from the day plans of the trips the reader reaches, up to the
 * day the clock names (pinned here). Past, today, coming and undated days,
 * the stop's participants, several stops on one day, a place grouped across
 * trips, losing access, the counts, the trip's visited places and the list.
 */
import { AssignmentParticipants } from '../../../../src/db/entities/AssignmentParticipants.entity';
import { CollectionPlaces } from '../../../../src/db/entities/CollectionPlaces.entity';
import { Places } from '../../../../src/db/entities/Places.entity';
import { TripMembers } from '../../../../src/db/entities/TripMembers.entity';
import { DomainError } from '../../../../src/nest/common/domain-error';
import { PlaceMediaService } from '../../../../src/nest/places-library/place-media.service';
import { PlaceVisitsClock } from '../../../../src/nest/places-library/place-visits.clock';
import { PlaceVisitsModule } from '../../../../src/nest/places-library/place-visits.module';
import { PlaceVisitsService } from '../../../../src/nest/places-library/place-visits.service';
import { PlacesLibraryService, type LibraryUser } from '../../../../src/nest/places-library/places-library.service';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { linkFile, makeTripFile } from '../../../helpers/factories/files';
import { makeDayAssignment } from '../../../helpers/factories/itinerary';
import { makePlace } from '../../../helpers/factories/places';
import { createRow, deleteRows, updateRows } from '../../../helpers/factories/rows';
import { setAddonEnabled } from '../../../helpers/factories/settings';
import { addTripMember, makeDay, makeTrip, readTripDays } from '../../../helpers/factories/trips';
import { linkUserPlace, makeUserPlace } from '../../../helpers/factories/user-places';
import { makeUser } from '../../../helpers/factories/users';
import { seedLibrary, type LibraryFixture } from '../../../helpers/places-library-fixture';
import { resetTestDb } from '../../../helpers/test-db';
import { createTestModule, type TestModule } from '../../../helpers/test-module';
import { createTestOrm, type TestOrm } from '../../../helpers/test-orm';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;
let orm: TestOrm;
let visits: PlaceVisitsService;
let library: PlacesLibraryService;
let f: LibraryFixture;

/** Alps runs 2026-07-01 to 2026-07-03; the clock stands on its second day. */
const TODAY = '2026-07-02';

beforeAll(async () => {
  t = await createTestModule({ db, imports: [PlaceVisitsModule] });
  visits = t.get(PlaceVisitsService);
  library = t.get(PlacesLibraryService);
  orm = await createTestOrm(db);
});
beforeEach(async () => {
  resetTestDb(db);
  orm.clear();
  vi.restoreAllMocks();
  vi.spyOn(t.get(PlaceVisitsClock), 'today').mockReturnValue(TODAY);
  f = await seedLibrary(orm);
});
afterAll(async () => {
  await orm.close();
  await t.close();
  db.close();
});

const as = (id: number): LibraryUser => ({ id, role: 'user' });

async function alpsDays() {
  const [day1, day2, day3] = await readTripDays(orm, f.alps.id);
  if (!day1 || !day2 || !day3) throw new Error('Alps has three days');
  return { day1, day2, day3 };
}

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

async function entryOf(userId: number, key: string) {
  return (await library.list(as(userId), { limit: 200 })).entries.find((entry) => entry.key === key);
}

describe('PlaceVisitsService.forPlace', () => {
  it('PVSVC-001: a past and a present dated day count, a coming day and an undated day do not', async () => {
    const { day2, day3 } = await alpsDays();
    await makeDayAssignment(orm, day2.id, f.places.museum.id);
    await makeDayAssignment(orm, day3.id, f.places.hotel.id);
    const undated = await makeDay(orm, f.alps.id, { date: null });
    await makeDayAssignment(orm, undated.id, f.places.hotel.id);

    const cafe = await visits.forPlace(as(f.me.id), 'trip', f.places.cafe.id);
    expect(cafe).toEqual({
      visits: [
        {
          visited_on: '2026-07-01',
          visited_time: '09:00',
          trip: { id: f.alps.id, title: 'Alps' },
          place_id: f.places.cafe.id,
          day_id: f.day1.id,
          day_number: 1,
          name: 'Café Central',
          participants: [expect.objectContaining({ id: f.me.id, username: f.me.username })],
        },
      ],
      visit_count: 1,
      last_visit: '2026-07-01',
    });
    expect((await visits.forPlace(as(f.me.id), 'trip', f.places.museum.id)).last_visit).toBe(TODAY);
    expect(await visits.forPlace(as(f.me.id), 'trip', f.places.hotel.id)).toEqual({
      visits: [],
      visit_count: 0,
      last_visit: null,
    });
  });

  it('PVSVC-002: a stop with participants counts only for them; one without counts for everyone with an account', async () => {
    await addTripMember(orm, f.alps.id, f.friend.id);
    const { day2 } = await alpsDays();
    const museum = await makeDayAssignment(orm, day2.id, f.places.museum.id);
    await createRow(orm, AssignmentParticipants, { assignment: museum.id, user: f.friend.id });

    expect((await visits.forPlace(as(f.me.id), 'trip', f.places.museum.id)).visit_count).toBe(0);
    const forFriend = await visits.forPlace(as(f.friend.id), 'trip', f.places.museum.id);
    expect(forFriend.visit_count).toBe(1);
    expect(forFriend.visits[0]?.participants.map((p) => p.id)).toEqual([f.friend.id]);

    const cafe = await visits.forPlace(as(f.friend.id), 'trip', f.places.cafe.id);
    expect(cafe.visits[0]?.participants.map((p) => p.id)).toEqual([f.me.id, f.friend.id]);
  });

  it('PVSVC-003: several stops of a place on one day are one visit, at the earliest time', async () => {
    await makeDayAssignment(orm, f.day1.id, f.places.cafe.id, { assignment_time: '07:30' });
    await makeDayAssignment(orm, f.day1.id, f.places.cafe.id);
    const cafe = await visits.forPlace(as(f.me.id), 'trip', f.places.cafe.id);
    expect(cafe.visit_count).toBe(1);
    expect(cafe.visits[0]?.visited_time).toBe('07:30');
  });

  it('PVSVC-004: a saved place grouped with the trip place reads the same visits; a list alone gives none', async () => {
    expect((await visits.forPlace(as(f.me.id), 'list', f.saved.savedCafe.id)).visit_count).toBe(1);
    expect((await visits.forPlace(as(f.me.id), 'list', f.saved.pantheon.id)).visit_count).toBe(0);
    expect(await refusal(visits.forPlace(as(f.me.id), 'trip', f.places.hidden.id))).toEqual({
      status: 404,
      message: 'Place not found',
    });
  });

  it('PVSVC-005: an own place gathering trip places of two trips counts each day once', async () => {
    const again = await makeTrip(orm, f.me.id, { title: 'Alps again' });
    const sameDay = await makeDay(orm, again.id, { date: '2026-07-01' });
    const laterDay = await makeDay(orm, again.id, { date: '2026-06-20' });
    const copy = await makePlace(orm, again.id, { name: 'Café Central (copy)' });
    await makeDayAssignment(orm, sameDay.id, copy.id);
    const own = await makeUserPlace(orm, f.me.id, { name: 'My café' });
    await linkUserPlace(orm, f.me.id, own.id, { place: f.places.cafe.id });
    await linkUserPlace(orm, f.me.id, own.id, { place: copy.id });

    let history = await visits.forPlace(as(f.me.id), 'trip', copy.id);
    expect(history.visit_count).toBe(1);
    expect(history.visits[0]?.trip.id).toBe(Math.min(f.alps.id, again.id));

    await makeDayAssignment(orm, laterDay.id, copy.id);
    history = await visits.forPlace(as(f.me.id), 'trip', f.places.cafe.id);
    expect(history.visits.map((v) => v.visited_on)).toEqual(['2026-07-01', '2026-06-20']);
    expect(await entryOf(f.me.id, `own:${own.id}`)).toMatchObject({ visit_count: 2, last_visit: '2026-07-01' });
  });

  it('PVSVC-006: losing access to a trip takes its visits with it', async () => {
    const day = await makeDay(orm, f.rome.id, { date: '2026-06-01' });
    await makeDayAssignment(orm, day.id, f.places.forum.id);
    expect((await visits.forPlace(as(f.me.id), 'trip', f.places.forum.id)).visit_count).toBe(1);
    expect((await visits.list(as(f.me.id), {})).total).toBe(2);

    await deleteRows(orm, TripMembers, { trip: f.rome.id, user: f.me.id });
    expect(await refusal(visits.forPlace(as(f.me.id), 'trip', f.places.forum.id))).toMatchObject({ status: 404 });
    expect((await visits.list(as(f.me.id), {})).total).toBe(1);
    expect((await visits.forPlace(as(f.friend.id), 'trip', f.places.forum.id)).visit_count).toBe(1);
  });
});

describe('visit counts of All places', () => {
  it('PVSVC-010: every entry carries its visit count and latest visit, read per reader', async () => {
    const { day2 } = await alpsDays();
    await makeDayAssignment(orm, day2.id, f.places.cafe.id);
    expect(await entryOf(f.me.id, `trip:${f.places.cafe.id}`)).toMatchObject({
      visit_count: 2,
      last_visit: TODAY,
    });
    expect(await entryOf(f.me.id, `trip:${f.places.hotel.id}`)).toMatchObject({ visit_count: 0, last_visit: null });
    const detail = await library.detail(as(f.me.id), 'list', f.saved.savedCafe.id);
    expect(detail.entry).toMatchObject({ visit_count: 2, last_visit: TODAY });
  });

  it('PVSVC-011: the clock decides what has come: the day before the trip nothing counts', async () => {
    vi.spyOn(t.get(PlaceVisitsClock), 'today').mockReturnValue('2026-06-30');
    expect(await entryOf(f.me.id, `trip:${f.places.cafe.id}`)).toMatchObject({ visit_count: 0, last_visit: null });
  });
});

describe('PlaceVisitsService.tripVisited', () => {
  it('PVSVC-020: names the trip places visited there or at the same place on another trip', async () => {
    expect(await visits.tripVisited(f.alps.id, as(f.me.id))).toEqual({
      place_ids: [f.places.cafe.id],
      places: [{ place_id: f.places.cafe.id, visit_count: 1, last_visit: '2026-07-01' }],
    });

    const next = await makeTrip(orm, f.me.id, { title: 'Next year' });
    const copy = await makePlace(orm, next.id, { name: 'Café again' });
    const own = await makeUserPlace(orm, f.me.id);
    await linkUserPlace(orm, f.me.id, own.id, { place: f.places.cafe.id });
    await linkUserPlace(orm, f.me.id, own.id, { place: copy.id });
    expect((await visits.tripVisited(next.id, as(f.me.id))).place_ids).toEqual([copy.id]);
  });

  it('PVSVC-021: empty for a trip without places or visits, not found for a trip out of reach', async () => {
    const empty = await makeTrip(orm, f.me.id, { title: 'Empty' });
    expect(await visits.tripVisited(empty.id, as(f.me.id))).toEqual({ place_ids: [], places: [] });
    expect(await visits.tripVisited(f.rome.id, as(f.me.id))).toEqual({ place_ids: [], places: [] });
    expect(await refusal(visits.tripVisited(f.elsewhere.id, as(f.me.id)))).toMatchObject({ status: 404 });
  });
});

describe('PlaceVisitsService.list', () => {
  it('PVSVC-030: the reader’s visits newest first, paged, of one trip or of all', async () => {
    const { day2 } = await alpsDays();
    await makeDayAssignment(orm, day2.id, f.places.museum.id, { assignment_time: '10:00' });
    await makeDayAssignment(orm, day2.id, f.places.hotel.id);
    const all = await visits.list(as(f.me.id), {});
    expect(all.total).toBe(3);
    expect(all.visits.map((v) => [v.visited_on, v.place_id])).toEqual([
      [TODAY, f.places.museum.id],
      [TODAY, f.places.hotel.id],
      ['2026-07-01', f.places.cafe.id],
    ]);
    const page = await visits.list(as(f.me.id), { limit: 1, offset: 1 });
    expect(page).toMatchObject({ total: 3, visits: [{ place_id: f.places.hotel.id }] });
    expect((await visits.list(as(f.me.id), { trip_id: f.rome.id })).total).toBe(0);
    expect((await visits.list(as(f.me.id), { trip_id: f.elsewhere.id })).total).toBe(0);
  });

  it('PVSVC-031: another reader sees only their own trips', async () => {
    const { user: other } = await makeUser(orm);
    expect(await visits.list(as(other.id), {})).toEqual({ visits: [], total: 0 });
  });
});

describe('PlaceMediaService', () => {
  it('PVSVC-040: the pictures of the entry and the trip files of its trip places, without any visit link', async () => {
    const media = t.get(PlaceMediaService);
    await updateRows(orm, Places, { id: f.places.cafe.id }, { image_url: '/uploads/places/cafe.jpg' });
    await updateRows(orm, CollectionPlaces, { id: f.saved.savedCafe.id }, { image_url: '/uploads/places/saved.jpg' });
    const linked = await makeTripFile(orm, f.alps.id, { original_name: 'Menu.pdf' });
    await linkFile(orm, linked.id, { place: f.places.cafe.id });
    const own = await makeTripFile(orm, f.alps.id, { original_name: 'Voucher.pdf', place: f.places.cafe.id });
    await makeTripFile(orm, f.alps.id, {
      original_name: 'Gone.pdf',
      place: f.places.cafe.id,
      deleted_at: '2026-07-01 10:00:00',
    });

    await setAddonEnabled(orm, 'documents', true);
    await setAddonEnabled(orm, 'journey', true);
    const shown = await media.media(as(f.me.id), 'list', f.saved.savedCafe.id);
    expect(shown.images.map((image) => image.image_url).sort()).toEqual([
      '/uploads/places/cafe.jpg',
      '/uploads/places/saved.jpg',
    ]);
    expect(shown.journey_photos).toEqual([]);
    expect(shown.files.map((file) => [file.file_id, file.original_name, file.url])).toEqual([
      [linked.id, 'Menu.pdf', `/api/trips/${f.alps.id}/files/${linked.id}/download`],
      [own.id, 'Voucher.pdf', `/api/trips/${f.alps.id}/files/${own.id}/download`],
    ]);
    for (const file of shown.files) expect(file).not.toHaveProperty('visit_ids');

    await setAddonEnabled(orm, 'documents', false);
    expect((await media.media(as(f.me.id), 'trip', f.places.cafe.id)).files).toEqual([]);
    await expect(media.media(as(f.me.id), 'trip', f.places.hidden.id)).rejects.toThrow('Place not found');
  });
});
