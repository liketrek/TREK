import {
  isKnownTimeZone,
  journeyEntriesFromPhotosCreateRequestSchema,
  journeyEntriesFromPhotosCreateResponseSchema,
  journeyEntriesFromPhotosPreviewRequestSchema,
  journeyEntriesFromPhotosPreviewResponseSchema,
  JOURNEY_FROM_PHOTOS_MAX_GROUPS,
} from './journey-entries-from-photos.schema';

import { describe, expect, it } from 'vitest';

describe('journey entries from photos contracts', () => {
  it('JRNPHOTOS-SCHEMA-001: a preview takes nothing, or a zone, thresholds and a language', () => {
    expect(journeyEntriesFromPhotosPreviewRequestSchema.safeParse({}).success).toBe(true);
    const parsed = journeyEntriesFromPhotosPreviewRequestSchema.safeParse({
      timezone: ' Europe/Rome ',
      maxGapMinutes: 90,
      maxDistanceKm: 2.5,
      lang: 'pt-BR',
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.timezone).toBe('Europe/Rome');
  });

  it('JRNPHOTOS-SCHEMA-002: refuses an unknown zone, thresholds out of range, a fractional gap and unknown keys', () => {
    const refused = (body: unknown) => journeyEntriesFromPhotosPreviewRequestSchema.safeParse(body).success;
    expect(refused({ timezone: 'Mars/Olympus' })).toBe(false);
    expect(refused({ maxGapMinutes: 5 })).toBe(false);
    expect(refused({ maxGapMinutes: 90.5 })).toBe(false);
    expect(refused({ maxDistanceKm: 0 })).toBe(false);
    expect(refused({ maxDistanceKm: 501 })).toBe(false);
    expect(refused({ lang: 'not a tag' })).toBe(false);
    expect(refused({ extra: true })).toBe(false);
  });

  it('JRNPHOTOS-SCHEMA-003: a create takes groups of photo ids with an optional title and place name', () => {
    const parsed = journeyEntriesFromPhotosCreateRequestSchema.safeParse({
      groups: [
        { photoIds: [1, 2], title: ' Rialto ', locationName: 'Venezia' },
        { photoIds: [3], locationName: null },
      ],
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.groups[0]?.title).toBe('Rialto');
  });

  it('JRNPHOTOS-SCHEMA-004: refuses no groups, an empty group, a blank title, an id that is no id and too many groups', () => {
    const refused = (body: unknown) => journeyEntriesFromPhotosCreateRequestSchema.safeParse(body).success;
    expect(refused({ groups: [] })).toBe(false);
    expect(refused({ groups: [{ photoIds: [] }] })).toBe(false);
    expect(refused({ groups: [{ photoIds: [1], title: '   ' }] })).toBe(false);
    expect(refused({ groups: [{ photoIds: ['1'] }] })).toBe(false);
    expect(refused({ groups: [{ photoIds: [1.5] }] })).toBe(false);
    expect(refused({ groups: [{ photoIds: [1], cover: 1 }] })).toBe(false);
    const many = Array.from({ length: JOURNEY_FROM_PHOTOS_MAX_GROUPS + 1 }, (_, i) => ({ photoIds: [i + 1] }));
    expect(refused({ groups: many })).toBe(false);
  });

  it('JRNPHOTOS-SCHEMA-005: the answers describe a group and the written drafts', () => {
    expect(
      journeyEntriesFromPhotosPreviewResponseSchema.safeParse({
        clusters: [
          {
            date: '2026-05-14',
            startTime: '09:10',
            endTime: '11:40',
            timezone: 'Europe/Rome',
            lat: 45.43,
            lng: 12.33,
            countryCode: 'IT',
            locationName: 'Venezia',
            suggestedTitle: 'Venezia',
            titleSource: 'place',
            photoIds: [4, 5],
            photoCount: 2,
            coverPhotoId: 4,
          },
        ],
        withoutCaptureTime: 1,
        maxGapMinutes: 180,
        maxDistanceKm: 20,
      }).success,
    ).toBe(true);
    expect(
      journeyEntriesFromPhotosCreateResponseSchema.safeParse({
        entries: [{ id: 9, title: 'Venezia', entry_date: '2026-05-14', entry_time: '09:10', photoCount: 2 }],
        skippedPhotoIds: [6],
      }).success,
    ).toBe(true);
  });

  it('JRNPHOTOS-SCHEMA-006: knows a zone the runtime knows', () => {
    expect(isKnownTimeZone('UTC')).toBe(true);
    expect(isKnownTimeZone('America/Los_Angeles')).toBe(true);
    expect(isKnownTimeZone('Nowhere/City')).toBe(false);
  });
});
