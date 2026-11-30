/**
 * Journey e2e — exercises the migrated /api/journeys and /api/public/journey
 * endpoints through the real JwtAuthGuard against a temp SQLite db. The journey
 * services + addon gate are mocked; this focuses on the addon-gate-before-auth
 * ordering (404 wins over 401), auth, the service-owned 403/404 mapping, status
 * codes and the unguarded public route.
 */
import type { McpContext } from '../../src/nest-mcp';
import { AddonsService } from '../../src/nest/addons/addons.service';
import { notFound } from '../../src/nest/common/domain-error';
import { TrekExceptionFilter } from '../../src/nest/common/trek-exception.filter';
import { ZodValidationPipe } from '../../src/nest/common/zod-validation.pipe';
import { JourneyBookService } from '../../src/nest/journey/journey-book.service';
import { JourneyDomainService } from '../../src/nest/journey/journey-domain.service';
import { JourneyGalleryService } from '../../src/nest/journey/journey-gallery.service';
import { JourneyMapService } from '../../src/nest/journey/journey-map.service';
import { JourneyShareService } from '../../src/nest/journey/journey-share.service';
import { JourneyTracksMcp } from '../../src/nest/journey/journey-tracks.mcp';
import { JourneyModule } from '../../src/nest/journey/journey.module';
import { ImmichService } from '../../src/nest/memories/immich.service';
import { PhotoCaptureBackfillService } from '../../src/nest/memories/photo-capture-backfill.service';
import { StorageService } from '../../src/nest/storage/storage.service';
import { forEachInOrder } from '../../src/utils/for-each-in-order';
import { createTestMikroOrmModule } from '../helpers/test-orm';
import { TestUnitOfWorkModule } from '../helpers/test-uow';
import { seedUser, sessionCookie } from './harness';
import { Test } from '@nestjs/testing';
import { MAX_SPREAD_ELEMENTS } from '@trek/shared';

import cookieParser from 'cookie-parser';
import type { Server } from 'http';
import path from 'node:path';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';

const { db } = vi.hoisted(() => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Database = require('better-sqlite3');
  const tmp = new Database(':memory:');
  tmp.exec('PRAGMA journal_mode = WAL');
  tmp.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE, role TEXT NOT NULL DEFAULT 'user', password_version INTEGER NOT NULL DEFAULT 0);`);
  // StorageRegistryService (behind StorageModule, now in this module chain) reads
  // this at onModuleInit.
  tmp.exec('CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT);');
  return { db: tmp };
});

vi.mock('../../src/db/database', () => ({ db, closeDb: () => {}, reinitialize: () => {} }));

const { isAddonEnabled } = vi.hoisted(() => ({ isAddonEnabled: vi.fn(() => true) }));
// The controller's pure helpers (isVideoExtension/isVideoMime/MAX_VIDEO_SIZE)
// now come from the real files.constants; only the request-time app_settings
// read is mocked, preserving the old '*'-allowlist semantics for the fixtures.
// The memories providers are injected since the fold — stubbed on the prototype
// so JourneyModule still resolves them through DI.
vi.mock('../../src/nest/memories/immich.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/nest/memories/immich.service')>();
  actual.ImmichService.prototype.uploadToImmich = vi.fn();
  actual.ImmichService.prototype.streamImmichAsset = vi.fn();
  return actual;
});
vi.mock('../../src/nest/memories/photo-resolver.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/nest/memories/photo-resolver.service')>();
  actual.PhotoResolverService.prototype.streamPhoto = vi.fn();
  return actual;
});

// Whole rows, as the service returns them: the routes answer under their
// @ResponseContract, and a stub missing columns would fail it.
const journeyRow = (id: number) => ({
  id,
  user_id: 1,
  title: 'J',
  subtitle: null,
  cover_gradient: null,
  status: 'draft',
  created_at: 1_760_000_000_000,
  updated_at: 1_760_000_000_000,
  cover_image: null,
  show_trip_tracks: 1,
  show_verdict: 1,
  show_mood: 1,
  show_weather: 1,
  status_override: null,
  photo_location: 1,
});
const journeyListRow = {
  ...journeyRow(1),
  entry_count: 0,
  photo_count: 0,
  place_count: 0,
  trip_date_min: null,
  trip_date_max: null,
};

const { jsvc } = vi.hoisted(() => ({
  jsvc: {
    listJourneys: vi.fn(),
    createJourney: vi.fn(),
    getJourneyFull: vi.fn(),
    journeyStats: vi.fn(),
    updateEntry: vi.fn(),
    restoreDismissedSuggestions: vi.fn(),
    addProviderPhoto: vi.fn(),
    addProviderPhotoToGallery: vi.fn(),
    uploadGalleryPhotos: vi.fn(),
    broadcastJourneyEvent: vi.fn(),
    journeyIdOfEntry: vi.fn(),
    journeyTracks: vi.fn(),
    canEdit: vi.fn(),
    listEntries: vi.fn(),
    linkPhotoToEntry: vi.fn(),
    unlinkPhotoFromEntry: vi.fn(),
    canAccessJourney: vi.fn(),
    addContributor: vi.fn(),
    updateContributorRole: vi.fn(),
  },
}));

// Deleting photos is JourneyGalleryService's (its own suite runs it on a real
// db); these cases pin what the routes hand it and how they answer.
const { gallerysvc } = vi.hoisted(() => ({
  gallerysvc: { deleteFromGallery: vi.fn(), deletePhoto: vi.fn() },
}));

// The capture-time lookup itself asks a real provider; what these cases pin is
// the wiring around it: the route answers, the backfill runs detached, and the
// journey hears about it after a provider add, never after an upload (#1587).
const { backfillRun, backfillSchedule } = vi.hoisted(() => ({ backfillRun: vi.fn(), backfillSchedule: vi.fn() }));

const { sharesvc } = vi.hoisted(() => ({
  // assertPublicAccess resolves: these cases are about the routes, the gate (#2553) has its own suite.
  sharesvc: { getPublicJourney: vi.fn(), validateShareTokenForAsset: vi.fn(), assertPublicAccess: vi.fn() },
}));

// What the share service answers for a link with every section on: the route
// answers under a strict @ResponseContract, so this is also the allow-list.
const publicPhoto = {
  id: 3,
  photo_id: 30,
  caption: null,
  media_type: 'image',
  width: 800,
  height: 600,
  duration_ms: null,
  taken_at: null,
  lat: null,
  lng: null,
  posterless: false,
};
const publicJourney = {
  journey: {
    title: 'J',
    subtitle: null,
    cover_image: null,
    status: 'draft',
    show_verdict: 1,
    show_mood: 1,
    show_weather: 1,
  },
  entries: [
    {
      id: 7,
      type: 'entry',
      entry_date: '2026-05-14',
      entry_time: null,
      sort_order: 0,
      title: 'Venice',
      story: null,
      location_name: null,
      location_lat: null,
      location_lng: null,
      country_code: null,
      mood: null,
      weather: null,
      tags: [],
      pros_cons: null,
      photos: [publicPhoto],
    },
  ],
  gallery: [publicPhoto],
  stats: { entries: 1, photos: 1, places: 0 },
  cartoApiKey: '',
  permissions: { share_timeline: true, share_gallery: true, share_map: false, newest_first: false },
};

const { mapsvc } = vi.hoisted(() => ({ mapsvc: { mapLayers: vi.fn(), publicMapLayers: vi.fn() } }));

const { booksvc } = vi.hoisted(() => ({
  booksvc: {
    getBook: vi.fn(),
    canOpen: vi.fn(),
    saveBook: vi.fn(),
    deleteBook: vi.fn(),
  },
}));

describe('Journey e2e (real auth guard + temp SQLite)', () => {
  let server: Server;
  let app: Awaited<ReturnType<typeof build>>;

  async function build() {
    const moduleRef = await Test.createTestingModule({
      imports: [await TestUnitOfWorkModule.forRoot(db), await createTestMikroOrmModule(db), JourneyModule],
    })
      .overrideProvider(JourneyDomainService)
      .useValue(jsvc)
      .overrideProvider(JourneyShareService)
      .useValue(sharesvc)
      .overrideProvider(JourneyBookService)
      .useValue(booksvc)
      .overrideProvider(JourneyMapService)
      .useValue(mapsvc)
      .overrideProvider(JourneyGalleryService)
      .useValue(gallerysvc)
      .overrideProvider(AddonsService)
      .useValue({ isAddonEnabled })
      .overrideProvider(PhotoCaptureBackfillService)
      .useValue({ run: backfillRun, schedule: backfillSchedule })
      .compile();
    const nest = moduleRef.createNestApplication();
    nest.use(cookieParser());
    nest.useGlobalFilters(new TrekExceptionFilter());
    // Mirror the production APP_PIPE (app.module.ts): DTO-typed bodies validate
    // by metatype, exactly as they do under buildApp(). Without it a book save
    // would reach the service unvalidated here and the e2e would pass on a
    // route that 400s in production.
    nest.useGlobalPipes(new ZodValidationPipe());
    await nest.init();
    return nest;
  }

  beforeAll(async () => {
    seedUser(db as never, { id: 1 });
    app = await build();
    server = app.getHttpServer();
    jsvc.listJourneys.mockReturnValue([journeyListRow]);
    jsvc.createJourney.mockReturnValue(journeyRow(9));
    sharesvc.getPublicJourney.mockReturnValue(publicJourney);
  });

  beforeEach(() => {
    isAddonEnabled.mockReturnValue(true);
    booksvc.getBook.mockReset();
    booksvc.canOpen.mockReset();
    booksvc.saveBook.mockReset();
    booksvc.deleteBook.mockReset();
  });

  afterAll(async () => {
    await app.close();
  });

  it('404 (addon gate wins over auth) when the Journey addon is disabled', async () => {
    isAddonEnabled.mockReturnValue(false);
    const res = await request(server).get('/api/journeys');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Journey addon is not enabled' });
  });

  it('401 with the addon enabled but no session cookie', async () => {
    expect((await request(server).get('/api/journeys')).status).toBe(401);
  });

  it('200 list with a session', async () => {
    const res = await request(server).get('/api/journeys').set('Cookie', sessionCookie(1));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ journeys: [journeyListRow] });
  });

  it('201 create, 400 without a title', async () => {
    const ok = await request(server).post('/api/journeys').set('Cookie', sessionCookie(1)).send({ title: 'J' });
    expect(ok.status).toBe(201);
    expect(ok.body).toEqual(journeyRow(9));
    const bad = await request(server).post('/api/journeys').set('Cookie', sessionCookie(1)).send({});
    expect(bad.status).toBe(400);
    expect(bad.body).toEqual({ error: 'Title is required' });
  });

  it('404 for an inaccessible journey', async () => {
    jsvc.getJourneyFull.mockReturnValue(null);
    const res = await request(server).get('/api/journeys/9').set('Cookie', sessionCookie(1));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Journey not found' });
  });

  /*
   * The stop switch (discussion #2064). The entry body is a loose contract, so
   * what e2e pins is that the boolean reaches the service as it was sent,
   * through the addon gate and the auth guard, and that the entry comes back
   * bare rather than in an envelope.
   */
  it('PATCH entries/:entryId hands stats_excluded to the service as the boolean it was sent', async () => {
    jsvc.updateEntry.mockReturnValue({ id: 3, journey_id: 9, stats_excluded: true });
    const res = await request(server)
      .patch('/api/journeys/entries/3')
      .set('Cookie', sessionCookie(1))
      .send({ stats_excluded: true });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: 3, journey_id: 9, stats_excluded: true });
    const [entryId, userId, body] = jsvc.updateEntry.mock.calls[0];
    expect([entryId, userId]).toEqual([3, 1]);
    expect(body).toEqual({ stats_excluded: true });
  });

  it('401 for PATCH entries/:entryId without a session', async () => {
    const res = await request(server).patch('/api/journeys/entries/3').send({ stats_excluded: true });
    expect(res.status).toBe(401);
  });

  /*
   * The journey figures TREK Studio prints (#1973). Read-only and derived, so
   * what e2e adds over the controller unit test is that the addon gate and the
   * auth guard both run in front of it — a route that reports where someone has
   * been must not be reachable without a session.
   */
  it('401 for the journey stats without a session', async () => {
    expect((await request(server).get('/api/journeys/9/stats')).status).toBe(401);
  });

  it('404 for the stats of an inaccessible journey', async () => {
    jsvc.journeyStats.mockReturnValue(null);
    const res = await request(server).get('/api/journeys/9/stats').set('Cookie', sessionCookie(1));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Journey not found' });
  });

  it('200 with the figures, returned bare rather than in an envelope', async () => {
    jsvc.journeyStats.mockReturnValue({
      journeyId: 9,
      distance: 1_189_000,
      days: 14,
      steps: 14,
      photos: 57,
      places: 0,
      furthest: 408_000,
      countries: [{ code: 'IS', name: 'Iceland', places: 14, firstVisit: '2026-06-02' }],
      points: [{ lat: 64.14, lng: -21.94, label: 'Reykjavík', date: '2026-06-02', country: 'IS' }],
      start: '2026-06-02',
      end: '2026-06-15',
    });
    const res = await request(server).get('/api/journeys/9/stats').set('Cookie', sessionCookie(1));
    expect(res.status).toBe(200);
    expect(res.body.distance).toBe(1_189_000);
    expect(res.body.countries).toEqual([{ code: 'IS', name: 'Iceland', places: 14, firstVisit: '2026-06-02' }]);
    expect(jsvc.journeyStats).toHaveBeenCalledWith(9, 1);
  });

  it('404 (addon gate) for the stats when the Journey addon is disabled', async () => {
    isAddonEnabled.mockReturnValue(false);
    const res = await request(server).get('/api/journeys/9/stats').set('Cookie', sessionCookie(1));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Journey addon is not enabled' });
  });

  /*
   * ── The Studio book (#1973) ────────────────────────────────────────────
   *
   * What e2e adds over the service test: the addon gate and the auth guard both
   * run in front of these, the 409 keeps its body (an exception filter that
   * flattened it would cost the client the other version), and DELETE really
   * answers 204 rather than Nest's default 200.
   */
  it('401 for the book without a session', async () => {
    expect((await request(server).get('/api/journeys/9/book')).status).toBe(401);
    expect((await request(server).put('/api/journeys/9/book').send({ document: {} })).status).toBe(401);
    expect((await request(server).delete('/api/journeys/9/book')).status).toBe(401);
  });

  it('404 (addon gate) for the book when the Journey addon is disabled', async () => {
    isAddonEnabled.mockReturnValue(false);
    const res = await request(server).get('/api/journeys/9/book').set('Cookie', sessionCookie(1));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Journey addon is not enabled' });
  });

  /*
   * "No book yet" is not "no journey". Studio opens on an empty journey, lays a
   * book out and saves it, so a 404 here would make the ordinary first visit
   * look like a missing trip.
   */
  it('200 with a null book for a journey that has none yet', async () => {
    booksvc.getBook.mockReturnValue(null);
    booksvc.canOpen.mockReturnValue(true);
    const res = await request(server).get('/api/journeys/9/book').set('Cookie', sessionCookie(1));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ book: null });
  });

  it('404 for the book of an inaccessible journey', async () => {
    booksvc.getBook.mockReturnValue(null);
    booksvc.canOpen.mockReturnValue(false);
    const res = await request(server).get('/api/journeys/9/book').set('Cookie', sessionCookie(1));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Journey not found' });
  });

  it('200 with the stored book', async () => {
    booksvc.getBook.mockReturnValue({ id: 3, journeyId: 9, title: 'Iceland', version: 4 });
    const res = await request(server).get('/api/journeys/9/book').set('Cookie', sessionCookie(1));
    expect(res.status).toBe(200);
    expect(res.body.book.version).toBe(4);
    expect(booksvc.getBook).toHaveBeenCalledWith(9, 1);
  });

  it('200 on save — not 201, the book is one object being updated', async () => {
    booksvc.saveBook.mockReturnValue({ record: { id: 3, journeyId: 9, title: 'T', version: 5 } });
    const res = await request(server)
      .put('/api/journeys/9/book')
      .set('Cookie', sessionCookie(1))
      .send({ title: 'T', document: { version: 1 }, baseVersion: 4 });
    expect(res.status).toBe(200);
    expect(res.body.version).toBe(5);
    // The pipe fills the document's defaults on the way in, so the service is
    // never handed a half-document to guess at.
    const [journeyId, userId, input] = booksvc.saveBook.mock.calls[0];
    expect([journeyId, userId]).toEqual([9, 1]);
    expect(input.title).toBe('T');
    expect(input.baseVersion).toBe(4);
    expect(input.document.page.pageWidth).toBe(210);
    expect(input.document.spreads).toEqual([]);
  });

  it('forwards the socket id so the saving client does not echo its own change', async () => {
    booksvc.saveBook.mockReturnValue({ record: { id: 3, version: 5 } });
    await request(server)
      .put('/api/journeys/9/book')
      .set('Cookie', sessionCookie(1))
      .set('X-Socket-Id', 'sock-7')
      .send({ document: {} });
    // The service announces the save after its commit, leaving out this socket.
    expect(booksvc.saveBook.mock.calls[0][3]).toEqual({ socketId: 'sock-7' });
  });

  it('409 with the current record in the body, not a bare status', async () => {
    booksvc.saveBook.mockReturnValue({ conflict: { id: 3, journeyId: 9, title: 'Theirs', version: 6 } });
    const res = await request(server)
      .put('/api/journeys/9/book')
      .set('Cookie', sessionCookie(1))
      .send({ document: {}, baseVersion: 4 });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Book was changed by someone else');
    expect(res.body.current.version).toBe(6);
  });

  it('404 on saving into an inaccessible journey', async () => {
    booksvc.saveBook.mockReturnValue(null);
    const res = await request(server)
      .put('/api/journeys/9/book')
      .set('Cookie', sessionCookie(1))
      .send({ document: {} });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Journey not found' });
  });

  it('400 for a save with no document at all', async () => {
    const res = await request(server).put('/api/journeys/9/book').set('Cookie', sessionCookie(1)).send({ title: 'T' });
    expect(res.status).toBe(400);
    expect(booksvc.saveBook).not.toHaveBeenCalled();
  });

  /*
   * The refusal Studio hit on its own auto layout (#2085).
   *
   * A spread past MAX_SPREAD_ELEMENTS is refused whole, and the editor can only
   * report that as "couldn't save" — for the rest of the session, because
   * autosave keeps offering the same document. The layout is what was fixed;
   * this pins the other half, that the route does refuse such a book, so the
   * client-side guarantee is a guarantee about something.
   */
  it('400 for a spread carrying more elements than the contract allows', async () => {
    const element = (i: number) => ({
      id: 'e' + i,
      kind: 'shape',
      frame: { x: 0, y: 0, w: 10, h: 10 },
      shape: 'rect',
    });
    const res = await request(server)
      .put('/api/journeys/9/book')
      .set('Cookie', sessionCookie(1))
      .send({
        title: 'T',
        document: {
          version: 1,
          spreads: [
            {
              id: 'sp1',
              role: 'inner',
              elements: Array.from({ length: MAX_SPREAD_ELEMENTS + 1 }, (_, i) => element(i)),
            },
          ],
        },
      });
    expect(res.status).toBe(400);
    expect(booksvc.saveBook).not.toHaveBeenCalled();
  });

  it('204 on delete, and 404 when the journey is out of reach', async () => {
    booksvc.deleteBook.mockReturnValue(true);
    const ok = await request(server).delete('/api/journeys/9/book').set('Cookie', sessionCookie(1));
    expect(ok.status).toBe(204);

    booksvc.deleteBook.mockReturnValue(null);
    const gone = await request(server).delete('/api/journeys/9/book').set('Cookie', sessionCookie(1));
    expect(gone.status).toBe(404);
    expect(gone.body).toEqual({ error: 'Journey not found' });
  });

  it('public journey read is unguarded (200 with a valid token, no cookie)', async () => {
    const res = await request(server).get('/api/public/journey/tok');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(publicJourney);
  });

  it('public journey read refuses a storage key or an asset id in its answer (strict contract)', async () => {
    // The payload used to spread whole rows; the contract is what keeps a
    // column added to a read later from reaching the public.
    sharesvc.getPublicJourney.mockReturnValueOnce({
      ...publicJourney,
      gallery: [{ ...publicPhoto, file_path: 'journey/abc.jpg', asset_id: 'abc' }],
    });
    const res = await request(server).get('/api/public/journey/tok');
    expect(res.status).toBe(500);
  });

  it('public journey read still answers the addon gate when Journey is off', async () => {
    // The authenticated surface goes dark with the addon; a published journey
    // has to go with it, or turning the switch off does not take the feature away.
    isAddonEnabled.mockReturnValue(false);
    const res = await request(server).get('/api/public/journey/tok');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Journey addon is not enabled' });
  });

  it('the image fileFilter is wired: a disallowed extension is rejected, not stored', async () => {
    // The multer options are built by MulterModule.registerAsync now, and Nest
    // injects MULTER_MODULE_OPTIONS with @Optional(): a token that fails to
    // resolve is not a boot error, it silently falls back to defaults, which
    // means no fileFilter and no size cap. This case is what turns that into a
    // visible failure, since an unfiltered upload would answer 201.
    const res = await request(server)
      .post('/api/journeys/9/cover')
      .set('Cookie', sessionCookie(1))
      .attach('cover', Buffer.from('MZ'), { filename: 'payload.exe', contentType: 'application/octet-stream' });
    expect(res.status).toBe(400);
  });

  it('restoring suggestions answers 200 with the count, not 201', async () => {
    // POST defaults to 201 in Nest, and the route carries @HttpCode(200) to match
    // every other action-shaped POST in this controller.
    jsvc.restoreDismissedSuggestions.mockReturnValueOnce({ restored: 2 });
    const res = await request(server).post('/api/journeys/9/suggestions/restore').set('Cookie', sessionCookie(1));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ restored: 2 });
  });

  it('restoring suggestions 403 for someone who may not edit the journey', async () => {
    jsvc.restoreDismissedSuggestions.mockReturnValueOnce(null);
    const res = await request(server).post('/api/journeys/9/suggestions/restore').set('Cookie', sessionCookie(1));
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'Not allowed' });
  });

  it('a gallery provider-photo add answers at once, then tells the journey when the capture times land (#1587)', async () => {
    jsvc.broadcastJourneyEvent.mockReset();
    jsvc.addProviderPhotoToGallery.mockReturnValue({ id: 5, journey_id: 9, photo_id: 77 });
    backfillRun.mockReset().mockResolvedValue(true);

    const res = await request(server)
      .post('/api/journeys/9/gallery/provider-photos')
      .set('Cookie', sessionCookie(1))
      .send({ provider: 'immich', asset_ids: ['a1'], media_types: ['image'] });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ photos: [{ id: 5, journey_id: 9, photo_id: 77 }], added: 1 });
    // The add itself goes out at once; no X-Socket-Id here, so no tab is left out.
    expect(jsvc.broadcastJourneyEvent).toHaveBeenCalledWith(9, 'journey:updated', {}, undefined);
    await vi.waitFor(() => expect(jsvc.broadcastJourneyEvent).toHaveBeenCalledWith(9, 'journey:photos:updated', {}));
    expect(backfillRun).toHaveBeenCalledWith([77], 1);
  });

  it('an entry provider-photo add is told to the journey of that entry, and only when something was learned', async () => {
    jsvc.broadcastJourneyEvent.mockReset();
    jsvc.addProviderPhoto.mockReturnValue({ id: 6, entry_id: 3, photo_id: 78 });
    jsvc.journeyIdOfEntry.mockReturnValue(9);
    backfillRun.mockReset().mockResolvedValue(true);

    const res = await request(server)
      .post('/api/journeys/entries/3/provider-photos')
      .set('Cookie', sessionCookie(1))
      .send({ provider: 'immich', asset_ids: ['a2'] });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ photos: [{ id: 6, entry_id: 3, photo_id: 78 }], added: 1 });
    await vi.waitFor(() => expect(jsvc.broadcastJourneyEvent).toHaveBeenCalledWith(9, 'journey:photos:updated', {}));
    expect(jsvc.journeyIdOfEntry).toHaveBeenCalledWith(3);

    // Nothing learned: the photos are where they already were, so no refresh
    // follows. The add is still told, to every tab but the one that asked.
    jsvc.broadcastJourneyEvent.mockReset();
    backfillRun.mockReset().mockResolvedValue(false);
    await request(server)
      .post('/api/journeys/entries/3/provider-photos')
      .set('Cookie', sessionCookie(1))
      .set('X-Socket-Id', 'sock-3')
      .send({ provider: 'immich', asset_ids: ['a3'] });
    await vi.waitFor(() => expect(backfillRun).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(jsvc.broadcastJourneyEvent.mock.calls).toEqual([[9, 'journey:updated', {}, 'sock-3']]);
  });

  it('a gallery upload gets its capture time read, and no journey refresh: the client sends one file per request (#1587)', async () => {
    jsvc.broadcastJourneyEvent.mockReset();
    backfillRun.mockReset().mockResolvedValue(true);
    backfillSchedule.mockReset();
    jsvc.uploadGalleryPhotos.mockImplementation((_id: number, _userId: number, files: Array<{ path: string }>) =>
      files.map((f, i) => ({ id: 30 + i, journey_id: 9, photo_id: 90 + i, file_path: f.path })),
    );

    const res = await request(server)
      .post('/api/journeys/9/gallery/photos')
      .set('Cookie', sessionCookie(1))
      .attach('photos', path.join(__dirname, '../fixtures/small-image.jpg'));

    try {
      expect(res.status).toBe(201);
      expect(res.body.photos).toHaveLength(1);
      // The capture backfill runs for the upload (and may place its entry, #1003)...
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(backfillRun).toHaveBeenCalledWith([90], 1, undefined);
      // ...but no journey refresh follows: a bulk upload would otherwise reload
      // every open client once per photo.
      expect(jsvc.broadcastJourneyEvent).not.toHaveBeenCalled();
    } finally {
      const storage = app.get(StorageService);
      for (const photo of (res.body.photos ?? []) as Array<{ file_path: string }>) {
        await storage.delete('journey', photo.file_path.slice('journey/'.length));
      }
    }
  });

  it('public journey 404 for an unknown token', async () => {
    sharesvc.getPublicJourney.mockReturnValueOnce(null);
    const res = await request(server).get('/api/public/journey/bad');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not found' });
  });

  // ── Map layers (JRN-04) ───────────────────────────────────────────────────

  const PLACE = {
    place_id: 4,
    trip_id: 2,
    trip_title: 'Venice',
    name: 'Piazza San Marco',
    lat: 45.434,
    lng: 12.3388,
    days: ['2026-05-14'],
    time: null,
    category_color: null,
    category_icon: null,
    entry_id: 7,
  };

  it('401 for the map layers without a session', async () => {
    expect((await request(server).get('/api/journeys/9/map-layers')).status).toBe(401);
  });

  it('200 with each source on its own, a failed one beside the others', async () => {
    mapsvc.mapLayers.mockResolvedValueOnce({
      places: { status: 'ok', items: [PLACE] },
      routes: { status: 'unavailable' },
      stays: { status: 'ok', items: [] },
    });
    const res = await request(server).get('/api/journeys/9/map-layers').set('Cookie', sessionCookie(1));
    expect(res.status).toBe(200);
    expect(res.body.places.items).toEqual([PLACE]);
    expect(res.body.routes).toEqual({ status: 'unavailable' });
    expect(mapsvc.mapLayers).toHaveBeenCalledWith(9, 1);
  });

  it('404 for the map layers of a journey out of reach', async () => {
    mapsvc.mapLayers.mockRejectedValueOnce(notFound('Journey not found'));
    const res = await request(server).get('/api/journeys/9/map-layers').set('Cookie', sessionCookie(1));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Journey not found' });
  });

  it('public map layers are unguarded and answer what the link shares, 404 for an unknown token', async () => {
    mapsvc.publicMapLayers.mockResolvedValueOnce({
      places: { status: 'withheld' },
      routes: { status: 'withheld' },
      stays: { status: 'ok', items: [] },
      recordings: { status: 'withheld' },
    });
    const res = await request(server).get('/api/public/journey/tok/map-layers');
    expect(res.status).toBe(200);
    expect(res.body.places).toEqual({ status: 'withheld' });
    expect(mapsvc.publicMapLayers).toHaveBeenCalledWith('tok');

    mapsvc.publicMapLayers.mockResolvedValueOnce(null);
    const missing = await request(server).get('/api/public/journey/bad/map-layers');
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual({ error: 'Not found' });
  });

  it('an Immich original behind an old share link is asked for as the public rendition', async () => {
    sharesvc.validateShareTokenForAsset.mockResolvedValueOnce({ ownerId: 1 });
    const stream = vi.mocked(ImmichService.prototype.streamImmichAsset);
    stream.mockImplementationOnce(async (res) => {
      res.status(204).end();
    });

    const res = await request(server).get('/api/public/journey/tok/photo/immich/a1/1/original');

    expect(res.status).toBe(204);
    expect(stream).toHaveBeenCalledWith(
      expect.anything(),
      1,
      'a1',
      'original',
      1,
      expect.objectContaining({ publicView: true }),
    );
  });

  // ── GPX tracks: the route and get_journey_tracks read the same service ────

  const TRACK = {
    place_id: 4,
    trip_id: 2,
    name: 'Lagoon loop',
    color: '#1971c2',
    points: [
      [45.43, 12.33],
      [45.44, 12.34],
    ] as [number, number][],
  };
  const asMcp = { userId: 1 } as McpContext;

  it('JOURNEY-E2E-001: the tracks route and get_journey_tracks answer the same tracks, the tool by size with a thinned line', async () => {
    jsvc.journeyTracks.mockReset();
    jsvc.journeyTracks.mockResolvedValue([TRACK]);

    const res = await request(server).get('/api/journeys/9/tracks').set('Cookie', sessionCookie(1));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ tracks: [TRACK] });

    const tool = await app.get(JourneyTracksMcp).getJourneyTracks({ journeyId: 9 }, asMcp);
    expect(JSON.parse(tool.content[0]?.text ?? '')).toEqual({
      tracks: [
        {
          place_id: 4,
          trip_id: 2,
          name: 'Lagoon loop',
          kind: 'trip_gpx',
          color: '#1971c2',
          point_count: 2,
          distance_km: 1.4,
          display_geometry: TRACK.points,
        },
      ],
    });
    expect(jsvc.journeyTracks.mock.calls).toEqual([
      [9, 1],
      [9, 1],
    ]);
  });

  it('JOURNEY-E2E-002: a journey out of reach is a 404 on the route and the journey refusal over MCP', async () => {
    jsvc.journeyTracks.mockReset();
    jsvc.journeyTracks.mockResolvedValue(null);

    const res = await request(server).get('/api/journeys/9/tracks').set('Cookie', sessionCookie(1));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Journey not found' });

    const tool = await app.get(JourneyTracksMcp).getJourneyTracks({ journeyId: 9 }, asMcp);
    expect(tool).toEqual({ content: [{ type: 'text', text: 'Journey not found or access denied.' }], isError: true });
  });

  describe('POST /api/journeys/entries/:entryId/photos/move', () => {
    const path = '/api/journeys/entries/3/photos/move';

    beforeEach(() => {
      for (const fn of [jsvc.journeyIdOfEntry, jsvc.canEdit, jsvc.listEntries, jsvc.linkPhotoToEntry]) fn.mockReset();
      jsvc.unlinkPhotoFromEntry.mockReset();
      jsvc.broadcastJourneyEvent.mockReset();
      jsvc.journeyIdOfEntry.mockResolvedValue(9);
      jsvc.canEdit.mockResolvedValue(true);
      jsvc.listEntries.mockResolvedValue([
        { id: 3, photos: [{ id: 5 }] },
        { id: 4, photos: [] },
      ]);
      jsvc.linkPhotoToEntry.mockResolvedValue({ id: 5 });
      jsvc.unlinkPhotoFromEntry.mockResolvedValue(true);
    });

    it('JOURNEY-E2E-010: 401 without a session, and the move runs nothing', async () => {
      const res = await request(server)
        .post(path)
        .send({ toEntryId: 4, photoIds: [5] });
      expect(res.status).toBe(401);
      expect(jsvc.linkPhotoToEntry).not.toHaveBeenCalled();
    });

    it('JOURNEY-E2E-011: 200 with what moved, each photo put on the target and taken off the source, both entries told', async () => {
      const res = await request(server)
        .post(path)
        .set('Cookie', sessionCookie(1))
        .set('X-Socket-Id', 'sock-1')
        .send({ toEntryId: 4, photoIds: [5] });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ moved: [5], fromEntryId: 3, toEntryId: 4, kept: false });
      expect(jsvc.linkPhotoToEntry).toHaveBeenCalledWith(4, 5, 1);
      expect(jsvc.unlinkPhotoFromEntry).toHaveBeenCalledWith(3, 5, 1);
      expect(jsvc.broadcastJourneyEvent.mock.calls).toEqual([
        [9, 'journey:entry:updated', { entryId: 3 }, 'sock-1'],
        [9, 'journey:entry:updated', { entryId: 4 }, 'sock-1'],
      ]);
    });

    it('JOURNEY-E2E-012: 400 for a body the contract refuses, a photo not on the entry; 404 for an entry out of reach', async () => {
      const strict = await request(server)
        .post(path)
        .set('Cookie', sessionCookie(1))
        .send({ toEntryId: 4, photoIds: [5], extra: true });
      expect(strict.status).toBe(400);
      const empty = await request(server)
        .post(path)
        .set('Cookie', sessionCookie(1))
        .send({ toEntryId: 4, photoIds: [] });
      expect(empty.status).toBe(400);
      const foreign = await request(server)
        .post(path)
        .set('Cookie', sessionCookie(1))
        .send({ toEntryId: 4, photoIds: [6] });
      expect(foreign.status).toBe(400);
      expect(foreign.body).toEqual({ error: 'Every photo must be one of this entry' });
      jsvc.canEdit.mockResolvedValue(false);
      const denied = await request(server)
        .post(path)
        .set('Cookie', sessionCookie(1))
        .send({ toEntryId: 4, photoIds: [5] });
      expect(denied.status).toBe(404);
      expect(denied.body).toEqual({ error: 'Entry not found' });
      expect(jsvc.linkPhotoToEntry).not.toHaveBeenCalled();
    });
  });

  describe('DELETE gallery and photo routes', () => {
    beforeEach(() => {
      gallerysvc.deleteFromGallery.mockReset();
      gallerysvc.deletePhoto.mockReset();
    });

    it('JOURNEY-E2E-030: 401 without a session, and nothing is deleted', async () => {
      const res = await request(server).delete('/api/journeys/9/gallery/5');
      expect(res.status).toBe(401);
      expect(gallerysvc.deleteFromGallery).not.toHaveBeenCalled();
    });

    it('JOURNEY-E2E-031: 204 hands the journey of the path, the photo and the socket id to the delete', async () => {
      gallerysvc.deleteFromGallery.mockResolvedValue([5]);
      const res = await request(server)
        .delete('/api/journeys/9/gallery/5')
        .set('Cookie', sessionCookie(1))
        .set('X-Socket-Id', 'sock-1');
      expect(res.status).toBe(204);
      expect(gallerysvc.deleteFromGallery).toHaveBeenCalledWith(9, [5], 1, 'sock-1');
    });

    it("JOURNEY-E2E-032: 404 with the route's own body for a photo of another journey or one out of reach", async () => {
      gallerysvc.deleteFromGallery.mockResolvedValue(null);
      const res = await request(server).delete('/api/journeys/9/gallery/5').set('Cookie', sessionCookie(1));
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: 'Photo not found or not allowed' });
      const badJourney = await request(server).delete('/api/journeys/0x9/gallery/5').set('Cookie', sessionCookie(1));
      expect(badJourney.status).toBe(404);
      expect(badJourney.body).toEqual({ error: 'Photo not found or not allowed' });
      expect(gallerysvc.deleteFromGallery).toHaveBeenCalledTimes(1);
    });

    it('JOURNEY-E2E-033: the older photo route deletes through the same service and forwards the socket id', async () => {
      gallerysvc.deletePhoto.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      const done = await request(server)
        .delete('/api/journeys/photos/5')
        .set('Cookie', sessionCookie(1))
        .set('X-Socket-Id', 'sock-2');
      expect(done.status).toBe(200);
      expect(done.body).toEqual({ success: true });
      expect(gallerysvc.deletePhoto).toHaveBeenCalledWith(5, 1, 'sock-2');
      const missing = await request(server).delete('/api/journeys/photos/5').set('Cookie', sessionCookie(1));
      expect(missing.status).toBe(404);
      expect(missing.body).toEqual({ error: 'Photo not found' });
    });
  });

  describe('contributor roles', () => {
    beforeEach(() => {
      jsvc.canAccessJourney.mockReset().mockResolvedValue(journeyRow(9));
      jsvc.addContributor.mockReset().mockResolvedValue(true);
      jsvc.updateContributorRole.mockReset().mockResolvedValue(true);
    });

    it('JOURNEY-E2E-040: 400 for the owner role or an unknown one on add and on update; the service is never asked', async () => {
      await forEachInOrder(['owner', 'admin'], async (role) => {
        const add = await request(server)
          .post('/api/journeys/9/contributors')
          .set('Cookie', sessionCookie(1))
          .send({ user_id: 2, role });
        expect(add.status, role).toBe(400);
        const update = await request(server)
          .patch('/api/journeys/9/contributors/2')
          .set('Cookie', sessionCookie(1))
          .send({ role });
        expect(update.status, role).toBe(400);
      });
      const none = await request(server)
        .patch('/api/journeys/9/contributors/2')
        .set('Cookie', sessionCookie(1))
        .send({});
      expect(none.status).toBe(400);
      expect(jsvc.addContributor).not.toHaveBeenCalled();
      expect(jsvc.updateContributorRole).not.toHaveBeenCalled();
    });

    it('JOURNEY-E2E-041: editor and viewer pass, and a missing role on add is a viewer', async () => {
      const add = await request(server)
        .post('/api/journeys/9/contributors')
        .set('Cookie', sessionCookie(1))
        .send({ user_id: 2 });
      expect(add.status).toBe(201);
      expect(jsvc.addContributor).toHaveBeenCalledWith(9, 1, 2, 'viewer');
      const update = await request(server)
        .patch('/api/journeys/9/contributors/2')
        .set('Cookie', sessionCookie(1))
        .send({ role: 'editor' });
      expect(update.status).toBe(200);
      expect(jsvc.updateContributorRole).toHaveBeenCalledWith(9, 1, 2, 'editor');
      jsvc.updateContributorRole.mockResolvedValue(false);
      const refused = await request(server)
        .patch('/api/journeys/9/contributors/1')
        .set('Cookie', sessionCookie(1))
        .send({ role: 'viewer' });
      expect(refused.status).toBe(403);
      expect(refused.body).toEqual({ error: 'Not allowed' });
    });
  });

  describe('demo mode', () => {
    // Over the wire, because a refusal from a guard would reset the connection
    // while the client is still sending (PROFILE-015): the 403 has to arrive with
    // its body, and nothing of the upload may reach the service.
    const image = path.join(__dirname, '../fixtures/small-image.jpg');
    const clip = { filename: 'clip.mp4', contentType: 'video/mp4' };

    beforeAll(() => {
      seedUser(db as never, { id: 2, username: 'demo', email: 'demo@trek.app' });
    });
    beforeEach(() => {
      vi.stubEnv('DEMO_MODE', 'true');
      jsvc.uploadGalleryPhotos.mockClear();
    });
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it.each([
      ['/api/journeys/entries/3/photos', 'photos'],
      ['/api/journeys/entries/3/video', 'video'],
      ['/api/journeys/9/gallery/photos', 'photos'],
      ['/api/journeys/9/gallery/video', 'video'],
      ['/api/journeys/9/cover', 'cover'],
    ])('JOURNEY-E2E-020: POST %s answers the demo account 403 with the demo body', async (url, field) => {
      const req = request(server).post(url).set('Cookie', sessionCookie(2));
      const res = await (field === 'video'
        ? req.attach(field, Buffer.from('not a clip'), clip)
        : req.attach(field, image));
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: 'Uploads are disabled in demo mode. Self-host TREK for full functionality.' });
      expect(jsvc.uploadGalleryPhotos).not.toHaveBeenCalled();
    });
  });
});
