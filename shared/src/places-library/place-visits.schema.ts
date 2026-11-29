import { idParamSchema } from '../common/primitives.schema';
import { PLACES_LIBRARY_KINDS } from './places-library.schema';

import { z } from 'zod';

/**
 * D7/PLC-10, PLC-19, PLC-20, PLC-23: the places a person visited.
 *
 * A visit is never entered: it is read from the trips. A place counts as
 * visited by a reader on a day when a trip they own or are a member of has it
 * planned on a day with a date up to today (the server's calendar day, UTC),
 * and the stop names no one or names the reader among who takes part. A day
 * without a date counts nothing. A place counts once per day, however many
 * stops have it that day, also where All places groups several trip places
 * as one place. Without access to the trip any more, its visits are gone.
 */

export const PLACE_VISITS_PAGE_DEFAULT = 50;
export const PLACE_VISITS_PAGE_MAX = 200;

/** The visits at one place of All places, opened from a trip place or a saved place. */
export const placeVisitsForPlaceQuerySchema = z
  .object({
    kind: z.enum(PLACES_LIBRARY_KINDS).describe('trip for a trip place id, list for a saved place id'),
    id: idParamSchema.describe('The place_id of a trip place or the collection_place_id of a saved place'),
  })
  .strict();
export type PlaceVisitsForPlaceQuery = z.infer<typeof placeVisitsForPlaceQuerySchema>;

/** A count from a query string: its digits, or a number. */
const countSchema = z.union([z.number().int(), z.string().regex(/^\d+$/)]).transform(Number);

/** Your own visits, newest first. */
export const placeVisitsListQuerySchema = z
  .object({
    trip_id: idParamSchema.optional().describe('Only visits of this trip'),
    limit: countSchema
      .pipe(z.number().int().min(1).max(PLACE_VISITS_PAGE_MAX))
      .optional()
      .describe(`How many at most (default ${PLACE_VISITS_PAGE_DEFAULT}, at most ${PLACE_VISITS_PAGE_MAX})`),
    offset: countSchema.pipe(z.number().int().min(0)).optional().describe('How many to skip'),
  })
  .strict();
export type PlaceVisitsListQuery = z.infer<typeof placeVisitsListQuerySchema>;

/** A person as a visit lists them. */
export const placeVisitPersonSchema = z.object({
  id: z.number().int(),
  username: z.string(),
  avatar_url: z.string().nullable(),
});
export type PlaceVisitPerson = z.infer<typeof placeVisitPersonSchema>;

/**
 * One visit: the day, the time planned there (the stop's own, else the
 * place's), the trip and its trip place and day it is read from, the place's
 * name in that trip, and who it counts for: the people the stops name, or,
 * where a stop names no one, everyone with an account on the trip.
 */
export const placeVisitSchema = z.object({
  visited_on: z.string(),
  visited_time: z.string().nullable(),
  trip: z.object({ id: z.number().int(), title: z.string() }),
  place_id: z.number().int(),
  day_id: z.number().int(),
  day_number: z.number().int(),
  name: z.string(),
  participants: z.array(placeVisitPersonSchema),
});
export type PlaceVisit = z.infer<typeof placeVisitSchema>;

/** The visits at one place and their sum, the way "All places" counts them. */
export const placeVisitsForPlaceResponseSchema = z.object({
  visits: z.array(placeVisitSchema),
  visit_count: z.number().int().nonnegative(),
  last_visit: z.string().nullable(),
});
export type PlaceVisitsForPlaceResponse = z.infer<typeof placeVisitsForPlaceResponseSchema>;

export const placeVisitsListResponseSchema = z.object({
  visits: z.array(placeVisitSchema),
  total: z.number().int().nonnegative(),
});
export type PlaceVisitsListResponse = z.infer<typeof placeVisitsListResponseSchema>;

/** PLC-23: the trip's places the reader visited, at this place or at the same place elsewhere. */
export const placeVisitTripVisitedSchema = z.object({
  place_id: z.number().int(),
  visit_count: z.number().int().positive(),
  last_visit: z.string(),
});

export const placeVisitTripVisitedResponseSchema = z.object({
  place_ids: z.array(z.number().int()),
  places: z.array(placeVisitTripVisitedSchema),
});
export type PlaceVisitTripVisitedResponse = z.infer<typeof placeVisitTripVisitedResponseSchema>;

// ── PLC-19/PLC-20: photos and files of a place ───────────────────────────

/** Where a general picture of the place comes from: a trip place or a saved place. */
export const placeMediaImageSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('trip'),
    image_url: z.string(),
    trip_id: z.number().int(),
    trip_title: z.string(),
    place_id: z.number().int(),
  }),
  z.object({
    kind: z.literal('list'),
    image_url: z.string(),
    collection_id: z.number().int(),
    collection_name: z.string(),
    collection_place_id: z.number().int(),
  }),
]);
export type PlaceMediaImage = z.infer<typeof placeMediaImageSchema>;

/**
 * A photo of a journey entry made from one of the place's trip places, in a
 * journey the reader can open. The photo fields are those of a journey photo.
 */
export const placeMediaJourneyPhotoSchema = z.object({
  journey_id: z.number().int(),
  journey_title: z.string(),
  entry_id: z.number().int(),
  entry_date: z.string(),
  journey_photo_id: z.number().int(),
  photo_id: z.number().int(),
  provider: z.string(),
  asset_id: z.string().nullable(),
  owner_id: z.number().int().nullable(),
  file_path: z.string().nullable(),
  thumbnail_path: z.string().nullable(),
  width: z.number().nullable(),
  height: z.number().nullable(),
  media_type: z.string(),
  caption: z.string().nullable(),
  taken_at: z.string().nullable(),
});
export type PlaceMediaJourneyPhoto = z.infer<typeof placeMediaJourneyPhotoSchema>;

/**
 * A trip file attached to one of the place's trip places, in a trip the
 * reader can open. It opens in the trip.
 */
export const placeMediaFileSchema = z.object({
  file_id: z.number().int(),
  trip_id: z.number().int(),
  trip_title: z.string(),
  place_id: z.number().int(),
  original_name: z.string(),
  mime_type: z.string().nullable(),
  file_size: z.number().nullable(),
  created_at: z.string().nullable(),
  url: z.string(),
});
export type PlaceMediaFile = z.infer<typeof placeMediaFileSchema>;

export const placeMediaResponseSchema = z.object({
  images: z.array(placeMediaImageSchema),
  journey_photos: z.array(placeMediaJourneyPhotoSchema),
  files: z.array(placeMediaFileSchema),
});
export type PlaceMediaResponse = z.infer<typeof placeMediaResponseSchema>;
