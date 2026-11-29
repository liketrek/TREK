/**
 * PlacesLibraryService (PLC-07/PLC-08) over the real repository on a migrated
 * test db: which places "All places" lists and which it leaves out, when a
 * saved place and a trip place are one entry, who may change what, the
 * filters, counts and pages, and one entry in detail. Only the trip
 * permission check is replaced, to deny 'place_edit' to trip members.
 */
import { Places } from '../../../../src/db/entities/Places.entity';
import { DomainError } from '../../../../src/nest/common/domain-error';
import { PermissionsService } from '../../../../src/nest/permissions/permissions.service';
import { PlacesLibraryModule } from '../../../../src/nest/places-library/places-library.module';
import { PlacesLibraryService, type LibraryUser } from '../../../../src/nest/places-library/places-library.service';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { updateRows } from '../../../helpers/factories/rows';
import { oneByOne } from '../../../helpers/one-by-one';
import {
  cafeTie,
  expectedKeysByName,
  museumTie,
  seedLibrary,
  type LibraryFixture,
} from '../../../helpers/places-library-fixture';
import { resetTestDb } from '../../../helpers/test-db';
import { createTestModule, type TestModule } from '../../../helpers/test-module';
import { createTestOrm, type TestOrm } from '../../../helpers/test-orm';
import type { PlacesLibraryEntry, PlacesLibraryPageResponse, PlacesLibraryQuery } from '@trek/shared';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;
let orm: TestOrm;
let library: PlacesLibraryService;
let f: LibraryFixture;

beforeAll(async () => {
  t = await createTestModule({ db, imports: [PlacesLibraryModule] });
  library = t.get(PlacesLibraryService);
  orm = await createTestOrm(db);
});
beforeEach(async () => {
  resetTestDb(db);
  orm.clear();
  vi.restoreAllMocks();
  // A trip's owner may edit its places, a member may not.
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
const keys = (page: PlacesLibraryPageResponse) => page.entries.map((entry) => entry.key);
const entry = (page: PlacesLibraryPageResponse, key: string): PlacesLibraryEntry => {
  const found = page.entries.find((candidate) => candidate.key === key);
  if (!found) throw new Error(`no entry ${key}`);
  return found;
};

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

describe('PlacesLibraryService.list', () => {
  it('PLIB-001: lists the normal places of every trip and the saved places of every list, nothing else', async () => {
    const page = await library.list(as(f.me.id), {});
    expect(keys(page)).toEqual(expectedKeysByName(f));
    const listed = new Set(keys(page));
    for (const left of [f.places.ridge, f.places.track, f.places.pump, f.places.hidden]) {
      expect(listed.has(`trip:${left.id}`)).toBe(false);
    }
    expect(listed.has(`list:${f.saved.secret.id}`)).toBe(false);
    expect(page).toMatchObject({ total: 10, counts: { all: 10, trip: 5, list: 7 }, next_cursor: null });
  });

  it('PLIB-002: groups a saved place with the trip place it came from only when the two agree', async () => {
    const page = await library.list(as(f.me.id), {});
    const cafe = entry(page, `trip:${f.places.cafe.id}`);
    expect(cafe).toMatchObject({
      name: 'Café Central',
      address: 'Herrengasse 14, Wien',
      lat: 48.2104,
      lng: 16.3655,
    });
    expect(cafe.origins).toEqual([
      expect.objectContaining({
        kind: 'trip',
        trip_id: f.alps.id,
        trip_title: 'Alps',
        trip_start: '2026-07-01',
        trip_end: '2026-07-03',
        place_id: f.places.cafe.id,
        can_edit: true,
        read_only: false,
        linked: false,
        trip_cover: null,
      }),
      expect.objectContaining({
        kind: 'list',
        collection_id: f.lists.food.id,
        collection_name: 'Food',
        collection_place_id: f.saved.savedCafe.id,
        status: 'want',
        can_edit: true,
        linked: false,
      }),
    ]);
    // A list origin carries the list's own colour and symbol for its card.
    expect(cafe.origins[1]).toHaveProperty('collection_icon');
    // The provider id alone is enough, whatever the copy is called.
    expect(entry(page, `trip:${f.places.museum.id}`).origins.map((origin) => origin.kind)).toEqual(['trip', 'list']);
    // A renamed copy, one with another provider id, one without a source and one from a trip out of reach stay apart.
    for (const apart of [f.saved.lunch, f.saved.conflicting, f.saved.namesake, f.saved.hiddenCopy]) {
      expect(entry(page, `list:${apart.id}`).origins).toHaveLength(1);
    }
  });

  it('PLIB-003: says what the user may change: a viewer of a list and a member without place_edit read only', async () => {
    const page = await library.list(as(f.me.id), {});
    expect(entry(page, `list:${f.saved.pantheon.id}`).origins).toEqual([
      expect.objectContaining({ kind: 'list', collection_name: 'Rome sights', status: 'visited', can_edit: false }),
    ]);
    expect(entry(page, `trip:${f.places.forum.id}`).origins).toEqual([
      expect.objectContaining({ kind: 'trip', trip_title: 'Rome', can_edit: false, read_only: true }),
    ]);
  });

  it('PLIB-004: reads nothing of another user, and a stranger’s copy never groups with a trip out of reach', async () => {
    const page = await library.list(as(f.stranger.id), {});
    expect(keys(page).sort()).toEqual([`list:${f.saved.secret.id}`, `trip:${f.places.hidden.id}`].sort());
    expect(entry(page, `list:${f.saved.secret.id}`).origins).toHaveLength(1);
  });

  it('PLIB-005: narrows by origin, list, trip, status, category and text, counting for the tabs apart', async () => {
    const by = async (query: PlacesLibraryQuery) => keys(await library.list(as(f.me.id), query));
    expect(await by({ kind: 'trip' })).toEqual([
      `trip:${f.places.cafe.id}`,
      `trip:${f.places.camp.id}`,
      `trip:${f.places.forum.id}`,
      `trip:${f.places.hotel.id}`,
      `trip:${f.places.museum.id}`,
    ]);
    // A grouped entry has a list origin, so it is one of the list's entries too.
    expect(await by({ collection_id: f.lists.food.id })).toEqual([
      ...cafeTie(f),
      `list:${f.saved.hiddenCopy.id}`,
      `list:${f.saved.lunch.id}`,
      ...museumTie(f),
    ]);
    expect(await by({ trip_id: f.rome.id })).toEqual([`trip:${f.places.forum.id}`]);
    expect(await by({ status: 'visited' })).toEqual([`list:${f.saved.pantheon.id}`]);
    expect(await by({ q: 'HERRENGASSE' })).toEqual([`trip:${f.places.cafe.id}`]);
    expect(await by({ q: '%' })).toEqual([]);
    // A list or trip out of reach answers like an empty one.
    expect(await by({ collection_id: f.lists.secrets.id })).toEqual([]);
    expect(await by({ trip_id: f.elsewhere.id })).toEqual([]);

    const narrowed = await library.list(as(f.me.id), { kind: 'trip', q: 'c' });
    expect(narrowed.total).toBe(narrowed.entries.length);
    expect(narrowed.counts.all).toBeGreaterThanOrEqual(narrowed.total);
  });

  it('PLIB-006: filters by category on either side', async () => {
    await updateRows(orm, Places, { id: f.places.forum.id }, { category: null });
    const all = await library.list(as(f.me.id), {});
    const category = entry(all, `trip:${f.places.cafe.id}`).category;
    expect(category).not.toBeNull();
    const page = await library.list(as(f.me.id), { category_id: category?.id });
    expect(keys(page)).not.toContain(`trip:${f.places.forum.id}`);
    expect(keys(page)).toContain(`trip:${f.places.cafe.id}`);
  });

  it('PLIB-007: refuses a list filter together with a trip filter', async () => {
    expect(await refusal(library.list(as(f.me.id), { kind: 'list', trip_id: f.alps.id }))).toEqual({
      status: 400,
      message: 'Filter by a trip or by a list, not both',
    });
    expect(await refusal(library.list(as(f.me.id), { status: 'want', kind: 'trip' }))).toMatchObject({ status: 400 });
  });

  it('PLIB-008: pages through every entry once, by name and by last change', async () => {
    const pageThrough = async (sort: 'name' | 'updated', cursor?: string, round = 0): Promise<string[]> => {
      const page = await library.list(as(f.me.id), { sort, limit: 3, ...(cursor ? { cursor } : {}) });
      if (!page.next_cursor || round >= 10) return keys(page);
      return [...keys(page), ...(await pageThrough(sort, page.next_cursor, round + 1))];
    };
    const seen = await oneByOne(['name', 'updated'] as const, (sort) => pageThrough(sort));
    for (const keysSeen of seen) {
      expect(keysSeen).toHaveLength(10);
      expect(new Set(keysSeen)).toEqual(new Set(expectedKeysByName(f)));
    }
  });

  it('PLIB-009: sorts by the last change, newest first', async () => {
    await updateRows(orm, Places, { id: f.places.forum.id }, { updated_at: '2030-01-01 00:00:00' });
    const page = await library.list(as(f.me.id), { sort: 'updated', limit: 1 });
    expect(keys(page)).toEqual([`trip:${f.places.forum.id}`]);
    expect(page.next_cursor).not.toBeNull();
  });

  it('PLIB-010: refuses a cursor it did not hand out, or one of the other sort', async () => {
    const page = await library.list(as(f.me.id), { limit: 2 });
    const invalid = { status: 400, message: 'Invalid cursor: pass the next_cursor of the page before' };
    expect(await refusal(library.list(as(f.me.id), { cursor: 'nonsense' }))).toEqual(invalid);
    expect(await refusal(library.list(as(f.me.id), { sort: 'updated', cursor: page.next_cursor ?? '' }))).toEqual(
      invalid,
    );
  });

  it('PLIB-011: ends a page early past maxChars, and the cursor goes on after its last entry', async () => {
    const first = await library.list(as(f.me.id), {}, { maxChars: 10 });
    expect(first.entries).toHaveLength(1);
    const second = await library.list(as(f.me.id), { cursor: first.next_cursor ?? '' });
    expect([...keys(first), ...keys(second)]).toEqual(expectedKeysByName(f));
  });
});

describe('PlacesLibraryService.detail', () => {
  it('PLIB-020: answers a trip place with what the trip and each list keep of it', async () => {
    const answer = await library.detail(as(f.me.id), 'trip', f.places.cafe.id);
    expect(answer.entry.key).toBe(`trip:${f.places.cafe.id}`);
    expect(answer.details).toEqual([
      expect.objectContaining({
        kind: 'trip',
        place_id: f.places.cafe.id,
        info: expect.objectContaining({ name: 'Café Central', description: 'A coffee house' }),
        notes: 'Book a table',
        rating: expect.objectContaining({ average: 3, count: 2, mine: 4 }),
        days: [{ day_id: f.day1.id, day_number: 1, date: '2026-07-01', title: null, time: '09:00', end_time: null }],
        has_accommodation: false,
        has_reservation: false,
      }),
      expect.objectContaining({
        kind: 'list',
        collection_place_id: f.saved.savedCafe.id,
        info: expect.objectContaining({ name: ' café central ' }),
        notes: 'Try the cake',
        labels: [{ id: f.label.id, name: 'Must', color: '#ff0000' }],
        rating: expect.objectContaining({ average: 5, count: 1, mine: 5 }),
      }),
    ]);
  });

  it('PLIB-021: opens the same entry from the saved place it groups', async () => {
    const answer = await library.detail(as(f.me.id), 'list', f.saved.savedCafe.id);
    expect(answer.entry.key).toBe(`trip:${f.places.cafe.id}`);
    expect(answer.details.map((detail) => detail.kind)).toEqual(['trip', 'list']);
  });

  it('PLIB-022: says whether a stay or a booking uses a trip place', async () => {
    const camp = await library.detail(as(f.me.id), 'trip', f.places.camp.id);
    expect(camp.details[0]).toMatchObject({ has_accommodation: true, has_reservation: false, days: [] });
    const hotel = await library.detail(as(f.me.id), 'trip', f.places.hotel.id);
    expect(hotel.details[0]).toMatchObject({ has_accommodation: false, has_reservation: true });
  });

  it('PLIB-023: a place of a trip or list out of reach, or one it leaves out, is not found', async () => {
    const notFound = { status: 404, message: 'Place not found' };
    expect(await refusal(library.detail(as(f.me.id), 'trip', f.places.hidden.id))).toEqual(notFound);
    expect(await refusal(library.detail(as(f.me.id), 'trip', f.places.ridge.id))).toEqual(notFound);
    expect(await refusal(library.detail(as(f.me.id), 'trip', f.places.pump.id))).toEqual(notFound);
    expect(await refusal(library.detail(as(f.me.id), 'list', f.saved.secret.id))).toEqual(notFound);
    expect(await refusal(library.detail(as(f.me.id), 'list', 999_999))).toEqual(notFound);
  });

  it('PLIB-024: a saved place apart from any trip place is an entry of its own', async () => {
    const answer = await library.detail(as(f.me.id), 'list', f.saved.pantheon.id);
    expect(answer.entry.key).toBe(`list:${f.saved.pantheon.id}`);
    expect(answer.details).toEqual([
      expect.objectContaining({
        kind: 'list',
        notes: null,
        labels: [],
        rating: { average: null, count: 0, mine: null, votes: [] },
      }),
    ]);
  });
});
