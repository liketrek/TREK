import { idSchema } from '../common/primitives.schema';
import { PLACES_LIBRARY_KINDS } from './places-library.schema';

import { z } from 'zod';

/**
 * PLC-18: the bookings and tours a place is about. A trip place names
 * bookings and tours of its own trip, a saved place names tours kept in its
 * own list; a booking that names the place itself (its place, its stay at
 * the place, its plan entry of the place) and a tour with a station standing
 * for the place belong to it without a link and are shown as such. A link changes nothing on either end and gives no one
 * access: everyone sees an activity only while they can open it anyway.
 *
 * Routes:
 * - `GET/POST /api/trips/:tripId/places/:placeId/activities`,
 *   `GET .../activities/candidates`,
 *   `DELETE .../activities/reservations/:reservationId` and `.../activities/tours/:tourId`
 * - `GET/POST /api/addons/collections/places/:placeId/activities`,
 *   `GET .../activities/candidates`, `DELETE .../activities/tours/:tourId`
 * - `GET /api/addons/collections/library/places/{trip|list}/:id/activities`
 *   for an entry of All places, over every origin of it the user reaches.
 */

/** What an activity is: a booking (with its booking type) or a tour. */
export const PLACE_ACTIVITY_TYPES = ['booking', 'tour'] as const;
export type PlaceActivityType = (typeof PLACE_ACTIVITY_TYPES)[number];

/**
 * Why an activity belongs to a trip place without a link: a booking names the
 * place (`place`), is booked against a stay at the place (`stay`) or is tied
 * to a plan entry of the place (`plan`); a tour has a station that stands
 * for the place (`station`).
 */
export const PLACE_ACTIVITY_IMPLICIT_VIA = ['place', 'stay', 'plan', 'station'] as const;
export type PlaceActivityImplicitVia = (typeof PLACE_ACTIVITY_IMPLICIT_VIA)[number];

/** Where the activity opens: a booking or a tour of a trip, or a tour kept in a list. */
export const placeActivityTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('reservation'), trip_id: z.number().int(), reservation_id: z.number().int() }),
  z.object({ kind: z.literal('tour'), trip_id: z.number().int(), tour_id: z.number().int() }),
  z.object({
    kind: z.literal('collection_tour'),
    collection_id: z.number().int(),
    collection_tour_id: z.number().int(),
  }),
]);
export type PlaceActivityTarget = z.infer<typeof placeActivityTargetSchema>;

/** Where the activity comes from: the trip or the list it lives in. */
export const placeActivityOriginSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('trip'), trip_id: z.number().int(), trip_title: z.string() }),
  z.object({ kind: z.literal('list'), collection_id: z.number().int(), collection_name: z.string() }),
]);
export type PlaceActivityOrigin = z.infer<typeof placeActivityOriginSchema>;

/** The use of the place the activity belongs to: a trip place or a saved place. */
export const placeActivitySourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('trip'), trip_id: z.number().int(), place_id: z.number().int() }),
  z.object({ kind: z.literal('list'), collection_id: z.number().int(), collection_place_id: z.number().int() }),
]);
export type PlaceActivitySource = z.infer<typeof placeActivitySourceSchema>;

/** What a booking or tour shows of itself, linked or not. */
const placeActivityFields = {
  /** Stable per target: `reservation:<id>`, `tour:<id>` or `collection_tour:<id>`. */
  key: z.string(),
  type: z.enum(PLACE_ACTIVITY_TYPES),
  origin: placeActivityOriginSchema,
  target: placeActivityTargetSchema,
  title: z.string(),
  /** The booking's own type (`hotel`, `restaurant`, `tour`, ...), null for a tour. */
  booking_type: z.string().nullable(),
  booking_status: z.string().nullable(),
  /** The tour's type (`hike`, `walk`, ...), null for a booking. */
  tour_type: z.string().nullable(),
  /** The booking's start and end as stored (`YYYY-MM-DDTHH:MM` or a time), null for a tour. */
  starts_at: z.string().nullable(),
  ends_at: z.string().nullable(),
  /** The day it is on: a booking's day, a tour's first planned day. */
  date: z.string().nullable(),
  day_number: z.number().int().nullable(),
};

export const placeActivityCandidateSchema = z.object(placeActivityFields);
export type PlaceActivityCandidate = z.infer<typeof placeActivityCandidateSchema>;

/**
 * An activity of a place. `explicit` says someone linked it; `implicit_via`
 * says why it belongs to the place on its own (then that cannot be undone
 * here, only on the booking or the tour). An activity can be both.
 * `can_unlink` is whether the caller may take the link off.
 */
export const placeActivitySchema = z.object({
  ...placeActivityFields,
  source: placeActivitySourceSchema,
  explicit: z.boolean(),
  implicit_via: z.enum(PLACE_ACTIVITY_IMPLICIT_VIA).nullable(),
  can_unlink: z.boolean(),
});
export type PlaceActivity = z.infer<typeof placeActivitySchema>;

/** The activities of one trip place or saved place, and whether the caller may link more. */
export const placeActivitiesResponseSchema = z.object({
  activities: z.array(placeActivitySchema),
  can_link: z.boolean(),
});
export type PlaceActivitiesResponse = z.infer<typeof placeActivitiesResponseSchema>;

/** The bookings and tours the caller could link to the place: the ones not related to it yet. */
export const placeActivityCandidatesResponseSchema = z.object({
  candidates: z.array(placeActivityCandidateSchema),
});
export type PlaceActivityCandidatesResponse = z.infer<typeof placeActivityCandidatesResponseSchema>;

/** One origin of an entry of All places, and whether the caller may link activities there. */
export const placeLibraryActivitySourceSchema = z.object({
  source: placeActivitySourceSchema,
  origin: placeActivityOriginSchema,
  can_link: z.boolean(),
});
export type PlaceLibraryActivitySource = z.infer<typeof placeLibraryActivitySourceSchema>;

/**
 * The activities of an entry of All places over every origin the user
 * reaches (each activity once, under the first origin it belongs to), with
 * those origins, so a link is made through the trip place or saved place it
 * goes to.
 */
export const placeLibraryActivitiesResponseSchema = z.object({
  activities: z.array(placeActivitySchema),
  sources: z.array(placeLibraryActivitySourceSchema),
});
export type PlaceLibraryActivitiesResponse = z.infer<typeof placeLibraryActivitiesResponseSchema>;

/** Link a booking or a tour of the same trip to a trip place: exactly one of the two. */
export const tripPlaceActivityLinkRequestSchema = z
  .object({
    reservation_id: idSchema.optional().describe('A booking of the same trip'),
    tour_id: idSchema.optional().describe('A tour of the same trip (the id of its place)'),
  })
  .strict()
  .refine((body) => (body.reservation_id === undefined) !== (body.tour_id === undefined), {
    message: 'Give either reservation_id or tour_id',
  });
export type TripPlaceActivityLinkRequest = z.infer<typeof tripPlaceActivityLinkRequestSchema>;

/** Link a tour kept in the same list to a saved place. */
export const savedPlaceActivityLinkRequestSchema = z
  .object({ collection_tour_id: idSchema.describe('A tour kept in the same list') })
  .strict();
export type SavedPlaceActivityLinkRequest = z.infer<typeof savedPlaceActivityLinkRequestSchema>;

/** Read the activities of an entry of All places, opened from one of its origins (the tool's input). */
export const placeLibraryActivitiesRequestSchema = z
  .object({
    kind: z.enum(PLACES_LIBRARY_KINDS).describe('trip for a trip place id, list for a saved place id'),
    id: idSchema.describe('The place_id of a trip origin or the collection_place_id of a list origin'),
  })
  .strict();
export type PlaceLibraryActivitiesRequest = z.infer<typeof placeLibraryActivitiesRequestSchema>;
