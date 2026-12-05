import {
  journeyGpxImportRequestSchema,
  journeyRecordedDaySchema,
  journeyRecordingDateSchema,
  journeyRecordingDeleteQuerySchema,
  journeyRecordingPreviewRequestSchema,
  journeyRecordingSaveRequestSchema,
  oneRecordingPerDay,
  recordingStats,
} from './journey-recordings.schema';

import { describe, expect, it } from 'vitest';

const HASH = 'a'.repeat(64);

describe('journeyRecordingDateSchema', () => {
  it('JRNREC-SCHEMA-001: takes a calendar day and refuses one that does not exist or is spelt otherwise', () => {
    expect(journeyRecordingDateSchema.safeParse('2026-05-14').success).toBe(true);
    expect(journeyRecordingDateSchema.safeParse('2024-02-29').success).toBe(true);
    expect(journeyRecordingDateSchema.safeParse('2026-02-30').success).toBe(false);
    expect(journeyRecordingDateSchema.safeParse('2026-5-14').success).toBe(false);
    expect(journeyRecordingDateSchema.safeParse('2026-05-14T00:00:00Z').success).toBe(false);
  });
});

describe('journeyRecordingPreviewRequestSchema', () => {
  it('JRNREC-SCHEMA-002: an offset within the zones there are, the source zone optional', () => {
    expect(journeyRecordingPreviewRequestSchema.safeParse({ date: '2026-05-14', utcOffsetMinutes: 120 }).success).toBe(
      true,
    );
    expect(
      journeyRecordingPreviewRequestSchema.safeParse({
        date: '2026-05-14',
        utcOffsetMinutes: -720,
        useSourceOffset: true,
      }).success,
    ).toBe(true);
    expect(journeyRecordingPreviewRequestSchema.safeParse({ date: '2026-05-14', utcOffsetMinutes: 841 }).success).toBe(
      false,
    );
    expect(journeyRecordingPreviewRequestSchema.safeParse({ date: '2026-05-14', utcOffsetMinutes: 90.5 }).success).toBe(
      false,
    );
    expect(journeyRecordingPreviewRequestSchema.safeParse({ date: '2026-05-14' }).success).toBe(false);
  });
});

describe('journeyRecordingSaveRequestSchema', () => {
  it('JRNREC-SCHEMA-003: names the hash of the preview it confirms, replacing only when asked', () => {
    expect(journeyRecordingSaveRequestSchema.parse({ utcOffsetMinutes: 0, expectedHash: HASH })).toEqual({
      utcOffsetMinutes: 0,
      expectedHash: HASH,
    });
    expect(
      journeyRecordingSaveRequestSchema.safeParse({ utcOffsetMinutes: 0, expectedHash: HASH, replace: true }).success,
    ).toBe(true);
    expect(journeyRecordingSaveRequestSchema.safeParse({ utcOffsetMinutes: 0, expectedHash: 'abc' }).success).toBe(
      false,
    );
    expect(journeyRecordingSaveRequestSchema.safeParse({ utcOffsetMinutes: 0 }).success).toBe(false);
  });
});

describe('recordingStats', () => {
  it('JRNREC-SCHEMA-004: adds up the pieces, prefers the distance Dawarich measured and counts the gaps between them', () => {
    const stats = recordingStats([
      {
        points: [
          [45.434, 12.3388],
          [45.4345, 12.3392],
        ],
        mode: 'walking',
        startedAt: '2026-05-14T09:00:00+02:00',
        endedAt: '2026-05-14T09:20:00+02:00',
        distanceMeters: 1200,
      },
      // Starts a hair from where the walk ended: the recording joins up here.
      {
        points: [
          [45.43451, 12.33921],
          [45.44, 12.35],
        ],
        mode: 'boat',
        startedAt: '2026-05-14T09:30:00+02:00',
        endedAt: '2026-05-14T10:00:00+02:00',
        distanceMeters: null,
      },
      // Kilometres away from the boat's end: a stretch with no recording.
      {
        points: [
          [45.5, 12.4],
          [45.501, 12.401],
        ],
        mode: 'walking',
        startedAt: '2026-05-14T15:00:00+02:00',
        endedAt: '2026-05-14T15:10:00+02:00',
        distanceMeters: 150,
      },
    ]);

    expect(stats.segmentCount).toBe(3);
    expect(stats.pointCount).toBe(6);
    expect(stats.gapCount).toBe(1);
    expect(stats.modes).toEqual(['walking', 'boat']);
    expect(stats.firstAt).toBe('2026-05-14T09:00:00+02:00');
    expect(stats.lastAt).toBe('2026-05-14T15:10:00+02:00');
    // 1200 + the boat line's own length (about 1 km) + 150, and never the gap.
    expect(stats.distanceMeters).toBeGreaterThan(2350);
    expect(stats.distanceMeters).toBeLessThan(2450);
  });

  it('JRNREC-SCHEMA-005: an empty day covers nothing', () => {
    expect(recordingStats([])).toEqual({
      distanceMeters: 0,
      pointCount: 0,
      segmentCount: 0,
      gapCount: 0,
      modes: [],
      firstAt: null,
      lastAt: null,
    });
  });
});

describe('journeyRecordedDaySchema', () => {
  it('JRNREC-SCHEMA-006: reads a day kept from a GPX file, its pieces as tracks', () => {
    const day = {
      id: 1,
      date: '2026-05-14',
      source: 'gpx',
      sourceKind: 'tracks',
      utcOffsetMinutes: 120,
      window: { from: '2026-05-13T22:00:00.000Z', to: '2026-05-14T22:00:00.000Z' },
      segments: [],
      stats: recordingStats([]),
      truncated: false,
      provisional: false,
      fetchedAt: '2026-05-15T08:00:00.000Z',
      contentHash: HASH,
      importedBy: null,
      savedAt: '2026-05-15T08:00:00.000Z',
    };
    expect(journeyRecordedDaySchema.safeParse(day).success).toBe(true);
    expect(journeyRecordedDaySchema.safeParse({ ...day, source: 'strava' }).success).toBe(false);
  });
});

describe('oneRecordingPerDay', () => {
  it('JRNREC-SCHEMA-007: keeps one day per date, the GPX one where both sources kept it, earliest first', () => {
    const days = [
      { date: '2026-05-15', source: 'dawarich' as const, id: 1 },
      { date: '2026-05-14', source: 'gpx' as const, id: 2 },
      { date: '2026-05-14', source: 'dawarich' as const, id: 3 },
      { date: '2026-05-16', source: 'gpx' as const, id: 4 },
      { date: '2026-05-16', source: 'dawarich' as const, id: 5 },
    ];
    expect(oneRecordingPerDay(days).map((day) => day.id)).toEqual([2, 1, 4]);
    expect(oneRecordingPerDay([])).toEqual([]);
  });
});

describe('journeyGpxImportRequestSchema', () => {
  it('JRNREC-SCHEMA-008: reads the multipart fields, the offset as whole minutes within the zones there are', () => {
    expect(journeyGpxImportRequestSchema.parse({})).toEqual({});
    expect(journeyGpxImportRequestSchema.parse({ date: '2026-05-14', utcOffsetMinutes: '-300' })).toEqual({
      date: '2026-05-14',
      utcOffsetMinutes: -300,
    });
    expect(journeyGpxImportRequestSchema.safeParse({ utcOffsetMinutes: '900' }).success).toBe(false);
    expect(journeyGpxImportRequestSchema.safeParse({ utcOffsetMinutes: '1.5' }).success).toBe(false);
    expect(journeyGpxImportRequestSchema.safeParse({ utcOffsetMinutes: 'abc' }).success).toBe(false);
    expect(journeyGpxImportRequestSchema.safeParse({ date: '2026-02-30' }).success).toBe(false);
  });
});

describe('journeyRecordingDeleteQuerySchema', () => {
  it('JRNREC-SCHEMA-009: names a known source or none', () => {
    expect(journeyRecordingDeleteQuerySchema.parse({})).toEqual({});
    expect(journeyRecordingDeleteQuerySchema.parse({ source: 'gpx' })).toEqual({ source: 'gpx' });
    expect(journeyRecordingDeleteQuerySchema.safeParse({ source: 'strava' }).success).toBe(false);
  });
});
