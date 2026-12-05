/**
 * PlaceIdentitiesService and PlaceDuplicatesService (D5/D6, PLC-13) over the
 * real repositories on a migrated test db: putting uses together as an own
 * place, taking one out, what is left once a trip or list is out of reach,
 * merging two entries and undoing it, the duplicate suggestions and turning
 * one down. Only the trip permission check is replaced, as in the library
 * suite. No trip place and no saved place may change along the way.
 */
import { CollectionPlaces } from '../../../../src/db/entities/CollectionPlaces.entity';
import { Places } from '../../../../src/db/entities/Places.entity';
import { TripMembers } from '../../../../src/db/entities/TripMembers.entity';
import { Trips } from '../../../../src/db/entities/Trips.entity';
import { UserPlaceLinks } from '../../../../src/db/entities/UserPlaceLinks.entity';
import { UserPlaceMergeDismissals } from '../../../../src/db/entities/UserPlaceMergeDismissals.entity';
import { UserPlaceMerges } from '../../../../src/db/entities/UserPlaceMerges.entity';
import { UserPlaces } from '../../../../src/db/entities/UserPlaces.entity';
import { DomainError } from '../../../../src/nest/common/domain-error';
import { PermissionsService } from '../../../../src/nest/permissions/permissions.service';
import { PlaceDuplicatesService } from '../../../../src/nest/places-library/place-duplicates.service';
import { PlaceIdentitiesService } from '../../../../src/nest/places-library/place-identities.service';
import { PlacesLibraryModule } from '../../../../src/nest/places-library/places-library.module';
import { PlacesLibraryService, type LibraryUser } from '../../../../src/nest/places-library/places-library.service';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { countRows, deleteRows, findRows, updateRows } from '../../../helpers/factories/rows';
import { linkUserPlace, makeUserPlace } from '../../../helpers/factories/user-places';
import { seedLibrary, type LibraryFixture } from '../../../helpers/places-library-fixture';
import { resetTestDb } from '../../../helpers/test-db';
import { createTestModule, type TestModule } from '../../../helpers/test-module';
import { createTestOrm, type TestOrm } from '../../../helpers/test-orm';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;
let orm: TestOrm;
let identities: PlaceIdentitiesService;
let duplicates: PlaceDuplicatesService;
let library: PlacesLibraryService;
let f: LibraryFixture;

beforeAll(async () => {
  t = await createTestModule({ db, imports: [PlacesLibraryModule] });
  identities = t.get(PlaceIdentitiesService);
  duplicates = t.get(PlaceDuplicatesService);
  library = t.get(PlacesLibraryService);
  orm = await createTestOrm(db);
});
beforeEach(async () => {
  resetTestDb(db);
  orm.clear();
  vi.restoreAllMocks();
  vi.spyOn(t.get(PermissionsService), 'checkPermission').mockImplementation(
    async (_action, _role, tripOwner, userId) => tripOwner === userId,
  );
  f = await seedLibrary(orm);
});
afterAll(async () => {
  await orm.close();
  await t.close();
  db.close();
});

const as = (id: number): LibraryUser => ({ id, role: 'user' });
const keysOf = async (userId: number) => (await library.list(as(userId), {})).entries.map((entry) => entry.key);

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

/** The trip places and saved places as they are, to prove nothing of them changed. */
async function sharedRows() {
  const places = await findRows(orm, Places, {}, { id: 'asc' });
  const saved = await findRows(orm, CollectionPlaces, {}, { id: 'asc' });
  return JSON.stringify([
    places.map((p) => [p.id, p.name, p.lat, p.lng, p.updated_at]),
    saved.map((s) => [s.id, s.name, s.lat, s.lng, s.updated_at]),
  ]);
}

describe('PlaceIdentitiesService.link and unlink', () => {
  it('PID-001: puts a trip place and a saved place together as one own place named after the first', async () => {
    const before = await sharedRows();
    const { entry } = await identities.link(as(f.me.id), {
      uses: [
        { kind: 'trip', id: f.places.forum.id },
        { kind: 'list', id: f.saved.pantheon.id },
      ],
    });
    expect(entry).toMatchObject({ name: 'Forum Romanum', lat: 41.8925, lng: 12.4853 });
    expect(entry?.key).toBe(`own:${entry?.identity_id}`);
    expect(entry?.origins.map((origin) => [origin.kind, origin.linked])).toEqual([
      ['trip', true],
      ['list', true],
    ]);
    const keys = await keysOf(f.me.id);
    expect(keys).toContain(entry?.key);
    expect(keys).not.toContain(`trip:${f.places.forum.id}`);
    expect(keys).not.toContain(`list:${f.saved.pantheon.id}`);
    expect(keys).toHaveLength(9);
    expect(await sharedRows()).toBe(before);
    // Only `me` sees it as one place; the friend's view stays as it was.
    expect(await keysOf(f.friend.id)).toContain(`trip:${f.places.forum.id}`);
  });

  it('PID-002: refuses a use out of reach or an own place of someone else, and writes nothing', async () => {
    const notFound = { status: 404, message: 'Place not found' };
    expect(await refusal(identities.link(as(f.me.id), { uses: [{ kind: 'trip', id: f.places.hidden.id }] }))).toEqual(
      notFound,
    );
    expect(await refusal(identities.link(as(f.me.id), { uses: [{ kind: 'list', id: f.saved.secret.id }] }))).toEqual(
      notFound,
    );
    const theirs = await makeUserPlace(orm, f.stranger.id);
    expect(
      await refusal(
        identities.link(as(f.me.id), { uses: [{ kind: 'trip', id: f.places.cafe.id }], identity_id: theirs.id }),
      ),
    ).toEqual(notFound);
    expect(await countRows(orm, UserPlaceLinks, {})).toBe(0);
    expect(await countRows(orm, UserPlaces, { user: f.me.id })).toBe(0);
  });

  it('PID-003: joins an existing own place, and one left empty by the move goes', async () => {
    const first = await identities.link(as(f.me.id), { uses: [{ kind: 'trip', id: f.places.forum.id }] });
    const second = await identities.link(as(f.me.id), { uses: [{ kind: 'list', id: f.saved.pantheon.id }] });
    const joined = await identities.link(as(f.me.id), {
      uses: [{ kind: 'list', id: f.saved.pantheon.id }],
      identity_id: first.entry?.identity_id ?? 0,
    });
    expect(joined.entry?.origins).toHaveLength(2);
    expect(await countRows(orm, UserPlaces, { id: second.entry?.identity_id ?? 0 })).toBe(0);
  });

  it('PID-004: takes one use out again; the last one out removes the own place', async () => {
    const { entry } = await identities.link(as(f.me.id), {
      uses: [
        { kind: 'trip', id: f.places.forum.id },
        { kind: 'list', id: f.saved.pantheon.id },
      ],
    });
    const out = await identities.unlink(as(f.me.id), { kind: 'list', id: f.saved.pantheon.id });
    expect(out.entry?.key).toBe(`list:${f.saved.pantheon.id}`);
    expect(await refusal(identities.unlink(as(f.me.id), { kind: 'list', id: f.saved.pantheon.id }))).toEqual({
      status: 404,
      message: 'This place is not part of one of your own places',
    });
    expect(await refusal(identities.unlink(as(f.me.id), { kind: 'trip', id: f.places.hidden.id }))).toMatchObject({
      status: 404,
    });
    const last = await identities.unlink(as(f.me.id), { kind: 'trip', id: f.places.forum.id });
    expect(last.entry?.key).toBe(`trip:${f.places.forum.id}`);
    expect(await countRows(orm, UserPlaces, { id: entry?.identity_id ?? 0 })).toBe(0);
  });

  it('PID-005: an own place shows only the uses still in reach, none once all are gone, and the sweep removes it', async () => {
    const { entry } = await identities.link(as(f.me.id), {
      uses: [
        { kind: 'trip', id: f.places.forum.id },
        { kind: 'list', id: f.saved.pantheon.id },
      ],
    });
    await deleteRows(orm, TripMembers, { trip: f.rome.id, user: f.me.id });
    const page = await library.list(as(f.me.id), {});
    const own = page.entries.find((candidate) => candidate.key === entry?.key);
    expect(own?.origins.map((origin) => origin.kind)).toEqual(['list']);

    const alone = await identities.link(as(f.me.id), { uses: [{ kind: 'trip', id: f.places.cafe.id }] });
    await deleteRows(orm, Trips, { id: f.alps.id });
    expect(await keysOf(f.me.id)).not.toContain(alone.entry?.key);
    expect(await identities.pruneAll()).toBe(1);
    expect(await countRows(orm, UserPlaces, { id: alone.entry?.identity_id ?? 0 })).toBe(0);
    expect(await countRows(orm, UserPlaces, { id: entry?.identity_id ?? 0 })).toBe(1);
  });

  it('PID-006: takes a use out of an own place also once its trip is out of reach', async () => {
    const { entry } = await identities.link(as(f.me.id), {
      uses: [
        { kind: 'trip', id: f.places.forum.id },
        { kind: 'list', id: f.saved.pantheon.id },
      ],
    });
    await deleteRows(orm, TripMembers, { trip: f.rome.id, user: f.me.id });
    expect(await identities.unlink(as(f.me.id), { kind: 'trip', id: f.places.forum.id })).toEqual({ entry: null });
    expect(await countRows(orm, UserPlaceLinks, { place: f.places.forum.id })).toBe(0);
    // What is left holds only uses in reach, so it can be merged again.
    const own = `own:${entry?.identity_id}`;
    const merged = await identities.merge(as(f.me.id), own, `trip:${f.places.cafe.id}`);
    expect(merged.entry?.key).toBe(own);
  });
});

describe('PlaceIdentitiesService.merge and undo', () => {
  it('PID-010: merges two entries into one own place with the leading name, and undoes it', async () => {
    const before = { rows: await sharedRows(), keys: await keysOf(f.me.id) };
    const cafeKey = `trip:${f.places.cafe.id}`;
    const conflictingKey = `list:${f.saved.conflicting.id}`;
    const merged = await identities.merge(as(f.me.id), cafeKey, conflictingKey);
    expect(merged.entry).toMatchObject({ name: 'Café Central', address: 'Herrengasse 14, Wien' });
    expect(
      merged.entry?.origins.map((origin) => (origin.kind === 'trip' ? origin.place_id : origin.collection_place_id)),
    ).toEqual([f.places.cafe.id, f.saved.savedCafe.id, f.saved.conflicting.id]);
    const keys = await keysOf(f.me.id);
    expect(keys).not.toContain(cafeKey);
    expect(keys).not.toContain(conflictingKey);
    expect(keys).toHaveLength(9);
    expect(await sharedRows()).toBe(before.rows);

    expect(await identities.undoMerge(as(f.me.id), merged.merge_id)).toEqual({ success: true });
    // Back as before: the same entries under their own keys, nothing the merge made left behind.
    expect(new Set(await keysOf(f.me.id))).toEqual(new Set(before.keys));
    expect(await countRows(orm, UserPlaceMerges, {})).toBe(0);
    expect(await countRows(orm, UserPlaces, {})).toBe(0);
    expect(await countRows(orm, UserPlaceLinks, {})).toBe(0);
    expect(await refusal(identities.undoMerge(as(f.me.id), merged.merge_id))).toEqual({
      status: 404,
      message: 'Merge not found',
    });
    expect(await sharedRows()).toBe(before.rows);
  });

  it('PID-011: refuses one entry twice, a key no entry has and a merge of someone else', async () => {
    const key = `trip:${f.places.cafe.id}`;
    expect(await refusal(identities.merge(as(f.me.id), key, key))).toEqual({
      status: 400,
      message: 'Pick two different places to merge',
    });
    expect(await refusal(identities.merge(as(f.me.id), key, `trip:${f.places.hidden.id}`))).toEqual({
      status: 404,
      message: 'Place not found',
    });
    expect(await refusal(identities.merge(as(f.me.id), key, 'nonsense'))).toMatchObject({ status: 404 });
    const merged = await identities.merge(as(f.me.id), key, `list:${f.saved.lunch.id}`);
    expect(await refusal(identities.undoMerge(as(f.friend.id), merged.merge_id))).toMatchObject({ status: 404 });
  });

  it('PID-013: undoing a merge into an own place keeps that place as it was', async () => {
    const { entry } = await identities.link(as(f.me.id), {
      uses: [
        { kind: 'trip', id: f.places.forum.id },
        { kind: 'list', id: f.saved.pantheon.id },
      ],
    });
    const own = `own:${entry?.identity_id}`;
    const merged = await identities.merge(as(f.me.id), own, `trip:${f.places.cafe.id}`);
    expect(merged.entry?.origins).toHaveLength(4);
    await identities.undoMerge(as(f.me.id), merged.merge_id);
    const keys = await keysOf(f.me.id);
    expect(keys).toContain(own);
    expect(keys).toContain(`trip:${f.places.cafe.id}`);
    expect(await countRows(orm, UserPlaces, {})).toBe(1);
    expect(await countRows(orm, UserPlaceLinks, { userPlace: entry?.identity_id ?? 0 })).toBe(2);
  });

  it('PID-014: a link moved on since the merge no longer counts for it, whatever id it got', async () => {
    const merged = await identities.merge(as(f.me.id), `trip:${f.places.cafe.id}`, `list:${f.saved.lunch.id}`);
    // Lunch spot moves to an own place of its own; its new link may get the id the old one had.
    const moved = await identities.link(as(f.me.id), { uses: [{ kind: 'list', id: f.saved.lunch.id }] });
    expect(await refusal(identities.undoMerge(as(f.me.id), merged.merge_id))).toEqual({
      status: 404,
      message: 'Merge not found',
    });
    const link = await findRows(orm, UserPlaceLinks, { collectionPlace: f.saved.lunch.id });
    expect(link.map((row) => row.user_place_id)).toEqual([moved.entry?.identity_id]);
  });

  it('PID-012: refuses while an own place still holds a use the user can no longer open', async () => {
    const own = await makeUserPlace(orm, f.me.id, { name: 'Mixed' });
    await linkUserPlace(orm, f.me.id, own.id, { collectionPlace: f.saved.namesake.id });
    await linkUserPlace(orm, f.me.id, own.id, { place: f.places.hidden.id });
    expect(await refusal(identities.merge(as(f.me.id), `own:${own.id}`, `trip:${f.places.museum.id}`))).toEqual({
      status: 403,
      message: 'One of these places holds a trip place or saved place you can no longer open',
    });
  });
});

describe('PlaceDuplicatesService', () => {
  it('PID-020: suggests the same name a few metres apart, says what differs, and pages', async () => {
    const page = await duplicates.list(as(f.me.id), {});
    const pairs = page.duplicates.map((pair) => new Set([pair.a.key, pair.b.key]));
    expect(pairs).toEqual(
      expect.arrayContaining([
        new Set([`trip:${f.places.cafe.id}`, `list:${f.saved.conflicting.id}`]),
        new Set([`trip:${f.places.museum.id}`, `list:${f.saved.namesake.id}`]),
      ]),
    );
    expect(page.duplicates).toHaveLength(2);
    const cafe = page.duplicates.find((pair) => [pair.a.key, pair.b.key].includes(`list:${f.saved.conflicting.id}`));
    expect(cafe).toMatchObject({ reasons: ['name_nearby'], can_merge: true });
    expect(cafe?.differing).toEqual(expect.arrayContaining(['address', 'google_place_id']));
    expect(cafe?.differing).not.toContain('name');

    const first = await duplicates.list(as(f.me.id), { limit: 1 });
    expect(first.duplicates).toHaveLength(1);
    const second = await duplicates.list(as(f.me.id), { cursor: first.next_cursor ?? '' });
    expect(second.duplicates).toHaveLength(1);
    expect(second.next_cursor).toBeNull();
    expect(await refusal(duplicates.list(as(f.me.id), { cursor: 'nonsense' }))).toMatchObject({ status: 400 });
  });

  it('PID-021: a turned-down pair does not come back; a shared provider id is a reason of its own', async () => {
    await identities.dismiss(f.me.id, `list:${f.saved.namesake.id}`, `trip:${f.places.museum.id}`);
    await identities.dismiss(f.me.id, `trip:${f.places.museum.id}`, `list:${f.saved.namesake.id}`);
    expect(await refusal(identities.dismiss(f.me.id, 'own:1', 'own:1'))).toMatchObject({ status: 400 });
    const page = await duplicates.list(as(f.me.id), {});
    expect(page.duplicates).toHaveLength(1);

    await updateRows(orm, CollectionPlaces, { id: f.saved.lunch.id }, { osm_id: 'node/1' });
    await updateRows(orm, Places, { id: f.places.forum.id }, { osm_id: 'node/1' });
    const shared = await duplicates.list(as(f.me.id), {});
    const byProvider = shared.duplicates.find((pair) => pair.reasons.includes('provider_id'));
    expect(new Set([byProvider?.a.key, byProvider?.b.key])).toEqual(
      new Set([`list:${f.saved.lunch.id}`, `trip:${f.places.forum.id}`]),
    );
    expect(byProvider?.differing).toEqual(expect.arrayContaining(['name', 'position']));
  });

  it('PID-023: a turned-down pair stays out once a side becomes an own place, and is kept by its uses', async () => {
    await identities.dismiss(f.me.id, `list:${f.saved.namesake.id}`, `trip:${f.places.museum.id}`);
    const own = await identities.link(as(f.me.id), { uses: [{ kind: 'list', id: f.saved.namesake.id }] });
    const page = await duplicates.list(as(f.me.id), {});
    expect(page.duplicates).toHaveLength(1);
    expect(page.duplicates.flatMap((pair) => [pair.a.key, pair.b.key])).not.toContain(own.entry?.key);
    // An own place and its own first use are one side, not a pair.
    expect(
      await refusal(identities.dismiss(f.me.id, own.entry?.key ?? '', `list:${f.saved.namesake.id}`)),
    ).toMatchObject({ status: 400 });

    const conflicting = await identities.link(as(f.me.id), { uses: [{ kind: 'list', id: f.saved.conflicting.id }] });
    await identities.dismiss(f.me.id, conflicting.entry?.key ?? '', `trip:${f.places.cafe.id}`);
    expect((await duplicates.list(as(f.me.id), {})).duplicates).toEqual([]);
    const kept = await findRows(orm, UserPlaceMergeDismissals, { user: f.me.id }, { id: 'asc' });
    expect(kept.map((row) => [row.key_a, row.key_b])).toEqual([
      [`list:${f.saved.namesake.id}`, `trip:${f.places.museum.id}`],
      [`list:${f.saved.conflicting.id}`, `trip:${f.places.cafe.id}`],
    ]);
    expect(await refusal(identities.dismiss(f.me.id, 'own:999999', `trip:${f.places.cafe.id}`))).toMatchObject({
      status: 404,
    });
  });

  it('PID-022: cannot be merged while one side holds a use out of reach', async () => {
    const own = await makeUserPlace(orm, f.me.id, { name: 'Museum', lat: 47.2681, lng: 11.3933 });
    await linkUserPlace(orm, f.me.id, own.id, { collectionPlace: f.saved.namesake.id });
    await linkUserPlace(orm, f.me.id, own.id, { place: f.places.hidden.id });
    const page = await duplicates.list(as(f.me.id), {});
    const museum = page.duplicates.find((pair) => [pair.a.key, pair.b.key].includes(`own:${own.id}`));
    expect(museum?.can_merge).toBe(false);
  });
});
