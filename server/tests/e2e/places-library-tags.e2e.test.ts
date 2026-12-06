/**
 * The tags of "All places" (PLC-21) through the real AddonGuard and
 * JwtAuthGuard against a migrated and seeded temp SQLite db, every answer
 * checked against its response contract: an entry carries the tags of its
 * lists and trips, the list filters by tag names in the query string, the
 * detail names each origin's tags with whether they may be changed there, a
 * list tag set through the saved place shows at once, and a copy into a trip
 * brings the list tags asked for along as tags of the trip.
 */
import { CollectionLabels } from '../../src/db/entities/CollectionLabels.entity';
import { Tags } from '../../src/db/entities/Tags.entity';
import { TrekExceptionFilter } from '../../src/nest/common/trek-exception.filter';
import { ZodValidationPipe } from '../../src/nest/common/zod-validation.pipe';
import { PlacesLibraryModule } from '../../src/nest/places-library/places-library.module';
import { RealtimeModule } from '../../src/nest/realtime/realtime.module';
import { RealtimeService } from '../../src/nest/realtime/realtime.service';
import { createSnapshotTestDb } from '../helpers/db-mock';
import { labelCollectionPlace } from '../helpers/factories/collections';
import { makeTag, tagPlace } from '../helpers/factories/places';
import { createRow, findRows } from '../helpers/factories/rows';
import { setAddonEnabled } from '../helpers/factories/settings';
import { FakeRealtimeService } from '../helpers/fake-realtime';
import { oneByOne } from '../helpers/one-by-one';
import { seedLibrary, type LibraryFixture } from '../helpers/places-library-fixture';
import { resetTestDb } from '../helpers/test-db';
import { createTestMikroOrmModule, createTestOrm, type TestOrm } from '../helpers/test-orm';
import { TestUnitOfWorkModule } from '../helpers/test-uow';
import { sessionCookie } from './harness';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { joinLibraryTagNames } from '@trek/shared';

import cookieParser from 'cookie-parser';
import type { Server } from 'http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/nest/audit/audit-log.logger', () => ({
  LOG_LEVEL: 'error',
  logInfo: vi.fn(),
  logDebug: vi.fn(),
  logError: vi.fn(),
  logWarn: vi.fn(),
}));

const db = createSnapshotTestDb();
const COLLECTIONS = '/api/addons/collections';
const LIBRARY = `${COLLECTIONS}/library/places`;

let app: INestApplication;
let server: Server;
let orm: TestOrm;
let f: LibraryFixture;
let view: number;
let coffee: number;

const as = (userId: number) => ({ Cookie: sessionCookie(userId) });
const keysOf = (body: { entries: { key: string }[] }) => body.entries.map((entry) => entry.key).sort();

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [
      await TestUnitOfWorkModule.forRoot(db),
      await createTestMikroOrmModule(db),
      RealtimeModule,
      PlacesLibraryModule,
    ],
  })
    .overrideProvider(RealtimeService)
    .useValue(new FakeRealtimeService())
    .compile();
  app = moduleRef.createNestApplication();
  app.use(cookieParser());
  app.useGlobalPipes(new ZodValidationPipe());
  app.useGlobalFilters(new TrekExceptionFilter());
  await app.init();
  server = app.getHttpServer() as Server;
  orm = await createTestOrm(db);
});
beforeEach(async () => {
  resetTestDb(db);
  orm.clear();
  f = await seedLibrary(orm);
  await setAddonEnabled(orm, 'collections', true);
  // The trip Alps tags Café Central "View"; the list Food has "Food, drinks" on Lunch spot.
  view = (await makeTag(orm, f.me.id, { name: 'View', color: '#00aa00', trip: f.alps.id })).id;
  await tagPlace(orm, f.places.cafe.id, [view]);
  coffee = (
    await createRow(orm, CollectionLabels, { collection: f.lists.food.id, name: 'Food, drinks', sort_order: 1 })
  ).id;
  await labelCollectionPlace(orm, f.saved.lunch.id, coffee);
});
afterAll(async () => {
  await app.close();
  await orm.close();
  db.close();
});

describe('All places tags e2e (real guards + temp SQLite)', () => {
  it('carries the tags of the lists and trips and filters by their names in the query string', async () => {
    const cafe = `trip:${f.places.cafe.id}`;
    const lunch = `list:${f.saved.lunch.id}`;
    const all = await request(server).get(LIBRARY).query({ limit: 200 }).set(as(f.me.id));
    expect(all.status).toBe(200);
    const byKey = new Map(
      (all.body.entries as { key: string; tags: unknown }[]).map((entry) => [entry.key, entry.tags]),
    );
    expect(byKey.get(cafe)).toEqual([
      { name: 'Must', color: '#ff0000' },
      { name: 'View', color: '#00aa00' },
    ]);
    expect(byKey.get(lunch)).toEqual([{ name: 'Food, drinks', color: '#6366f1' }]);

    const view = await request(server).get(LIBRARY).query({ tags: 'view' }).set(as(f.me.id));
    expect(view.status).toBe(200);
    expect(keysOf(view.body)).toEqual([cafe]);
    // A comma inside a name travels escaped, and two names find either.
    const joined = joinLibraryTagNames(['food, DRINKS', 'View']);
    const either = await request(server).get(LIBRARY).query({ tags: joined }).set(as(f.me.id));
    expect(either.status).toBe(200);
    expect(keysOf(either.body)).toEqual([cafe, lunch].sort());
    expect(either.body.counts).toEqual({ all: 2, trip: 1, list: 2 });
    // Nobody else reads the tags of a trip and a list they cannot open.
    const stranger = await request(server).get(LIBRARY).query({ tags: 'View' }).set(as(f.stranger.id));
    expect(stranger.body.total).toBe(0);
  });

  it('matches Unicode case variants from trips and lists', async () => {
    const tag = await makeTag(orm, f.me.id, { name: 'ÜBERBLICK', trip: f.alps.id });
    await tagPlace(orm, f.places.cafe.id, [tag.id]);
    const label = await createRow(orm, CollectionLabels, { collection: f.lists.food.id, name: 'überblick' });
    await labelCollectionPlace(orm, f.saved.lunch.id, label.id);

    const responses = await oneByOne(['überblick', 'ÜBERBLICK'], (tags) =>
      request(server).get(LIBRARY).query({ tags }).set(as(f.me.id)),
    );
    for (const response of responses) {
      expect(response.status).toBe(200);
      expect(keysOf(response.body)).toEqual([`list:${f.saved.lunch.id}`, `trip:${f.places.cafe.id}`]);
    }
  });

  it('refuses the old id filter, an empty one and too many names', async () => {
    const many = Array.from({ length: 51 }, (_, i) => `t${i}`).join(',');
    const bad = await oneByOne([{ tag_ids: '3' }, { tags: '' }, { tags: ',, ' }, { tags: many }], (query) =>
      request(server).get(LIBRARY).query(query).set(as(f.me.id)),
    );
    expect(bad.map((res) => res.status)).toEqual([400, 400, 400, 400]);
  });

  it('names each origin’s tags in detail, and a list tag set on the saved place shows at once', async () => {
    const detail = await request(server).get(`${LIBRARY}/trip/${f.places.cafe.id}`).set(as(f.me.id));
    expect(detail.status).toBe(200);
    const [trip, list] = detail.body.details;
    expect(trip).toMatchObject({
      kind: 'trip',
      tags: [{ id: view, name: 'View', color: '#00aa00' }],
      available_tags: [{ id: view, name: 'View', color: '#00aa00' }],
      can_edit_tags: true,
    });
    expect(list).toMatchObject({
      kind: 'list',
      tags: [{ id: f.label.id, name: 'Must', color: '#ff0000' }],
      available_tags: [
        { id: f.label.id, name: 'Must', color: '#ff0000' },
        { id: coffee, name: 'Food, drinks', color: '#6366f1' },
      ],
      can_edit_tags: true,
    });

    const set = await request(server)
      .patch(`${COLLECTIONS}/places/${f.saved.savedCafe.id}`)
      .set(as(f.me.id))
      .send({ label_ids: [f.label.id, coffee] });
    expect(set.status).toBe(200);
    const again = await request(server).get(`${LIBRARY}/list/${f.saved.savedCafe.id}`).set(as(f.me.id));
    expect(again.body.details[1].tags.map((tag: { name: string }) => tag.name)).toEqual(['Must', 'Food, drinks']);
    expect(again.body.entry.tags.map((tag: { name: string }) => tag.name)).toEqual(['Food, drinks', 'Must', 'View']);

    // A viewer of a list reads its tags and may not change them there.
    const pantheon = await request(server).get(`${LIBRARY}/list/${f.saved.pantheon.id}`).set(as(f.me.id));
    expect(pantheon.body.details[0]).toMatchObject({ kind: 'list', tags: [], can_edit_tags: false });
  });

  it('brings the list tags asked for along as tags of the trip when a saved place is copied', async () => {
    await makeTag(orm, f.me.id, { name: 'food, drinks', trip: f.alps.id, color: '#111111' });
    const res = await request(server)
      .post(`${COLLECTIONS}/copy-to-trip`)
      .set(as(f.me.id))
      .send({ trip_id: f.alps.id, place_ids: [f.saved.lunch.id], force: true, label_ids: [coffee, 999_999] });
    expect(res.status).toBe(200);
    const placeId = res.body.created[0].id as number;
    // The trip's own tag of that name is reused, whatever its case, and nothing new is made.
    const carried = await findRows(orm, Tags, { place_tags_inverse: placeId });
    expect(carried.map((tag) => [tag.name, tag.trip_id])).toEqual([['food, drinks', f.alps.id]]);
    expect(await findRows(orm, Tags, { trip: f.alps.id })).toHaveLength(2);
  });
});
