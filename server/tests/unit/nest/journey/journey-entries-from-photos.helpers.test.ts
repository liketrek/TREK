/**
 * The pure half of journal entries from gallery photos (#1920): the local
 * clock each photo is read on, the groups a journey's photos fall into, what
 * a group becomes and the title it gets without a place name.
 */
import {
  captureInstant,
  carriedOffsetMinutes,
  centroid,
  clusterCaptures,
  fallbackTitle,
  intlLanguage,
  isLocated,
  localCaptures,
  summarizeCluster,
  type FromPhotosPhoto,
} from '../../../../src/nest/journey/journey-entries-from-photos.helpers';
import { JOURNEY_FROM_PHOTOS_MAX_PHOTOS_PER_GROUP } from '@trek/shared';

import { describe, expect, it } from 'vitest';

const VENICE = { lat: 45.4341, lng: 12.3388 };
const MURANO = { lat: 45.4586, lng: 12.3536 };
const VERONA = { lat: 45.4384, lng: 10.9916 };
const TOKYO = { lat: 35.6812, lng: 139.7671 };

let nextId = 1;
function photo(takenAt: string, where: { lat: number; lng: number } | null, over: Partial<FromPhotosPhoto> = {}) {
  return {
    id: nextId++,
    takenAt,
    lat: where?.lat ?? null,
    lng: where?.lng ?? null,
    mediaType: 'image',
    ...over,
  };
}

const THRESHOLDS = { maxGapMinutes: 180, maxDistanceKm: 20 };
const groups = (photos: FromPhotosPhoto[], fallback: string | null = null, thresholds = THRESHOLDS) =>
  clusterCaptures(localCaptures(photos, fallback), thresholds).map((cluster) => cluster.map((c) => c.id));

describe('carriedOffsetMinutes', () => {
  it('JRNPHOTOS-HELP-001: reads an offset after the clock time, never a Z, a date alone or an offset out of range', () => {
    expect(carriedOffsetMinutes('2026-05-14T09:10:00+02:00')).toBe(120);
    expect(carriedOffsetMinutes('2026-05-14T09:10:00.123-0530')).toBe(-330);
    expect(carriedOffsetMinutes('2026-05-14T09:10+05:45')).toBe(345);
    expect(carriedOffsetMinutes('2026-05-14T09:10:00Z')).toBeNull();
    expect(carriedOffsetMinutes('2026-05-14T09:10:00')).toBeNull();
    expect(carriedOffsetMinutes('2026-05-14')).toBeNull();
    expect(carriedOffsetMinutes('2026-05-14T09:10:00+15:00')).toBeNull();
    expect(carriedOffsetMinutes('2026-05-14T09:10:00+02:75')).toBeNull();
    // SQL's spelling, a space between day and time.
    expect(carriedOffsetMinutes('2026-05-14 09:10:00+02:00')).toBe(120);
  });
});

describe('captureInstant', () => {
  it("JRNPHOTOS-HELP-020: a capture time without a zone is UTC, whatever the server's own clock", () => {
    const utc = Date.UTC(2026, 4, 14, 23, 30);
    expect(captureInstant('2026-05-14T23:30:00Z')).toBe(utc);
    expect(captureInstant('2026-05-14T23:30:00')).toBe(utc);
    expect(captureInstant('2026-05-14 23:30')).toBe(utc);
    expect(captureInstant(' 2026-05-14T23:30:00.000 ')).toBe(utc);
    expect(captureInstant('2026-05-15 01:30:00+02:00')).toBe(utc);
    expect(captureInstant('not a date')).toBeNaN();
  });

  it('JRNPHOTOS-HELP-021: a zoneless capture time lands on the same local day as its UTC spelling', () => {
    const [zoneless] = localCaptures([photo('2026-05-14T22:30:00', TOKYO)], null);
    const [utc] = localCaptures([photo('2026-05-14T22:30:00Z', TOKYO)], null);
    expect(zoneless).toMatchObject({ date: '2026-05-15', time: '07:30', zone: 'Asia/Tokyo' });
    expect(zoneless?.instant).toBe(utc?.instant);
  });
});

describe('isLocated', () => {
  it('JRNPHOTOS-HELP-002: a position is a finite pair on the globe that is not 0,0', () => {
    expect(isLocated(45.4, 12.3)).toBe(true);
    expect(isLocated(0, 12.3)).toBe(true);
    expect(isLocated(0, 0)).toBe(false);
    expect(isLocated(null, 12.3)).toBe(false);
    expect(isLocated(45.4, null)).toBe(false);
    expect(isLocated(91, 12.3)).toBe(false);
    expect(isLocated(45.4, 181)).toBe(false);
    expect(isLocated(Number.NaN, 12.3)).toBe(false);
  });
});

describe('localCaptures', () => {
  it('JRNPHOTOS-HELP-003: the offset a capture time carries wins over the place it was taken', () => {
    const [capture] = localCaptures([photo('2026-05-14T23:30:00+02:00', TOKYO)], 'America/New_York');
    expect(capture).toMatchObject({ date: '2026-05-14', time: '23:30', zone: 'UTC+02:00', located: true });
    const [west] = localCaptures([photo('2026-05-14T01:00:00-05:30', null)], null);
    expect(west).toMatchObject({ date: '2026-05-14', time: '01:00', zone: 'UTC-05:30', located: false });
  });

  it('JRNPHOTOS-HELP-004: a UTC capture time is read in the zone of the place, across midnight', () => {
    // 22:30 UTC is 07:30 the next morning in Tokyo.
    const [capture] = localCaptures([photo('2026-05-14T22:30:00Z', TOKYO)], 'Europe/Berlin');
    expect(capture).toMatchObject({ date: '2026-05-15', time: '07:30', zone: 'Asia/Tokyo' });
  });

  it('JRNPHOTOS-HELP-005: a photo without a position borrows the zone of the nearest geotagged one within three days', () => {
    const near = photo('2026-05-15T12:00:00Z', null);
    const far = photo('2026-05-25T22:00:00Z', null);
    const captures = localCaptures(
      [photo('2026-05-14T01:00:00Z', VENICE), photo('2026-05-15T23:00:00Z', TOKYO), near, far],
      'America/New_York',
    );
    const byId = new Map(captures.map((c) => [c.id, c]));
    // Nearer in time to the Tokyo photo than to the Venice one.
    expect(byId.get(near.id)).toMatchObject({ zone: 'Asia/Tokyo', date: '2026-05-15', time: '21:00' });
    // Eleven days from any geotagged photo: the caller's zone.
    expect(byId.get(far.id)).toMatchObject({ zone: 'America/New_York', date: '2026-05-25', time: '18:00' });
  });

  it('JRNPHOTOS-HELP-006: without any zone to go on the day is read in UTC, and a time that does not parse is left out', () => {
    const lost = photo('2026-05-14T23:30:00Z', null);
    const captures = localCaptures(
      [lost, photo('not a time', VENICE), photo('2026-05-14T10:00:00Z', { lat: 0, lng: 0 })],
      null,
    );
    expect(captures).toHaveLength(2);
    expect(captures[0]).toMatchObject({ id: lost.id, zone: 'UTC', date: '2026-05-14', time: '23:30' });
    expect(captures[1]).toMatchObject({ zone: 'UTC', located: false });
  });

  it('JRNPHOTOS-HELP-007: an unknown fallback zone falls back to UTC instead of failing', () => {
    const [capture] = localCaptures([photo('2026-05-14T23:30:00Z', null)], 'Mars/Olympus');
    expect(capture).toMatchObject({ zone: 'UTC', date: '2026-05-14', time: '23:30' });
  });
});

describe('clusterCaptures', () => {
  it('JRNPHOTOS-HELP-008: photos of one place on one morning are one group, in the order they were taken', () => {
    const a = photo('2026-05-14T08:10:00Z', VENICE);
    const b = photo('2026-05-14T07:10:00Z', VENICE);
    const c = photo('2026-05-14T09:40:00Z', MURANO);
    expect(groups([a, b, c])).toEqual([[b.id, a.id, c.id]]);
  });

  it('JRNPHOTOS-HELP-009: the local midnight splits a group, even at the same place and minutes apart', () => {
    // 21:50 and 22:10 UTC are 23:50 and 00:10 in Venice.
    const late = photo('2026-05-14T21:50:00Z', VENICE);
    const early = photo('2026-05-14T22:10:00Z', VENICE);
    const captures = localCaptures([late, early], null);
    expect(captures.map((c) => c.date)).toEqual(['2026-05-14', '2026-05-15']);
    expect(groups([late, early])).toEqual([[late.id], [early.id]]);
  });

  it('JRNPHOTOS-HELP-010: a gap longer than the threshold starts a new group, a shorter one does not', () => {
    const morning = photo('2026-05-14T07:00:00Z', VENICE);
    const later = photo('2026-05-14T09:59:00Z', VENICE);
    const evening = photo('2026-05-14T13:00:00Z', VENICE);
    expect(groups([morning, later, evening])).toEqual([[morning.id, later.id], [evening.id]]);
    expect(groups([morning, later, evening], null, { maxGapMinutes: 60, maxDistanceKm: 20 })).toEqual([
      [morning.id],
      [later.id],
      [evening.id],
    ]);
  });

  it('JRNPHOTOS-HELP-011: a distance longer than the threshold starts a new group within the hour', () => {
    const venice = photo('2026-05-14T07:00:00Z', VENICE);
    const verona = photo('2026-05-14T07:45:00Z', VERONA);
    expect(groups([venice, verona])).toEqual([[venice.id], [verona.id]]);
    expect(groups([venice, verona], null, { maxGapMinutes: 180, maxDistanceKm: 200 })).toEqual([
      [venice.id, verona.id],
    ]);
  });

  it('JRNPHOTOS-HELP-012: a photo without a position joins the group of its day nearest in time and never splits one', () => {
    const v1 = photo('2026-05-14T07:00:00Z', VENICE);
    const inside = photo('2026-05-14T07:20:00Z', null);
    const v2 = photo('2026-05-14T07:40:00Z', VENICE);
    const r1 = photo('2026-05-14T08:30:00Z', VERONA);
    const nearVerona = photo('2026-05-14T08:20:00Z', null);
    const longAfter = photo('2026-05-14T18:00:00Z', null);
    expect(groups([v1, inside, v2, r1, nearVerona, longAfter])).toEqual([
      [v1.id, inside.id, v2.id],
      [nearVerona.id, r1.id, longAfter.id],
    ]);
  });

  it('assigns consecutive photos around a cutoff using the original geotagged times', () => {
    const venice = photo('2026-05-14T07:00:00Z', VENICE);
    const verona = photo('2026-05-14T08:00:00Z', VERONA);
    const halfway = photo('2026-05-14T07:30:00Z', null);
    const closerToVerona = photo('2026-05-14T07:31:00Z', null);

    expect(groups([venice, verona, halfway, closerToVerona])).toEqual([
      [venice.id, halfway.id],
      [closerToVerona.id, verona.id],
    ]);
  });

  it('JRNPHOTOS-HELP-013: a day with no geotagged photo is cut by time alone', () => {
    const a = photo('2026-05-14T07:00:00Z', null);
    const b = photo('2026-05-14T08:00:00Z', null);
    const c = photo('2026-05-14T15:00:00Z', null);
    expect(groups([a, b, c], 'UTC')).toEqual([[a.id, b.id], [c.id]]);
  });

  it('keeps every photo in a group the create contract accepts', () => {
    const limit = JOURNEY_FROM_PHOTOS_MAX_PHOTOS_PER_GROUP;
    const photos = Array.from({ length: limit + 1 }, () => photo('2026-05-14T07:00:00Z', null));
    const [first, second] = groups(photos, 'UTC');

    expect(first).toHaveLength(limit);
    expect(second).toEqual([photos[limit]?.id]);
  });

  it('JRNPHOTOS-HELP-014: days come in the order they were lived', () => {
    const second = photo('2026-05-15T07:00:00Z', VENICE);
    const first = photo('2026-05-14T07:00:00Z', VENICE);
    expect(groups([second, first])).toEqual([[first.id], [second.id]]);
  });
});

describe('summarizeCluster', () => {
  it('JRNPHOTOS-HELP-015: a group is dated, timed and placed by its photos; a clip is the cover only when nothing else is', () => {
    const clip = photo('2026-05-14T07:00:00Z', VENICE, { mediaType: 'video' });
    const picture = photo('2026-05-14T07:30:00Z', MURANO);
    const blind = photo('2026-05-14T09:15:00Z', null);
    const [cluster] = clusterCaptures(localCaptures([blind, picture, clip], null), THRESHOLDS);
    const summary = summarizeCluster(cluster ?? []);
    expect(summary).toEqual({
      date: '2026-05-14',
      startTime: '09:00',
      endTime: '11:15',
      zone: 'Europe/Rome',
      lat: 45.44635,
      lng: 12.3462,
      photoIds: [clip.id, picture.id, blind.id],
      coverPhotoId: picture.id,
    });
    const [onlyClip] = clusterCaptures(localCaptures([clip], null), THRESHOLDS);
    expect(summarizeCluster(onlyClip ?? []).coverPhotoId).toBe(clip.id);
  });

  it('JRNPHOTOS-HELP-016: a group without a geotagged photo has no middle', () => {
    const [cluster] = clusterCaptures(localCaptures([photo('2026-05-14T07:00:00Z', null)], 'Europe/Rome'), THRESHOLDS);
    expect(summarizeCluster(cluster ?? [])).toMatchObject({
      lat: null,
      lng: null,
      zone: 'Europe/Rome',
      startTime: '09:00',
    });
  });
});

describe('centroid', () => {
  it('JRNPHOTOS-HELP-017: the middle of two points either side of the antimeridian stays on the antimeridian', () => {
    const middle = centroid([
      { lat: -16, lng: 179.9 },
      { lat: -17, lng: -179.9 },
    ]);
    expect(middle?.lat).toBe(-16.5);
    expect(Math.abs(middle?.lng ?? 0)).toBeCloseTo(180, 5);
    expect(centroid([])).toBeNull();
  });
});

describe('fallbackTitle', () => {
  it('JRNPHOTOS-HELP-018: the country in the language, else the day written out', () => {
    expect(fallbackTitle('it', '2026-05-14', 'de')).toEqual({ title: 'Italien', source: 'country' });
    expect(fallbackTitle('IT', '2026-05-14', undefined)).toEqual({ title: 'Italy', source: 'country' });
    expect(fallbackTitle(null, '2026-05-14', 'en-GB')).toEqual({ title: '14 May 2026', source: 'date' });
  });

  it("JRNPHOTOS-HELP-019: TREK's own codes for Brazilian Portuguese and Greek are read as those languages", () => {
    expect(intlLanguage('br')).toBe('pt-BR');
    expect(intlLanguage('gr')).toBe('el');
    expect(intlLanguage('de')).toBe('de');
    expect(intlLanguage(undefined)).toBeUndefined();
    expect(fallbackTitle('IT', '2026-05-14', 'br')).toEqual({ title: 'Itália', source: 'country' });
  });
});
