/**
 * PLC-21: the tags of "All places". A place carries the tags of the lists and
 * trips it is in, a list's labels on its saved place and a trip's tags on its
 * trip place, gathered on the entry by name; the list filters by those names,
 * and the detail names each origin's tags with every tag of that list or trip
 * and whether the user may change them there. Over the real repository on a
 * migrated test db; only the trip permission check is replaced, to deny
 * 'place_edit' to trip members.
 */
import { CollectionLabels } from '../../../../src/db/entities/CollectionLabels.entity';
import { PermissionsService } from '../../../../src/nest/permissions/permissions.service';
import { PlacesLibraryModule } from '../../../../src/nest/places-library/places-library.module';
import { PlacesLibraryService, type LibraryUser } from '../../../../src/nest/places-library/places-library.service';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { labelCollectionPlace } from '../../../helpers/factories/collections';
import { makeTag, tagPlace } from '../../../helpers/factories/places';
import { createRow } from '../../../helpers/factories/rows';
import { seedLibrary, type LibraryFixture } from '../../../helpers/places-library-fixture';
import { resetTestDb } from '../../../helpers/test-db';
import { createTestModule, type TestModule } from '../../../helpers/test-module';
import { createTestOrm, type TestOrm } from '../../../helpers/test-orm';
import { placesLibraryQuerySchema, type PlacesLibraryPageResponse, type PlacesLibraryQueryInput } from '@trek/shared';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;
let orm: TestOrm;
let library: PlacesLibraryService;
let f: LibraryFixture;
let tags: Awaited<ReturnType<typeof seedTags>>;

/**
 * On top of the library seed: the trip Alps owns View (on Café Central) and
 * Unused, the trip Rome owns Ancient (on Forum Romanum), the list Food has
 * its label Must (on the saved Café Central, from the seed) and Coffee (on
 * the saved Café Central and on Lunch spot), and the list Rome sights the
 * label view (on Pantheon), which differs from the trip's View only in case.
 */
async function seedTags(fixture: LibraryFixture) {
  const view = await makeTag(orm, fixture.me.id, { name: 'View', color: '#00aa00', trip: fixture.alps.id });
  const unused = await makeTag(orm, fixture.me.id, { name: 'Unused', color: '#999999', trip: fixture.alps.id });
  const ancient = await makeTag(orm, fixture.friend.id, { name: 'Ancient', color: '#aa0000', trip: fixture.rome.id });
  await tagPlace(orm, fixture.places.cafe.id, [view.id]);
  await tagPlace(orm, fixture.places.forum.id, [ancient.id]);
  const coffee = await createRow(orm, CollectionLabels, {
    collection: fixture.lists.food.id,
    name: 'Coffee',
    color: '#553311',
    sort_order: 1,
  });
  await labelCollectionPlace(orm, fixture.saved.savedCafe.id, coffee.id);
  await labelCollectionPlace(orm, fixture.saved.lunch.id, coffee.id);
  const sightsView = await createRow(orm, CollectionLabels, {
    collection: fixture.lists.sights.id,
    name: 'view',
    color: '#0000aa',
  });
  await labelCollectionPlace(orm, fixture.saved.pantheon.id, sightsView.id);
  // A trip and a list `me` cannot open: their tags never show.
  const secret = await makeTag(orm, fixture.stranger.id, { name: 'Secret', trip: fixture.elsewhere.id });
  await tagPlace(orm, fixture.places.hidden.id, [secret.id]);
  const secretLabel = await createRow(orm, CollectionLabels, { collection: fixture.lists.secrets.id, name: 'Secret' });
  await labelCollectionPlace(orm, fixture.saved.secret.id, secretLabel.id);
  return { view, unused, ancient, coffee, sightsView };
}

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
  tags = await seedTags(f);
});
afterAll(async () => {
  await orm.close();
  await t.close();
  db.close();
});

const as = (id: number): LibraryUser => ({ id, role: 'user' });
const keys = (page: PlacesLibraryPageResponse) => page.entries.map((entry) => entry.key);
/** A page as the route reads it: the query through its schema, a query string's spellings included. */
const page = (query: PlacesLibraryQueryInput) => library.list(as(f.me.id), placesLibraryQuerySchema.parse(query));

describe('PlacesLibraryService: the tags of an entry', () => {
  it('PLIBTAG-001: an entry carries the trip tags and list tags of its uses, a name once, sorted by name', async () => {
    const all = await page({ limit: 200 });
    const byKey = new Map(all.entries.map((entry) => [entry.key, entry.tags]));
    expect(byKey.get(`trip:${f.places.cafe.id}`)).toEqual([
      { name: 'Coffee', color: '#553311' },
      { name: 'Must', color: '#ff0000' },
      { name: 'View', color: '#00aa00' },
    ]);
    expect(byKey.get(`trip:${f.places.forum.id}`)).toEqual([{ name: 'Ancient', color: '#aa0000' }]);
    expect(byKey.get(`list:${f.saved.lunch.id}`)).toEqual([{ name: 'Coffee', color: '#553311' }]);
    expect(byKey.get(`list:${f.saved.pantheon.id}`)).toEqual([{ name: 'view', color: '#0000aa' }]);
    // A place without a tag carries none; a tag no place carries shows nowhere.
    expect(byKey.get(`trip:${f.places.hotel.id}`)).toEqual([]);
    expect(all.entries.flatMap((entry) => entry.tags ?? []).map((tag) => tag.name)).not.toContain('Unused');
    expect(all.entries.flatMap((entry) => entry.tags ?? []).map((tag) => tag.name)).not.toContain('Secret');
  });

  it('PLIBTAG-002: one name of two cases is one tag, with the colour read first', async () => {
    await tagPlace(orm, f.places.museum.id, [tags.view.id]);
    const label = await createRow(orm, CollectionLabels, {
      collection: f.lists.food.id,
      name: ' VIEW ',
      color: '#123456',
    });
    await labelCollectionPlace(orm, f.saved.savedMuseum.id, label.id);
    const answer = await library.detail(as(f.me.id), 'trip', f.places.museum.id);
    expect(answer.entry.tags).toEqual([{ name: 'View', color: '#00aa00' }]);
  });
});

describe('PlacesLibraryService: the tag filter', () => {
  it('PLIBTAG-010: keeps the entries carrying a tag of one of the names, case ignored, on either side', async () => {
    const coffee = await page({ tags: 'coffee' });
    expect(keys(coffee).sort()).toEqual([`list:${f.saved.lunch.id}`, `trip:${f.places.cafe.id}`].sort());
    expect(coffee.total).toBe(2);
    expect(coffee.counts).toEqual({ all: 2, trip: 1, list: 2 });
    // The trip's View and the list's view are one name, matched on a trip place and on a saved place.
    const view = await page({ tags: ['VIEW'] });
    expect(keys(view).sort()).toEqual([`list:${f.saved.pantheon.id}`, `trip:${f.places.cafe.id}`].sort());
    const either = await page({ tags: 'Ancient,Must' });
    expect(keys(either).sort()).toEqual([`trip:${f.places.cafe.id}`, `trip:${f.places.forum.id}`].sort());
  });

  it('PLIBTAG-011: goes with the other filters, and a tag on a use another filter leaves out still counts', async () => {
    // Café Central carries View on its trip place; the list tab still finds it by that tag.
    const listsOnly = await page({ tags: 'View', kind: 'list' });
    expect(keys(listsOnly).sort()).toEqual([`list:${f.saved.pantheon.id}`, `trip:${f.places.cafe.id}`].sort());
    expect(keys(await page({ tags: 'View', q: 'pantheon' }))).toEqual([`list:${f.saved.pantheon.id}`]);
    expect(keys(await page({ tags: 'Ancient', collection_id: f.lists.food.id }))).toEqual([]);
  });

  it('finds Unicode case variants on trip places and saved places', async () => {
    const tag = await makeTag(orm, f.me.id, { name: 'ÜBERBLICK', color: null });
    await tagPlace(orm, f.places.cafe.id, [tag.id]);
    const label = await createRow(orm, CollectionLabels, { collection: f.lists.food.id, name: 'überblick' });
    await labelCollectionPlace(orm, f.saved.savedCafe.id, label.id);
    await labelCollectionPlace(orm, f.saved.lunch.id, label.id);

    const result = await page({ tags: 'überblick' });
    expect(keys(result).sort()).toEqual([`list:${f.saved.lunch.id}`, `trip:${f.places.cafe.id}`].sort());
    expect(
      result.entries
        .find((entry) => entry.key === `trip:${f.places.cafe.id}`)
        ?.tags?.filter((item) => item.name.toLowerCase() === 'überblick'),
    ).toEqual([{ name: 'ÜBERBLICK', color: null }]);
  });

  it('PLIBTAG-012: a name no tag of the reachable lists and trips has matches nothing', async () => {
    expect((await page({ tags: 'Secret' })).total).toBe(0);
    expect((await page({ tags: 'Unused' })).total).toBe(0);
    expect((await page({ tags: 'nothing like it' })).entries).toEqual([]);
  });
});

describe('PlacesLibraryService: the tags in detail', () => {
  it('PLIBTAG-020: each origin names its tags, every tag of its list or trip, and whether the user may change them', async () => {
    const answer = await library.detail(as(f.me.id), 'trip', f.places.cafe.id);
    expect(answer.details).toEqual([
      expect.objectContaining({
        kind: 'trip',
        tags: [{ id: tags.view.id, name: 'View', color: '#00aa00' }],
        available_tags: [
          { id: tags.unused.id, name: 'Unused', color: '#999999' },
          { id: tags.view.id, name: 'View', color: '#00aa00' },
        ],
        can_edit_tags: true,
      }),
      expect.objectContaining({
        kind: 'list',
        labels: [
          { id: f.label.id, name: 'Must', color: '#ff0000' },
          { id: tags.coffee.id, name: 'Coffee', color: '#553311' },
        ],
        tags: [
          { id: f.label.id, name: 'Must', color: '#ff0000' },
          { id: tags.coffee.id, name: 'Coffee', color: '#553311' },
        ],
        available_tags: [
          { id: f.label.id, name: 'Must', color: '#ff0000' },
          { id: tags.coffee.id, name: 'Coffee', color: '#553311' },
        ],
        can_edit_tags: true,
      }),
    ]);
  });

  it('PLIBTAG-021: a member without place_edit and a viewer of a list read the tags but may not change them', async () => {
    const forum = await library.detail(as(f.me.id), 'trip', f.places.forum.id);
    expect(forum.details[0]).toMatchObject({
      kind: 'trip',
      tags: [{ id: tags.ancient.id, name: 'Ancient', color: '#aa0000' }],
      available_tags: [{ id: tags.ancient.id, name: 'Ancient', color: '#aa0000' }],
      can_edit_tags: false,
    });
    const pantheon = await library.detail(as(f.me.id), 'list', f.saved.pantheon.id);
    expect(pantheon.details[0]).toMatchObject({
      kind: 'list',
      tags: [{ id: tags.sightsView.id, name: 'view', color: '#0000aa' }],
      available_tags: [{ id: tags.sightsView.id, name: 'view', color: '#0000aa' }],
      can_edit_tags: false,
    });
  });

  it('PLIBTAG-022: the owner of the trip and the list may change them there', async () => {
    const forum = await library.detail(as(f.friend.id), 'trip', f.places.forum.id);
    expect(forum.details[0]).toMatchObject({ kind: 'trip', can_edit_tags: true });
    const pantheon = await library.detail(as(f.friend.id), 'list', f.saved.pantheon.id);
    expect(pantheon.details[0]).toMatchObject({ kind: 'list', can_edit_tags: true });
  });

  it('PLIBTAG-023: a place without tags names none, and still every tag its trip or list has', async () => {
    const hotel = await library.detail(as(f.me.id), 'trip', f.places.hotel.id);
    expect(hotel.entry.tags).toEqual([]);
    expect(hotel.details[0]).toMatchObject({ tags: [], can_edit_tags: true });
    expect((hotel.details[0] as { available_tags: unknown[] }).available_tags).toHaveLength(2);
  });

  it('PLIBTAG-024: an older personal tag on a trip place shows, is offered back and is found by the filter', async () => {
    const mine = await makeTag(orm, f.me.id, { name: 'Mine', color: '#222222' });
    await tagPlace(orm, f.places.hotel.id, [mine.id]);
    const hotel = await library.detail(as(f.me.id), 'trip', f.places.hotel.id);
    expect(hotel.entry.tags).toEqual([{ name: 'Mine', color: '#222222' }]);
    expect(hotel.details[0]).toMatchObject({
      tags: [{ id: mine.id, name: 'Mine', color: '#222222' }],
      available_tags: [
        { id: tags.unused.id, name: 'Unused', color: '#999999' },
        { id: tags.view.id, name: 'View', color: '#00aa00' },
        { id: mine.id, name: 'Mine', color: '#222222' },
      ],
    });
    expect(keys(await page({ tags: 'mine' }))).toEqual([`trip:${f.places.hotel.id}`]);
  });
});
