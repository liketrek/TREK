/**
 * JourneyGpxImportService (#3085): the days of a GPX file kept by a journey
 * beside the ones taken over from Dawarich. The suite takes the service from
 * its module over a snapshot test db, so the journey access, the GPX reader,
 * the kept rows and the broadcasts are the real ones.
 *
 * What it pins: a file is cut into the local days of where it was recorded
 * and kept with source gpx; read again it replaces only the GPX version of
 * its days, leaves an unchanged day and every Dawarich day alone; nothing is
 * written for a file that is not GPX, has no times or holds nothing on the
 * asked day; only an editor may; dropping a day names its source.
 */
import { JourneyRecordedDays } from '../../../src/db/entities/JourneyRecordedDays.entity';
import { DomainError } from '../../../src/nest/common/domain-error';
import { JourneyGpxImportService } from '../../../src/nest/journey-recordings/journey-gpx-import.service';
import { JourneyRecordingsModule } from '../../../src/nest/journey-recordings/journey-recordings.module';
import { JourneyRecordingsService } from '../../../src/nest/journey-recordings/journey-recordings.service';
import { JourneyRecordedDaysService } from '../../../src/nest/journey/journey-recorded-days.service';
import { createSnapshotTestDb } from '../../helpers/db-mock';
import { addJourneyContributor, makeJourney } from '../../helpers/factories/journeys';
import { countRows, findRows } from '../../helpers/factories/rows';
import { setAddonEnabled } from '../../helpers/factories/settings';
import { makeUser } from '../../helpers/factories/users';
import { resetTestDb } from '../../helpers/test-db';
import { createTestModule, type TestModule } from '../../helpers/test-module';
import { createTestOrm, type TestOrm } from '../../helpers/test-orm';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;
let orm: TestOrm;
let svc: JourneyGpxImportService;
let recordings: JourneyRecordingsService;
let kept: JourneyRecordedDaysService;

beforeAll(async () => {
  t = await createTestModule({ db, imports: [JourneyRecordingsModule] });
  svc = t.get(JourneyGpxImportService);
  recordings = t.get(JourneyRecordingsService);
  kept = t.get(JourneyRecordedDaysService);
  orm = await createTestOrm(db);
});
beforeEach(async () => {
  resetTestDb(db);
  orm.clear();
  t.realtime.reset();
  await setAddonEnabled(orm, 'journey', true);
  // A GPX file needs no Dawarich at all.
  await setAddonEnabled(orm, 'dawarich', false);
});
afterAll(async () => {
  await orm.close();
  await t.close();
  db.close();
});

type Pt = [number, number, string | null];

/** A GPX document of the given track segments, a point being `[lat, lng, time]`. */
function gpx(...segments: Pt[][]): Buffer {
  const seg = (points: Pt[]) =>
    `<trkseg>${points
      .map(([lat, lng, time]) => `<trkpt lat="${lat}" lon="${lng}">${time ? `<time>${time}</time>` : ''}</trkpt>`)
      .join('')}</trkseg>`;
  return Buffer.from(`<?xml version="1.0"?><gpx version="1.1"><trk>${segments.map(seg).join('')}</trk></gpx>`);
}

/** A drive through the Veneto on the 14th and the 15th, in UTC; local time is two hours ahead. */
const TWO_DAYS = gpx(
  [
    [45.43, 12.33, '2026-05-14T08:00:00Z'],
    [45.44, 12.34, '2026-05-14T08:05:00Z'],
    [45.45, 12.35, '2026-05-14T08:10:00Z'],
  ],
  [
    [45.5, 11.9, '2026-05-15T07:00:00Z'],
    [45.51, 11.91, '2026-05-15T07:05:00Z'],
    [45.51, 11.92, null],
  ],
);

async function fixture() {
  const { user: owner } = await makeUser(orm, { username: 'marta' });
  const { user: editor } = await makeUser(orm, { username: 'jonas' });
  const { user: viewer } = await makeUser(orm);
  const { user: outsider } = await makeUser(orm);
  const journey = await makeJourney(orm, owner.id, { title: 'Veneto' });
  await addJourneyContributor(orm, journey.id, editor.id, 'editor');
  await addJourneyContributor(orm, journey.id, viewer.id, 'viewer');
  return { owner, editor, viewer, outsider, journey };
}

async function refusal(promise: Promise<unknown>): Promise<{ status: number; body: Record<string, unknown> }> {
  const err = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(DomainError);
  return { status: (err as DomainError).getStatus(), body: (err as DomainError).toBody() };
}

/** The day Dawarich kept for the 14th, to see that a GPX file never touches it. */
async function keepFromDawarich(journeyId: number, userId: number) {
  await kept.keep(
    journeyId,
    userId,
    {
      date: '2026-05-14',
      sourceKind: 'points',
      utcOffsetMinutes: 120,
      window: { from: '2026-05-13T22:00:00.000Z', to: '2026-05-14T22:00:00.000Z' },
      segments: [
        {
          points: [
            [45.434, 12.3388],
            [45.4364, 12.3218],
          ],
          mode: 'walking',
          startedAt: '2026-05-14T09:00:00+02:00',
          endedAt: '2026-05-14T09:40:00+02:00',
          distanceMeters: 1500,
        },
      ],
      truncated: false,
      fetchedAt: '2026-05-15T07:00:00.000Z',
      contentHash: 'd'.repeat(64),
    },
    false,
  );
}

describe('JourneyGpxImportService.importGpx', () => {
  it('JRNGPX-SVC-001: keeps one GPX day per local day the file covers and tells everyone on the journey', async () => {
    const f = await fixture();

    const result = await svc.importGpx(f.editor.id, f.journey.id, TWO_DAYS, {}, 'sock-1');

    expect(result.untimedPoints).toBe(1);
    expect(result.days.map(({ day, outcome }) => [day.date, day.source, day.sourceKind, outcome])).toEqual([
      ['2026-05-14', 'gpx', 'tracks', 'created'],
      ['2026-05-15', 'gpx', 'tracks', 'created'],
    ]);
    expect(result.days[0]?.day).toMatchObject({
      utcOffsetMinutes: 120,
      window: { from: '2026-05-13T22:00:00.000Z', to: '2026-05-14T22:00:00.000Z' },
      stats: { segmentCount: 1, firstAt: '2026-05-14T08:00:00.000Z', lastAt: '2026-05-14T08:10:00.000Z' },
      importedBy: { username: 'jonas' },
      truncated: false,
      provisional: false,
    });
    const rows = await findRows(orm, JourneyRecordedDays, { journey: f.journey.id }, { local_date: 'asc' });
    expect(rows.map((row) => [row.local_date, row.source])).toEqual([
      ['2026-05-14', 'gpx'],
      ['2026-05-15', 'gpx'],
    ]);
    const told = t.realtime.broadcastToUserMock.mock.calls.filter(([userId]) => userId === f.viewer.id);
    expect(told.map(([, event]) => event)).toEqual(
      expect.arrayContaining([
        { type: 'journey:recording:updated', journeyId: f.journey.id, date: '2026-05-14' },
        { type: 'journey:recording:updated', journeyId: f.journey.id, date: '2026-05-15' },
      ]),
    );
    expect(told).toHaveLength(2);
    expect(told.every(([, , socket]) => socket === 'sock-1')).toBe(true);
  });

  it('JRNGPX-SVC-002: read again, a file replaces only the GPX version of its days and never a Dawarich day', async () => {
    const f = await fixture();
    await keepFromDawarich(f.journey.id, f.owner.id);
    await svc.importGpx(f.owner.id, f.journey.id, TWO_DAYS, {});
    t.realtime.reset();

    const same = await svc.importGpx(f.owner.id, f.journey.id, TWO_DAYS, {});
    expect(same.days.map(({ outcome }) => outcome)).toEqual(['unchanged', 'unchanged']);
    expect(t.realtime.broadcastToUserMock).not.toHaveBeenCalled();

    const longer = gpx([
      [45.43, 12.33, '2026-05-14T08:00:00Z'],
      [45.44, 12.34, '2026-05-14T08:05:00Z'],
      [45.46, 12.37, '2026-05-14T08:20:00Z'],
    ]);
    const replaced = await svc.importGpx(f.owner.id, f.journey.id, longer, {});
    expect(replaced.days.map(({ day, outcome }) => [day.date, outcome])).toEqual([['2026-05-14', 'replaced']]);

    expect(await countRows(orm, JourneyRecordedDays, { journey: f.journey.id })).toBe(3);
    const dawarich = await kept.find(f.journey.id, '2026-05-14');
    expect(dawarich).toMatchObject({ source: 'dawarich', contentHash: 'd'.repeat(64), sourceKind: 'points' });
    expect((await kept.find(f.journey.id, '2026-05-15', 'gpx'))?.stats.segmentCount).toBe(1);
  });

  it('JRNGPX-SVC-003: one day of the file with date, every day in one zone the caller fixes with utcOffsetMinutes', async () => {
    const f = await fixture();

    // Ten hours west of UTC, the file's mornings are the evenings before.
    const fixed = await svc.importGpx(f.owner.id, f.journey.id, TWO_DAYS, { utcOffsetMinutes: -600 });
    expect(fixed.days.map(({ day }) => [day.date, day.utcOffsetMinutes, day.window.from])).toEqual([
      ['2026-05-13', -600, '2026-05-13T10:00:00.000Z'],
      ['2026-05-14', -600, '2026-05-14T10:00:00.000Z'],
    ]);

    const one = await svc.importGpx(f.owner.id, f.journey.id, TWO_DAYS, { date: '2026-05-15' });
    expect(one.days.map(({ day, outcome }) => [day.date, day.utcOffsetMinutes, outcome])).toEqual([
      ['2026-05-15', 120, 'created'],
    ]);
  });

  it('JRNGPX-SVC-004: a day asked for that the file does not cover writes nothing', async () => {
    const f = await fixture();
    expect(await refusal(svc.importGpx(f.owner.id, f.journey.id, TWO_DAYS, { date: '2026-05-20' }))).toEqual({
      status: 422,
      body: { error: 'The GPX file recorded nothing on that day', code: 'recording_empty' },
    });
    expect(await countRows(orm, JourneyRecordedDays, {})).toBe(0);
  });

  it('JRNGPX-SVC-005: refuses a file that is not GPX, declares a DOCTYPE or has no times, writing nothing', async () => {
    const f = await fixture();
    const unreadable = { status: 422, body: { error: 'The file is not a GPX file', code: 'gpx_unreadable' } };
    expect(await refusal(svc.importGpx(f.owner.id, f.journey.id, Buffer.from('<kml/>'), {}))).toEqual(unreadable);
    const doctype = Buffer.from('<?xml version="1.0"?><!DOCTYPE gpx [<!ENTITY x "y">]><gpx><trk/></gpx>');
    expect(await refusal(svc.importGpx(f.owner.id, f.journey.id, doctype, {}))).toEqual(unreadable);
    const drawn = gpx([
      [45.43, 12.33, null],
      [45.44, 12.34, null],
    ]);
    expect(await refusal(svc.importGpx(f.owner.id, f.journey.id, drawn, {}))).toEqual({
      status: 422,
      body: { error: 'The GPX file holds no track points with times', code: 'gpx_no_times' },
    });
    expect(await countRows(orm, JourneyRecordedDays, {})).toBe(0);
    expect(t.realtime.broadcastToUserMock).not.toHaveBeenCalled();
  });

  it('JRNGPX-SVC-006: refuses a stranger with 404 and a viewer with 403 before reading the file', async () => {
    const f = await fixture();
    expect(await refusal(svc.importGpx(f.outsider.id, f.journey.id, TWO_DAYS, {}))).toEqual({
      status: 404,
      body: { error: 'Journey not found' },
    });
    expect(await refusal(svc.importGpx(f.viewer.id, f.journey.id, TWO_DAYS, {}))).toEqual({
      status: 403,
      body: { error: 'Not allowed' },
    });
    expect(await countRows(orm, JourneyRecordedDays, {})).toBe(0);
  });

  it('JRNGPX-SVC-007: refuses a file that covers more days than a journey takes at once', async () => {
    const f = await fixture();
    const days = Array.from({ length: 121 }, (_, i) => {
      const day = new Date(Date.UTC(2026, 0, 1 + i, 10)).toISOString();
      const later = new Date(Date.UTC(2026, 0, 1 + i, 10, 5)).toISOString();
      return [
        [45.43, 12.33, day],
        [45.44, 12.34, later],
      ] as Pt[];
    });
    expect(await refusal(svc.importGpx(f.owner.id, f.journey.id, gpx(...days), {}))).toEqual({
      status: 422,
      body: { error: 'A GPX file may cover at most 120 days', code: 'gpx_too_many_days' },
    });
    expect(await countRows(orm, JourneyRecordedDays, {})).toBe(0);
  });
});

describe('JourneyRecordingsService.remove by source', () => {
  it('JRNGPX-SVC-008: drops the GPX day and leaves the Dawarich one of the same date, and the other way round', async () => {
    const f = await fixture();
    await keepFromDawarich(f.journey.id, f.owner.id);
    await svc.importGpx(f.owner.id, f.journey.id, TWO_DAYS, {});

    await recordings.remove(f.editor.id, f.journey.id, '2026-05-14', undefined, 'gpx');
    expect(await kept.find(f.journey.id, '2026-05-14', 'gpx')).toBeNull();
    expect(await kept.find(f.journey.id, '2026-05-14')).not.toBeNull();

    expect((await refusal(recordings.remove(f.editor.id, f.journey.id, '2026-05-14', undefined, 'gpx'))).status).toBe(
      404,
    );
    await recordings.remove(f.editor.id, f.journey.id, '2026-05-15', undefined, 'gpx');
    await recordings.remove(f.editor.id, f.journey.id, '2026-05-14');
    expect(await countRows(orm, JourneyRecordedDays, {})).toBe(0);
  });
});
