/**
 * JourneyEntriesFromPhotosService (#1920): draft entries made from the photos
 * of a journey's gallery. The suite takes the service out of a module over a
 * snapshot test db with the real journey domain, gallery and entry links;
 * only the geocoder is replaced, so no test asks a network for a place name.
 *
 * What it pins: the preview groups the photos on no entry by local day, time
 * and distance and names each group (place, else country, else day) without
 * writing; the create writes one draft per group with its photos in one
 * transaction, leaves out a photo that is on an entry by now or named twice,
 * never touches an existing entry, announces the new entries after the commit
 * and leaves nothing behind when it fails; only an editor of the journey may
 * do either.
 */
import { JourneyEntries } from '../../../../src/db/entities/JourneyEntries.entity';
import { JourneyEntryPhotos } from '../../../../src/db/entities/JourneyEntryPhotos.entity';
import { JourneyPhotos } from '../../../../src/db/entities/JourneyPhotos.entity';
import { TrekPhotos } from '../../../../src/db/entities/TrekPhotos.entity';
import { DomainError } from '../../../../src/nest/common/domain-error';
import { JourneyDomainModule } from '../../../../src/nest/journey/journey-domain.module';
import { JourneyDomainService } from '../../../../src/nest/journey/journey-domain.service';
import {
  forgetFromPhotosPlaceNames,
  FROM_PHOTOS_MAX_GEOCODED,
  JourneyEntriesFromPhotosService,
} from '../../../../src/nest/journey/journey-entries-from-photos.service';
import { MapsService } from '../../../../src/nest/maps/maps.service';
import { forEachInOrder } from '../../../../src/utils/for-each-in-order';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { addJourneyContributor, makeJourney, makeJourneyEntry } from '../../../helpers/factories/journeys';
import { countRows, findRow, findRows, insertRow } from '../../../helpers/factories/rows';
import { makeUser } from '../../../helpers/factories/users';
import { resetTestDb } from '../../../helpers/test-db';
import { createTestModule, type TestModule } from '../../../helpers/test-module';
import { createTestOrm, type TestOrm } from '../../../helpers/test-orm';
import { MikroOrmModule } from '@mikro-orm/nestjs';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = createSnapshotTestDb();
const reverseGeocode = vi.fn<(...args: unknown[]) => Promise<{ name: string | null; address: string | null }>>();
let t: TestModule;
let orm: TestOrm;
let svc: JourneyEntriesFromPhotosService;

beforeAll(async () => {
  t = await createTestModule({
    db,
    imports: [JourneyDomainModule, MikroOrmModule.forFeature([JourneyPhotos, JourneyEntryPhotos])],
    providers: [JourneyEntriesFromPhotosService, { provide: MapsService, useValue: { reverseGeocode } }],
  });
  svc = t.get(JourneyEntriesFromPhotosService);
  orm = await createTestOrm(db);
});
beforeEach(() => {
  resetTestDb(db);
  orm.clear();
  t.realtime.reset();
  vi.restoreAllMocks();
  forgetFromPhotosPlaceNames();
  reverseGeocode.mockReset().mockResolvedValue({ name: 'Venezia', address: 'Venezia, Veneto, Italia' });
});
afterAll(async () => {
  await orm.close();
  await t.close();
  db.close();
});

const VENICE = { lat: 45.4341, lng: 12.3388 };
const VERONA = { lat: 45.4384, lng: 10.9916 };

async function fixture() {
  const { user: owner } = await makeUser(orm, { username: 'marta' });
  const { user: editor } = await makeUser(orm, { username: 'jonas' });
  const { user: viewer } = await makeUser(orm);
  const { user: outsider } = await makeUser(orm);
  const journey = await makeJourney(orm, owner.id, { title: 'Venice' });
  await addJourneyContributor(orm, journey.id, editor.id, 'editor');
  await addJourneyContributor(orm, journey.id, viewer.id, 'viewer');
  return { owner, editor, viewer, outsider, journey };
}

/** A gallery photo of the journey; its journey photo id. */
async function galleryPhoto(
  journeyId: number,
  ownerId: number,
  takenAt: string | null,
  where: { lat: number; lng: number } | null = VENICE,
  mediaType = 'image',
): Promise<number> {
  const photoId = await insertRow(orm, TrekPhotos, {
    provider: 'local',
    owner: ownerId,
    file_path: 'journey/p.jpg',
    taken_at: takenAt,
    lat: where?.lat ?? null,
    lng: where?.lng ?? null,
    media_type: mediaType,
  });
  return insertRow(orm, JourneyPhotos, { journey: journeyId, photo: photoId, sort_order: 0, created_at: Date.now() });
}

/** The status and message of the DomainError a call was refused with. */
async function refusal(promise: Promise<unknown>): Promise<{ status: number; error: unknown }> {
  const err = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(DomainError);
  return { status: (err as DomainError).getStatus(), error: (err as DomainError).toBody().error };
}

const linksOf = async (entryId: number) =>
  (await findRows(orm, JourneyEntryPhotos, { entry: entryId }))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map((row) => row.journey_photo_id);

describe('JourneyEntriesFromPhotosService.preview', () => {
  it('JRNPHOTOS-SVC-001: groups the photos on no entry by day, time and distance and names each, writing nothing', async () => {
    const { owner, journey } = await fixture();
    // Day one in Venice: two photos in the morning, one in the evening (a gap), one in Verona at noon (a distance).
    const v1 = await galleryPhoto(journey.id, owner.id, '2026-05-14T07:00:00Z');
    const v2 = await galleryPhoto(journey.id, owner.id, '2026-05-14T08:00:00Z', null);
    const verona = await galleryPhoto(journey.id, owner.id, '2026-05-14T10:00:00Z', VERONA);
    const evening = await galleryPhoto(journey.id, owner.id, '2026-05-14T17:30:00Z');
    // Day two, Venice again: the same point is asked once.
    const next = await galleryPhoto(journey.id, owner.id, '2026-05-15T07:00:00Z');
    await galleryPhoto(journey.id, owner.id, null);
    const entry = await makeJourneyEntry(orm, journey.id, owner.id);
    const linked = await galleryPhoto(journey.id, owner.id, '2026-05-14T07:10:00Z');
    await insertRow(orm, JourneyEntryPhotos, { entry: entry.id, journeyPhoto: linked, sort_order: 0, created_at: 0 });
    reverseGeocode.mockImplementation(async (lat) =>
      String(lat).startsWith('45.43') && Number(lat) < 45.437
        ? { name: 'Venezia', address: null }
        : { name: null, address: null },
    );

    const preview = await svc.preview(owner.id, journey.id, { lang: 'de' });

    expect(preview.maxGapMinutes).toBe(180);
    expect(preview.maxDistanceKm).toBe(20);
    expect(preview.withoutCaptureTime).toBe(1);
    expect(preview.clusters.map((c) => c.photoIds)).toEqual([[v1, v2], [verona], [evening], [next]]);
    expect(preview.clusters[0]).toEqual({
      date: '2026-05-14',
      startTime: '09:00',
      endTime: '10:00',
      timezone: 'Europe/Rome',
      lat: VENICE.lat,
      lng: VENICE.lng,
      countryCode: 'IT',
      locationName: 'Venezia',
      suggestedTitle: 'Venezia',
      titleSource: 'place',
      photoIds: [v1, v2],
      photoCount: 2,
      coverPhotoId: v1,
    });
    // No place name for Verona: the country, in the language asked for.
    expect(preview.clusters[1]).toMatchObject({
      suggestedTitle: 'Italien',
      titleSource: 'country',
      locationName: null,
    });
    expect(preview.clusters[3]).toMatchObject({ date: '2026-05-15', suggestedTitle: 'Venezia' });
    expect(reverseGeocode).toHaveBeenCalledTimes(2);
    expect(reverseGeocode).toHaveBeenCalledWith(String(VENICE.lat), String(VENICE.lng), 'de', {
      lane: 'interactive',
      timeoutMs: 8000,
      locality: true,
      signal: expect.any(AbortSignal),
    });
    expect(await countRows(orm, JourneyEntries, { journey: journey.id })).toBe(1);
    expect(t.realtime.broadcastToUserMock).not.toHaveBeenCalled();
  });

  it('JRNPHOTOS-SVC-002: a geocoder that fails names the group by its day, and the thresholds are the ones asked for', async () => {
    const { owner, journey } = await fixture();
    const a = await galleryPhoto(journey.id, owner.id, '2026-05-14T07:00:00Z', null);
    const b = await galleryPhoto(journey.id, owner.id, '2026-05-14T08:30:00Z', null);
    reverseGeocode.mockRejectedValue(new Error('down'));

    const preview = await svc.preview(owner.id, journey.id, {
      timezone: 'America/New_York',
      maxGapMinutes: 60,
      maxDistanceKm: 1,
      lang: 'en-GB',
    });

    expect(preview).toMatchObject({ maxGapMinutes: 60, maxDistanceKm: 1, withoutCaptureTime: 0 });
    expect(preview.clusters).toEqual([
      expect.objectContaining({
        photoIds: [a],
        date: '2026-05-14',
        startTime: '03:00',
        timezone: 'America/New_York',
        lat: null,
        countryCode: null,
        suggestedTitle: '14 May 2026',
        titleSource: 'date',
      }),
      expect.objectContaining({ photoIds: [b], startTime: '04:30' }),
    ]);
    expect(reverseGeocode).not.toHaveBeenCalled();

    const located = await galleryPhoto(journey.id, owner.id, '2026-05-16T07:00:00Z');
    const again = await svc.preview(owner.id, journey.id, {});
    expect(again.clusters.find((c) => c.photoIds.includes(located))).toMatchObject({
      titleSource: 'country',
      suggestedTitle: 'Italy',
    });
  });

  it('JRNPHOTOS-SVC-003: asks the geocoder about a bounded number of points and names the rest by country', async () => {
    const { owner, journey } = await fixture();
    // One group per day, each a few kilometres further east.
    const offsets = Array.from({ length: FROM_PHOTOS_MAX_GEOCODED + 2 }, (_, offset) => offset);
    await forEachInOrder(offsets, async (day) => {
      const date = new Date(Date.UTC(2026, 4, 1 + day, 7)).toISOString();
      await galleryPhoto(journey.id, owner.id, date, { lat: 45.0, lng: 9 + day * 0.05 });
    });
    const preview = await svc.preview(owner.id, journey.id, {});
    expect(reverseGeocode).toHaveBeenCalledTimes(FROM_PHOTOS_MAX_GEOCODED);
    expect(preview.clusters.filter((c) => c.titleSource === 'place')).toHaveLength(FROM_PHOTOS_MAX_GEOCODED);
    expect(preview.clusters.slice(-2).map((c) => c.titleSource)).toEqual(['country', 'country']);
  });

  it('stops naming places at the preview deadline even when a lookup is still waiting', async () => {
    const { owner, journey } = await fixture();
    await galleryPhoto(journey.id, owner.id, '2026-05-14T07:00:00Z');
    await galleryPhoto(journey.id, owner.id, '2026-05-15T07:00:00Z', VERONA);
    await galleryPhoto(journey.id, owner.id, '2026-05-16T07:00:00Z', { lat: 45.4, lng: 11.6 });
    await galleryPhoto(journey.id, owner.id, '2026-05-17T07:00:00Z', { lat: 45.4, lng: 11.0 });

    let signalStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      signalStarted = resolve;
    });
    reverseGeocode.mockImplementationOnce(() => {
      signalStarted();
      return new Promise((resolve) => setTimeout(() => resolve({ name: 'Venezia', address: null }), 7_500));
    });
    reverseGeocode.mockImplementationOnce(
      () => new Promise((resolve) => setTimeout(() => resolve({ name: 'Verona', address: null }), 7_500)),
    );
    reverseGeocode.mockImplementationOnce(() => new Promise(() => {}));

    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] });
    try {
      let preview: Awaited<ReturnType<JourneyEntriesFromPhotosService['preview']>> | undefined;
      const done = svc.preview(owner.id, journey.id, {}).then((result) => {
        preview = result;
      });
      await started;
      await vi.advanceTimersByTimeAsync(20_000);

      expect(preview?.clusters.map((cluster) => cluster.titleSource)).toEqual(['place', 'place', 'country', 'country']);
      expect(reverseGeocode).toHaveBeenCalledTimes(3);
      expect(reverseGeocode.mock.calls[2]?.[3]).toMatchObject({ signal: { aborted: true } });
      await done;
    } finally {
      vi.useRealTimers();
    }
  });

  it('JRNPHOTOS-SVC-004: only an editor may ask; a viewer is refused and a stranger does not learn the journey exists', async () => {
    const { editor, viewer, outsider, journey } = await fixture();
    await expect(svc.preview(editor.id, journey.id, {})).resolves.toMatchObject({ clusters: [] });
    expect(await refusal(svc.preview(viewer.id, journey.id, {}))).toEqual({ status: 403, error: 'Not allowed' });
    expect(await refusal(svc.preview(outsider.id, journey.id, {}))).toEqual({
      status: 404,
      error: 'Journey not found',
    });
    expect(await refusal(svc.preview(outsider.id, 999_999, {}))).toEqual({ status: 404, error: 'Journey not found' });
    expect(reverseGeocode).not.toHaveBeenCalled();
  });

  it('JRNPHOTOS-SVC-010: a place name found once is not asked again; a failed or empty lookup is', async () => {
    const { owner, journey } = await fixture();
    await galleryPhoto(journey.id, owner.id, '2026-05-14T07:00:00Z');
    await galleryPhoto(journey.id, owner.id, '2026-05-16T07:00:00Z', VERONA);
    reverseGeocode.mockImplementation(async (lat) =>
      Number(lat) < 45.436 ? { name: 'Venezia', address: null } : { name: null, address: null },
    );

    await svc.preview(owner.id, journey.id, { lang: 'it' });
    expect(reverseGeocode).toHaveBeenCalledTimes(2);
    // The gap changed: Venice comes from the cache, Verona (no name the first time) is asked again.
    const again = await svc.preview(owner.id, journey.id, { lang: 'it', maxGapMinutes: 60 });
    expect(reverseGeocode).toHaveBeenCalledTimes(3);
    expect(reverseGeocode).toHaveBeenLastCalledWith(String(VERONA.lat), String(VERONA.lng), 'it', expect.anything());
    expect(again.clusters[0]).toMatchObject({ locationName: 'Venezia', titleSource: 'place' });
    // Another language is another name.
    await svc.preview(owner.id, journey.id, { lang: 'de' });
    expect(reverseGeocode).toHaveBeenCalledTimes(5);

    reverseGeocode.mockClear().mockRejectedValue(new Error('down'));
    forgetFromPhotosPlaceNames();
    await svc.preview(owner.id, journey.id, {});
    await svc.preview(owner.id, journey.id, {});
    expect(reverseGeocode).toHaveBeenCalledTimes(4);
  });

  it('JRNPHOTOS-SVC-011: a capture time that does not read as one counts with the photos that have none', async () => {
    const { owner, journey } = await fixture();
    await galleryPhoto(journey.id, owner.id, 'sometime in May');
    await galleryPhoto(journey.id, owner.id, '');
    const kept = await galleryPhoto(journey.id, owner.id, '2026-05-14 07:00:00', null);

    const preview = await svc.preview(owner.id, journey.id, {});

    expect(preview.withoutCaptureTime).toBe(2);
    expect(preview.clusters).toEqual([expect.objectContaining({ photoIds: [kept], startTime: '07:00' })]);
  });
});

describe('JourneyEntriesFromPhotosService.create', () => {
  it('JRNPHOTOS-SVC-005: writes one draft per group with its photos, dated and placed by them, announced after the commit', async () => {
    const { owner, editor, journey } = await fixture();
    const a = await galleryPhoto(journey.id, owner.id, '2026-05-14T07:30:00Z');
    const b = await galleryPhoto(journey.id, owner.id, '2026-05-14T07:00:00Z', null);
    const c = await galleryPhoto(journey.id, owner.id, '2026-05-15T09:00:00Z', VERONA);

    const result = await svc.create(
      editor.id,
      journey.id,
      {
        groups: [{ photoIds: [a, b], title: 'Morning on San Marco', locationName: 'Venezia' }, { photoIds: [c] }],
        lang: 'de',
      },
      '11',
    );

    expect(result).toEqual({
      entries: [
        {
          id: expect.any(Number),
          title: 'Morning on San Marco',
          entry_date: '2026-05-14',
          entry_time: '09:00',
          photoCount: 2,
        },
        { id: expect.any(Number), title: 'Italien', entry_date: '2026-05-15', entry_time: '11:00', photoCount: 1 },
      ],
      skippedPhotoIds: [],
    });
    const [first, second] = result.entries;
    expect(await findRow(orm, JourneyEntries, { id: first?.id })).toMatchObject({
      author_id: editor.id,
      type: 'entry',
      is_draft: 1,
      location_name: 'Venezia',
      location_lat: VENICE.lat,
      location_lng: VENICE.lng,
      country_code: 'IT',
    });
    expect(await findRow(orm, JourneyEntries, { id: second?.id })).toMatchObject({ location_name: null, is_draft: 1 });
    // In the order they were taken.
    expect(await linksOf(first?.id ?? 0)).toEqual([b, a]);
    expect(await linksOf(second?.id ?? 0)).toEqual([c]);
    const created = t.realtime.broadcastToUserMock.mock.calls.filter(
      ([, event]) => event.type === 'journey:entry:created',
    );
    // Two entries, each to the owner and the two contributors, leaving out the asking tab.
    expect(created).toHaveLength(6);
    expect(created[0]).toEqual([expect.any(Number), expect.objectContaining({ journeyId: journey.id }), '11']);
  });

  it('JRNPHOTOS-SVC-006: a photo put on an entry meanwhile, named twice or from elsewhere is left out; existing entries stay as they were', async () => {
    const { owner, journey } = await fixture();
    const other = await makeJourney(orm, owner.id);
    const existing = await makeJourneyEntry(orm, journey.id, owner.id, { title: 'Arrival', updated_at: 5 });
    const meanwhile = await galleryPhoto(journey.id, owner.id, '2026-05-14T07:00:00Z');
    const free = await galleryPhoto(journey.id, owner.id, '2026-05-14T07:10:00Z');
    const foreign = await galleryPhoto(other.id, owner.id, '2026-05-14T07:20:00Z');
    const untimed = await galleryPhoto(journey.id, owner.id, null);
    const onlyLinked = await galleryPhoto(journey.id, owner.id, '2026-05-16T07:00:00Z');
    const preview = await svc.preview(owner.id, journey.id, {});
    expect(preview.clusters.flatMap((cluster) => cluster.photoIds)).toEqual([meanwhile, free, onlyLinked]);
    await insertRow(orm, JourneyEntryPhotos, {
      entry: existing.id,
      journeyPhoto: meanwhile,
      sort_order: 0,
      created_at: 0,
    });
    await insertRow(orm, JourneyEntryPhotos, {
      entry: existing.id,
      journeyPhoto: onlyLinked,
      sort_order: 1,
      created_at: 0,
    });

    const result = await svc.create(owner.id, journey.id, {
      groups: [
        { photoIds: [meanwhile, free, foreign, untimed], title: 'Venice' },
        { photoIds: [free], title: 'Twice' },
        { photoIds: [onlyLinked], title: 'Nothing left' },
      ],
    });

    expect(result.entries).toEqual([expect.objectContaining({ title: 'Venice', photoCount: 1 })]);
    expect(result.skippedPhotoIds).toEqual([meanwhile, foreign, untimed, free, onlyLinked]);
    expect(await linksOf(result.entries[0]?.id ?? 0)).toEqual([free]);
    expect(await linksOf(existing.id)).toEqual([meanwhile, onlyLinked]);
    expect(await findRow(orm, JourneyEntries, { id: existing.id })).toMatchObject({ title: 'Arrival', updated_at: 5 });
    expect(await countRows(orm, JourneyEntries, { journey: journey.id })).toBe(2);
  });

  it('JRNPHOTOS-SVC-007: a failure halfway leaves no entry and no link behind, and announces nothing', async () => {
    const { owner, journey } = await fixture();
    const a = await galleryPhoto(journey.id, owner.id, '2026-05-14T07:00:00Z');
    const b = await galleryPhoto(journey.id, owner.id, '2026-05-15T07:00:00Z');
    const domain = t.get(JourneyDomainService);
    const real = domain.createEntry.bind(domain);
    let calls = 0;
    vi.spyOn(domain, 'createEntry').mockImplementation(async (...args) => {
      calls++;
      if (calls === 2) throw new Error('disk full');
      return await real(...args);
    });

    await expect(svc.create(owner.id, journey.id, { groups: [{ photoIds: [a] }, { photoIds: [b] }] })).rejects.toThrow(
      'disk full',
    );

    expect(await countRows(orm, JourneyEntries, { journey: journey.id })).toBe(0);
    expect(await countRows(orm, JourneyEntryPhotos)).toBe(0);
    expect(t.realtime.broadcastToUserMock).not.toHaveBeenCalled();
  });

  it('returns a committed draft even if the realtime notification fails', async () => {
    const { owner, journey } = await fixture();
    const photoId = await galleryPhoto(journey.id, owner.id, '2026-05-14T07:00:00Z');
    vi.spyOn(t.get(JourneyDomainService), 'broadcastJourneyEvent').mockRejectedValueOnce(new Error('realtime offline'));

    const result = await svc.create(owner.id, journey.id, { groups: [{ photoIds: [photoId] }] });

    expect(result.entries).toEqual([expect.objectContaining({ photoCount: 1 })]);
    expect(await linksOf(result.entries[0]?.id ?? 0)).toEqual([photoId]);
  });

  it('JRNPHOTOS-SVC-008: only an editor may create; a viewer and a stranger write nothing', async () => {
    const { viewer, outsider, journey, owner } = await fixture();
    const a = await galleryPhoto(journey.id, owner.id, '2026-05-14T07:00:00Z');
    const body = { groups: [{ photoIds: [a] }] };
    expect(await refusal(svc.create(viewer.id, journey.id, body))).toEqual({ status: 403, error: 'Not allowed' });
    expect(await refusal(svc.create(outsider.id, journey.id, body))).toEqual({
      status: 404,
      error: 'Journey not found',
    });
    expect(await countRows(orm, JourneyEntries)).toBe(0);
  });

  it('JRNPHOTOS-SVC-009: a create whose photos are all gone writes nothing and says so', async () => {
    const { owner, journey } = await fixture();
    const result = await svc.create(owner.id, journey.id, { groups: [{ photoIds: [424242] }] });
    expect(result).toEqual({ entries: [], skippedPhotoIds: [424242] });
    expect(t.realtime.broadcastToUserMock).not.toHaveBeenCalled();
  });
});
