/**
 * Personal tags on "All places" (PLC-21) through the real AddonGuard and
 * JwtAuthGuard against a migrated and seeded temp SQLite db, every answer
 * checked against its response contract: tagging one entry and several, the
 * tag filter in the query string, and sharing chosen personal tags with a trip
 * when a saved place is copied into it.
 */
import { Places } from '../../src/db/entities/Places.entity';
import { Tags } from '../../src/db/entities/Tags.entity';
import { TrekExceptionFilter } from '../../src/nest/common/trek-exception.filter';
import { ZodValidationPipe } from '../../src/nest/common/zod-validation.pipe';
import { PlacesLibraryModule } from '../../src/nest/places-library/places-library.module';
import { RealtimeModule } from '../../src/nest/realtime/realtime.module';
import { RealtimeService } from '../../src/nest/realtime/realtime.service';
import { createSnapshotTestDb } from '../helpers/db-mock';
import { makeTag } from '../helpers/factories/places';
import { findRow, findRows } from '../helpers/factories/rows';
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
const LIBRARY = '/api/addons/collections/library/places';
const TAGS = `${LIBRARY}/tags`;

let app: INestApplication;
let server: Server;
let orm: TestOrm;
let f: LibraryFixture;
let wine: number;
let view: number;

const as = (userId: number) => ({ Cookie: sessionCookie(userId) });
const keysOf = (body: { entries: { key: string }[] }) => body.entries.map((entry) => entry.key);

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
  wine = (await makeTag(orm, f.me.id, { name: 'Wine', color: '#aa0000' })).id;
  view = (await makeTag(orm, f.me.id, { name: 'View', color: '#00aa00' })).id;
});
afterAll(async () => {
  await app.close();
  await orm.close();
  db.close();
});

describe('Personal place tags e2e (real guards + temp SQLite)', () => {
  it('answers 404 while Collections is off, before any sign-in check, and 401 without a session', async () => {
    await setAddonEnabled(orm, 'collections', false);
    expect((await request(server).put(TAGS).send({ key: 'trip:1', tag_ids: [] })).status).toBe(404);
    await setAddonEnabled(orm, 'collections', true);
    expect((await request(server).put(TAGS).send({ key: 'trip:1', tag_ids: [] })).status).toBe(401);
    expect(
      (
        await request(server)
          .post(`${TAGS}/bulk`)
          .send({ keys: ['trip:1'], add: [1] })
      ).status,
    ).toBe(401);
  });

  it('tags one entry and several, and filters the list by the tags in the query string', async () => {
    const cafe = `trip:${f.places.cafe.id}`;
    const pantheon = `list:${f.saved.pantheon.id}`;
    const set = await request(server)
      .put(TAGS)
      .set(as(f.me.id))
      .send({ key: cafe, tag_ids: [wine] });
    expect(set.status).toBe(200);
    expect(set.body.entry.tags).toEqual([{ id: wine, name: 'Wine', color: '#aa0000' }]);

    const bulk = await request(server)
      .post(`${TAGS}/bulk`)
      .set(as(f.me.id))
      .send({ keys: [pantheon, cafe], add: [view] });
    expect(bulk.status).toBe(200);
    expect(keysOf(bulk.body)).toEqual([pantheon, cafe]);
    expect(bulk.body.entries[1].tags.map((tag: { name: string }) => tag.name)).toEqual(['View', 'Wine']);

    const filtered = await request(server)
      .get(LIBRARY)
      .query({ tag_ids: String(wine) })
      .set(as(f.me.id));
    expect(filtered.status).toBe(200);
    expect(keysOf(filtered.body)).toEqual([cafe]);
    expect(filtered.body.counts).toEqual({ all: 1, trip: 1, list: 1 });
    const both = await request(server)
      .get(LIBRARY)
      .query({ tag_ids: `${wine},${view}` })
      .set(as(f.me.id));
    expect(both.body.total).toBe(2);
    const detail = await request(server).get(`${LIBRARY}/list/${f.saved.pantheon.id}`).set(as(f.me.id));
    expect(detail.body.entry.tags).toEqual([{ id: view, name: 'View', color: '#00aa00' }]);
    const friends = await request(server)
      .get(LIBRARY)
      .query({ tag_ids: String(wine) })
      .set(as(f.friend.id));
    expect(friends.body.total).toBe(0);
  });

  it('refuses malformed bodies and filters, foreign tags and entries out of reach', async () => {
    const theirs = (await makeTag(orm, f.friend.id, { name: 'Theirs' })).id;
    const bad = await oneByOne(
      [
        { key: 'trip:abc', tag_ids: [] },
        { key: 'trip:1', tag_ids: [1.5] },
        { key: 'trip:1', tag_ids: [], extra: true },
      ],
      (body) => request(server).put(TAGS).set(as(f.me.id)).send(body),
    );
    expect(bad.map((res) => res.status)).toEqual([400, 400, 400]);
    const badBulk = await oneByOne(
      [{ keys: ['trip:1'] }, { keys: [], add: [1] }, { keys: ['trip:1'], add: [1], remove: [1] }],
      (body) => request(server).post(`${TAGS}/bulk`).set(as(f.me.id)).send(body),
    );
    expect(badBulk.map((res) => res.status)).toEqual([400, 400, 400]);
    const badQuery = await oneByOne(['0x5', '1,,2', '1.5', ''], (tagIds) =>
      request(server).get(LIBRARY).query({ tag_ids: tagIds }).set(as(f.me.id)),
    );
    expect(badQuery.map((res) => res.status)).toEqual([400, 400, 400, 400]);

    const foreign = await request(server)
      .put(TAGS)
      .set(as(f.me.id))
      .send({ key: `trip:${f.places.cafe.id}`, tag_ids: [theirs] });
    expect(foreign.status).toBe(404);
    expect(foreign.body).toEqual({ error: 'Tag not found' });
    const hidden = await request(server)
      .post(`${TAGS}/bulk`)
      .set(as(f.me.id))
      .send({ keys: [`list:${f.saved.secret.id}`], add: [wine] });
    expect(hidden.status).toBe(404);
    expect(hidden.body).toEqual({ error: 'Place not found' });
  });

  it('shares only the chosen personal tags with a trip when a saved place is copied into it', async () => {
    await makeTag(orm, f.me.id, { name: 'wine', trip: f.alps.id, color: '#111111' });
    const res = await request(server)
      .post('/api/addons/collections/copy-to-trip')
      .set(as(f.me.id))
      .send({ trip_id: f.alps.id, place_ids: [f.saved.pantheon.id], personal_tag_ids: [wine, view, 999999] });
    expect(res.status).toBe(200);
    const placeId = res.body.created[0].id as number;
    expect(await findRow(orm, Places, { id: placeId })).not.toBeNull();
    const tripTags = await findRows(orm, Tags, { trip: f.alps.id }, { name: 'asc' });
    // The trip's own "wine" is reused, whatever its case; "View" becomes a new trip tag.
    expect(tripTags.map((tag) => tag.name)).toEqual(['View', 'wine']);
    const personal = await findRows(orm, Tags, { user: f.me.id, trip: null });
    expect(personal.map((tag) => tag.id).sort((a, b) => a - b)).toEqual([wine, view].sort((a, b) => a - b));

    const none = await request(server)
      .post('/api/addons/collections/copy-to-trip')
      .set(as(f.me.id))
      .send({ trip_id: f.alps.id, place_ids: [f.saved.lunch.id], force: true });
    expect(none.status).toBe(200);
    expect(await findRows(orm, Tags, { trip: f.alps.id })).toHaveLength(2);
  });
});
