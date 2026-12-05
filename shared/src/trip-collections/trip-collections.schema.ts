import { COLLECTION_STATUSES } from '../collection/collection.schema';
import { idSchema } from '../common/primitives.schema';
import { placesLibraryCategorySchema } from '../places-library/places-library.schema';

import { z } from 'zod';

/**
 * PLC-15/PLC-16: the lists of saved places a trip draws on, at
 * `/api/trips/:tripId/collections`. A link gives no one access: everyone on
 * the trip sees a linked list only when the list is open to them anyway, and
 * the others do not learn it is there.
 */

/** Link one list the caller can open to the trip. */
export const tripCollectionLinkRequestSchema = z
  .object({ collection_id: idSchema.describe('A list of saved places you can open') })
  .strict();
export type TripCollectionLinkRequest = z.infer<typeof tripCollectionLinkRequestSchema>;

/** The user's role on a list: its owner, or the role their membership gives. */
export const TRIP_COLLECTION_ROLES = ['owner', 'admin', 'editor', 'viewer'] as const;

/** A linked list as the caller sees it. */
export const tripCollectionLinkSchema = z.object({
  collection_id: z.number().int(),
  name: z.string(),
  color: z.string().nullable(),
  role: z.enum(TRIP_COLLECTION_ROLES),
  place_count: z.number().int().nonnegative(),
  linked_by: z.number().int().nullable(),
  created_at: z.string().nullable(),
});
export type TripCollectionLink = z.infer<typeof tripCollectionLinkSchema>;

/** The trip's linked lists the caller can open, and whether they may link or unlink one. */
export const tripCollectionLinksResponseSchema = z.object({
  links: z.array(tripCollectionLinkSchema),
  can_link: z.boolean(),
});
export type TripCollectionLinksResponse = z.infer<typeof tripCollectionLinksResponseSchema>;

/**
 * One saved place of a linked list on the trip's map, with a position. `in_trip`
 * says whether the trip already has it (it came from a place of this trip, or
 * shares a provider id, or has the same name a few metres away), with that
 * place's id.
 */
export const tripCollectionLayerPlaceSchema = z.object({
  id: z.number().int(),
  collection_id: z.number().int(),
  name: z.string(),
  lat: z.number(),
  lng: z.number(),
  category: placesLibraryCategorySchema.nullable(),
  status: z.enum(COLLECTION_STATUSES),
  in_trip: z.boolean(),
  trip_place_id: z.number().int().nullable(),
});
export type TripCollectionLayerPlace = z.infer<typeof tripCollectionLayerPlaceSchema>;

export const tripCollectionLayerResponseSchema = z.object({
  places: z.array(tripCollectionLayerPlaceSchema),
});
export type TripCollectionLayerResponse = z.infer<typeof tripCollectionLayerResponseSchema>;
