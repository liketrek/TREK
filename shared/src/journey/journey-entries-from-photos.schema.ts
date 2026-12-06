import { idSchema } from '../common/primitives.schema';

import { z } from 'zod';

/**
 * Draft entries made from the photos of a journey's gallery (#1920).
 *
 * The preview groups the gallery photos that sit on no entry yet and know
 * when they were taken: by local day first, then, inside a day, wherever the
 * time between two photos or the distance between two geotagged ones is
 * larger than the thresholds. Nothing is written by it. The traveller keeps
 * the groups they want, may rename them, and the create call writes one draft
 * entry per group with its photos, in one transaction. A photo that was put
 * on an entry in the meantime is left out, so nothing ends up twice, and no
 * entry that existed before is changed.
 *
 * The local day: TREK keeps no time zone on a journey or a trip, so the day
 * of a photo is read in the offset its capture time carries when it carries
 * one (`+02:00`), else in the zone of the place it was taken (its own
 * position), else in the zone of the journey's geotagged photo nearest in
 * time, else in `timezone` (the device's zone the client sends), else UTC.
 */

/** Two photos further apart in time than this start a new group, unless the request says otherwise. */
export const JOURNEY_FROM_PHOTOS_DEFAULT_GAP_MINUTES = 180;
/** Two geotagged photos further apart than this start a new group, unless the request says otherwise. */
export const JOURNEY_FROM_PHOTOS_DEFAULT_DISTANCE_KM = 20;
/** Time available for place lookups before the preview falls back to country or date. */
export const JOURNEY_FROM_PHOTOS_GEOCODE_BUDGET_MS = 20_000;
/**
 * The most groups one create call takes. The client sends every group of a
 * preview it keeps in one call, and a long journey of single-photo days has
 * hundreds, so this sits well above what a preview hands out.
 */
export const JOURNEY_FROM_PHOTOS_MAX_GROUPS = 1000;
/** The most photos one group of a create call takes: a whole day of a wedding or a safari without a position fits. */
export const JOURNEY_FROM_PHOTOS_MAX_PHOTOS_PER_GROUP = 10_000;

/** Whether the runtime knows this IANA zone name ('Europe/Rome', 'UTC'). */
export function isKnownTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** An IANA zone name the runtime knows. */
export const journeyFromPhotosTimeZoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(isKnownTimeZone, 'Unknown time zone');

/** A language tag for the place names ('de', 'pt-BR'). */
const placeLanguageSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})?$/, 'Not a language tag');

/** What both calls share: how the local day of a photo is read. */
const zoneFields = {
  /** The zone a photo's day is read in when neither the photo nor the journey's other photos name one. */
  timezone: journeyFromPhotosTimeZoneSchema.optional(),
};

/** POST /api/journeys/:id/entries/from-photos/preview */
export const journeyEntriesFromPhotosPreviewRequestSchema = z.strictObject({
  ...zoneFields,
  /** Minutes between two photos of a day that start a new group (15 to 1440). */
  maxGapMinutes: z.number().int().min(15).max(1440).optional(),
  /** Kilometres between two geotagged photos of a day that start a new group (0.1 to 500). */
  maxDistanceKm: z.number().min(0.1).max(500).optional(),
  /** The language the suggested titles and place names are asked for in. */
  lang: placeLanguageSchema.optional(),
});
export type JourneyEntriesFromPhotosPreviewRequest = z.infer<typeof journeyEntriesFromPhotosPreviewRequestSchema>;

/** Where a group's suggested title came from: a place name, the country it lies in, or only its day. */
export const JOURNEY_FROM_PHOTOS_TITLE_SOURCES = ['place', 'country', 'date'] as const;

export const journeyEntriesFromPhotosClusterSchema = z.object({
  /** The local day of its first photo, `YYYY-MM-DD`. */
  date: z.string(),
  /** Its first and last photo on the clock of that day, `HH:MM`. */
  startTime: z.string(),
  endTime: z.string(),
  /** The zone the day was read in: an IANA name, or `UTC+02:00` for an offset the photo carried. */
  timezone: z.string(),
  /** The middle of its geotagged photos; null when none of them has a position. */
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  /** ISO 3166-1 alpha-2 of the middle, when it falls in a country. */
  countryCode: z.string().nullable(),
  /** The place name found for the middle, or null. */
  locationName: z.string().nullable(),
  suggestedTitle: z.string(),
  titleSource: z.enum(JOURNEY_FROM_PHOTOS_TITLE_SOURCES),
  /** The gallery photo ids (journey photo ids), in the order they were taken. */
  photoIds: z.array(idSchema),
  photoCount: z.number(),
  /** The gallery photo id to show for it: its first picture, a clip only when it holds nothing else. */
  coverPhotoId: idSchema,
});
export type JourneyEntriesFromPhotosCluster = z.infer<typeof journeyEntriesFromPhotosClusterSchema>;

export const journeyEntriesFromPhotosPreviewResponseSchema = z.object({
  /** In the order they were lived. */
  clusters: z.array(journeyEntriesFromPhotosClusterSchema),
  /** Gallery photos on no entry that do not know when they were taken, and so belong to no group. */
  withoutCaptureTime: z.number(),
  /** The thresholds the groups were cut with. */
  maxGapMinutes: z.number(),
  maxDistanceKm: z.number(),
});
export type JourneyEntriesFromPhotosPreviewResponse = z.infer<typeof journeyEntriesFromPhotosPreviewResponseSchema>;

export const journeyEntriesFromPhotosGroupSchema = z.strictObject({
  /** The gallery photos (journey photo ids) that become one entry. */
  photoIds: z.array(idSchema).min(1).max(JOURNEY_FROM_PHOTOS_MAX_PHOTOS_PER_GROUP),
  /** The entry's title, as the traveller left it; the group's own suggestion without place name when left out. */
  title: z.string().trim().min(1).max(255).optional(),
  /** The place name the entry is pinned under, as the preview found it or the traveller wrote it. */
  locationName: z.string().trim().max(255).nullable().optional(),
});
export type JourneyEntriesFromPhotosGroup = z.infer<typeof journeyEntriesFromPhotosGroupSchema>;

/** POST /api/journeys/:id/entries/from-photos */
export const journeyEntriesFromPhotosCreateRequestSchema = z.strictObject({
  ...zoneFields,
  groups: z.array(journeyEntriesFromPhotosGroupSchema).min(1).max(JOURNEY_FROM_PHOTOS_MAX_GROUPS),
  /** The language a title left out is written in. */
  lang: placeLanguageSchema.optional(),
});
export type JourneyEntriesFromPhotosCreateRequest = z.infer<typeof journeyEntriesFromPhotosCreateRequestSchema>;

export const journeyEntriesFromPhotosCreateResponseSchema = z.object({
  /** The draft entries written, in the order of the groups that made them. */
  entries: z.array(
    z.object({
      id: idSchema,
      title: z.string().nullable(),
      entry_date: z.string(),
      entry_time: z.string().nullable(),
      photoCount: z.number(),
    }),
  ),
  /**
   * Photos asked for that were not written: already on an entry (put there in
   * the meantime), named twice, not in this journey's gallery or without a
   * capture time. A group left with none of its photos writes no entry.
   */
  skippedPhotoIds: z.array(idSchema),
});
export type JourneyEntriesFromPhotosCreateResponse = z.infer<typeof journeyEntriesFromPhotosCreateResponseSchema>;
