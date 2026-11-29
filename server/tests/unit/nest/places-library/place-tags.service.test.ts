/**
 * PlaceTagsService and the tag side of PlacesLibraryService (PLC-21) over the
 * real repositories on a migrated test db: personal tags on the entries of
 * "All places", who sees them, the tag filter and its counts, tags that
 * follow an entry through linking, merging and unlinking, the bulk change and
 * every refusal leaving nothing half written.
 */
import { PersonalPlaceTags } from '../../../../src/db/entities/PersonalPlaceTags.entity';
import { Tags } from '../../../../src/db/entities/Tags.entity';
import { DomainError } from '../../../../src/nest/common/domain-error';
import { PermissionsService } from '../../../../src/nest/permissions/permissions.service';
import { PlaceIdentitiesService } from '../../../../src/nest/places-library/place-identities.service';
import { PlaceTagsService } from '../../../../src/nest/places-library/place-tags.service';
import { PlacesLibraryModule } from '../../../../src/nest/places-library/places-library.module';
import { PlacesLibraryService, type LibraryUser } from '../../../../src/nest/places-library/places-library.service';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { makeTag } from '../../../helpers/factories/places';
import { countRows, deleteRows } from '../../../helpers/factories/rows';
import { seedLibrary, type LibraryFixture } from '../../../helpers/places-library-fixture';
import { resetTestDb } from '../../../helpers/test-db';
import { createTestModule, type TestModule } from '../../../helpers/test-module';
import { createTestOrm, type TestOrm } from '../../../helpers/test-orm';
import type { PlacesLibraryEntry, PlacesLibraryPageResponse } from '@trek/shared';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;
let orm: TestOrm;
let tags: PlaceTagsService;
let library: PlacesLibraryService;
let identities: PlaceIdentitiesService;
let f: LibraryFixture;
let wine: number;
let view: number;
let theirs: number;
let tripTag: number;

beforeAll(async () => {
  t = await createTestModule({ db, imports: [PlacesLibraryModule] });
  tags = t.get(PlaceTagsService);
  library = t.get(PlacesLibraryService);
  identities = t.get(PlaceIdentitiesService);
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
  wine = (await makeTag(orm, f.me.id, { name: 'Wine', color: '#aa0000' })).id;
  view = (await makeTag(orm, f.me.id, { name: 'View', color: null })).id;
  theirs = (await makeTag(orm, f.friend.id, { name: 'Wine' })).id;
  tripTag = (await makeTag(orm, f.me.id, { name: 'Trip only', trip: f.alps.id })).id;
});
afterAll(async () => {
  await orm.close();
  await t.close();
  db.close();
});

const as = (id: number): LibraryUser => ({ id, role: 'user' });
const keys = (page: PlacesLibraryPageResponse) => page.entries.map((entry) => entry.key);
const tagNames = (entry: PlacesLibraryEntry | null | undefined) => (entry?.tags ?? []).map((tag) => tag.name);
const entryOf = (page: PlacesLibraryPageResponse, key: string) => page.entries.find((entry) => entry.key === key);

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

describe('PlaceTagsService.setForEntry', () => {
  it('PTAG-001: tags an entry, shows the tags by name in the list and the detail, and replaces them', async () => {
    const cafe = `trip:${f.places.cafe.id}`;
    const set = await tags.setForEntry(as(f.me.id), { key: cafe, tag_ids: [wine, view, wine] });
    expect(set.entry?.key).toBe(cafe);
    expect(set.entry?.tags).toEqual([
      { id: view, name: 'View', color: null },
      { id: wine, name: 'Wine', color: '#aa0000' },
    ]);
    const page = await library.list(as(f.me.id), {});
    expect(tagNames(entryOf(page, cafe))).toEqual(['View', 'Wine']);
    expect(tagNames(entryOf(page, `trip:${f.places.museum.id}`))).toEqual([]);
    const detail = await library.detail(as(f.me.id), 'list', f.saved.savedCafe.id);
    expect(tagNames(detail.entry)).toEqual(['View', 'Wine']);

    const replaced = await tags.setForEntry(as(f.me.id), { key: cafe, tag_ids: [wine] });
    expect(tagNames(replaced.entry)).toEqual(['Wine']);
    const cleared = await tags.setForEntry(as(f.me.id), { key: cafe, tag_ids: [] });
    expect(cleared.entry?.tags).toEqual([]);
    expect(await countRows(orm, PersonalPlaceTags, {})).toBe(0);
  });

  it('PTAG-002: the tags are private: the trip owner sees none of a member tagging their place', async () => {
    const forum = `trip:${f.places.forum.id}`;
    await tags.setForEntry(as(f.me.id), { key: forum, tag_ids: [wine] });
    expect(tagNames(entryOf(await library.list(as(f.me.id), {}), forum))).toEqual(['Wine']);
    const friendsPage = await library.list(as(f.friend.id), {});
    expect(entryOf(friendsPage, forum)?.tags).toEqual([]);
    expect(keys(await library.list(as(f.friend.id), { tag_ids: [wine] }))).toEqual([]);
  });

  it('PTAG-003: refuses tags that are not the user’s personal ones and entries out of reach', async () => {
    const cafe = `trip:${f.places.cafe.id}`;
    for (const tagId of [theirs, tripTag, 999999]) {
      expect(await refusal(tags.setForEntry(as(f.me.id), { key: cafe, tag_ids: [wine, tagId] }))).toEqual({
        status: 404,
        message: 'Tag not found',
      });
    }
    for (const key of [`list:${f.saved.secret.id}`, `trip:${f.places.hidden.id}`, 'own:999', 'nonsense']) {
      expect(await refusal(tags.setForEntry(as(f.me.id), { key, tag_ids: [wine] }))).toEqual({
        status: 404,
        message: 'Place not found',
      });
    }
    expect(await countRows(orm, PersonalPlaceTags, {})).toBe(0);
  });
});

describe('PlacesLibraryService.list with tag_ids', () => {
  it('PTAG-004: matches entries with any of the tags, with every other filter and in the counts', async () => {
    await tags.setForEntry(as(f.me.id), { key: `trip:${f.places.cafe.id}`, tag_ids: [wine] });
    await tags.setForEntry(as(f.me.id), { key: `list:${f.saved.pantheon.id}`, tag_ids: [view] });

    const wineOnly = await library.list(as(f.me.id), { tag_ids: [wine] });
    expect(keys(wineOnly)).toEqual([`trip:${f.places.cafe.id}`]);
    expect(wineOnly.counts).toEqual({ all: 1, trip: 1, list: 1 });
    expect(wineOnly.total).toBe(1);

    const either = await library.list(as(f.me.id), { tag_ids: [wine, view] });
    expect(new Set(keys(either))).toEqual(new Set([`trip:${f.places.cafe.id}`, `list:${f.saved.pantheon.id}`]));
    expect(either.counts).toEqual({ all: 2, trip: 1, list: 2 });

    // The café's saved copy stands for the trip place's entry, so a list filter still finds it.
    expect(keys(await library.list(as(f.me.id), { tag_ids: [wine], kind: 'list' }))).toEqual([
      `trip:${f.places.cafe.id}`,
    ]);
    expect(keys(await library.list(as(f.me.id), { tag_ids: [view], kind: 'trip' }))).toEqual([]);
    expect(keys(await library.list(as(f.me.id), { tag_ids: [wine, view], q: 'panth' }))).toEqual([
      `list:${f.saved.pantheon.id}`,
    ]);
    expect(keys(await library.list(as(f.me.id), { tag_ids: [wine], status: 'want' }))).toEqual([
      `trip:${f.places.cafe.id}`,
    ]);
    const sorted = await library.list(as(f.me.id), { tag_ids: [wine, view], sort: 'updated', limit: 1 });
    expect(sorted.entries).toHaveLength(1);
    expect(sorted.next_cursor).not.toBeNull();
  });

  it('PTAG-005: a tag of someone else or of a trip matches nothing', async () => {
    await tags.setForEntry(as(f.me.id), { key: `trip:${f.places.cafe.id}`, tag_ids: [wine] });
    expect(keys(await library.list(as(f.me.id), { tag_ids: [theirs, tripTag] }))).toEqual([]);
    expect((await library.list(as(f.me.id), { tag_ids: [theirs] })).counts).toEqual({ all: 0, trip: 0, list: 0 });
  });
});

describe('tags through linking, merging and unlinking', () => {
  it('PTAG-006: a tag on a use shows on the own place it joins and comes off it everywhere', async () => {
    const pantheon = `list:${f.saved.pantheon.id}`;
    await tags.setForEntry(as(f.me.id), { key: pantheon, tag_ids: [view] });
    const linked = await identities.link(as(f.me.id), {
      uses: [
        { kind: 'trip', id: f.places.forum.id },
        { kind: 'list', id: f.saved.pantheon.id },
      ],
    });
    const own = linked.entry?.key ?? '';
    expect(own).toMatch(/^own:/);
    expect(tagNames(linked.entry)).toEqual(['View']);
    expect(keys(await library.list(as(f.me.id), { tag_ids: [view] }))).toEqual([own]);

    const set = await tags.setForEntry(as(f.me.id), { key: own, tag_ids: [wine] });
    expect(tagNames(set.entry)).toEqual(['Wine']);
    const unlinked = await identities.unlink(as(f.me.id), { kind: 'list', id: f.saved.pantheon.id });
    expect(unlinked.entry?.key).toBe(pantheon);
    expect(unlinked.entry?.tags).toEqual([]);
    expect(tagNames(entryOf(await library.list(as(f.me.id), {}), own))).toEqual(['Wine']);
  });

  it('PTAG-007: the tags of an own place merged into another show on the merged entry', async () => {
    const linked = await identities.link(as(f.me.id), { uses: [{ kind: 'trip', id: f.places.forum.id }] });
    const own = linked.entry?.key ?? '';
    await tags.setForEntry(as(f.me.id), { key: own, tag_ids: [wine] });
    const merged = await identities.merge(as(f.me.id), `list:${f.saved.pantheon.id}`, own);
    expect(tagNames(merged.entry)).toEqual(['Wine']);
    expect(keys(await library.list(as(f.me.id), { tag_ids: [wine] }))).toEqual([merged.entry?.key]);
    const off = await tags.bulk(as(f.me.id), { keys: [merged.entry?.key ?? ''], remove: [wine] });
    expect(off.entries[0]?.tags).toEqual([]);
    expect(await countRows(orm, PersonalPlaceTags, {})).toBe(0);
  });
});

describe('PlaceTagsService.bulk', () => {
  it('PTAG-008: puts tags on several entries and takes others off, answering them in order', async () => {
    const cafe = `trip:${f.places.cafe.id}`;
    const lunch = `list:${f.saved.lunch.id}`;
    await tags.setForEntry(as(f.me.id), { key: cafe, tag_ids: [view] });
    const done = await tags.bulk(as(f.me.id), { keys: [lunch, cafe, lunch], add: [wine], remove: [view] });
    expect(done.entries.map((entry) => entry.key)).toEqual([lunch, cafe]);
    expect(done.entries.map(tagNames)).toEqual([['Wine'], ['Wine']]);
    const again = await tags.bulk(as(f.me.id), { keys: [cafe], add: [wine] });
    expect(tagNames(again.entries[0])).toEqual(['Wine']);
    expect(await countRows(orm, PersonalPlaceTags, {})).toBe(2);
  });

  it('PTAG-009: refuses the whole change for one bad key or tag, and a change that says nothing', async () => {
    const cafe = `trip:${f.places.cafe.id}`;
    expect(await refusal(tags.bulk(as(f.me.id), { keys: [cafe, `list:${f.saved.secret.id}`], add: [wine] }))).toEqual({
      status: 404,
      message: 'Place not found',
    });
    expect(await refusal(tags.bulk(as(f.me.id), { keys: [cafe, 'trip:x'], add: [wine] }))).toEqual({
      status: 404,
      message: 'Place not found',
    });
    expect(await refusal(tags.bulk(as(f.me.id), { keys: [cafe], add: [wine], remove: [theirs] }))).toEqual({
      status: 404,
      message: 'Tag not found',
    });
    expect(await refusal(tags.bulk(as(f.me.id), { keys: [cafe] }))).toEqual({
      status: 400,
      message: 'Name tags to add or to remove',
    });
    expect(await refusal(tags.bulk(as(f.me.id), { keys: [cafe], add: [wine], remove: [wine] }))).toEqual({
      status: 400,
      message: 'A tag cannot be added and removed at once',
    });
    expect(await countRows(orm, PersonalPlaceTags, {})).toBe(0);
  });

  it('PTAG-010: a deleted tag comes off every entry with it', async () => {
    await tags.bulk(as(f.me.id), {
      keys: [`trip:${f.places.cafe.id}`, `list:${f.saved.pantheon.id}`],
      add: [wine, view],
    });
    await deleteRows(orm, Tags, { id: wine });
    expect(await countRows(orm, PersonalPlaceTags, {})).toBe(2);
    const page = await library.list(as(f.me.id), {});
    expect(tagNames(entryOf(page, `trip:${f.places.cafe.id}`))).toEqual(['View']);
  });
});
