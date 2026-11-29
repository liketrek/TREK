import { PLACES_LIBRARY_TAGS_MAX, placesLibraryEntrySchema, placesLibraryKeySchema } from './places-library.schema';

import { z } from 'zod';

/**
 * PLC-21: a user's personal tags on the entries of "All places". The tags
 * themselves are the user's personal tags of /api/tags (`list_tags`,
 * `create_tag`, ...); here they are put on entries and taken off again. Every
 * assignment is the user's own: nobody else on a trip or a list sees it, and
 * it changes no trip place and no saved place.
 *
 * A tag sits on the entry: on the user's own place where the entry is one
 * (`own:<id>`), else on the trip place or saved place it stands for. A tag
 * that sits on one of an entry's uses counts for the entry too, so tags
 * survive putting places together and taking them apart again.
 */

/** The most entries one bulk change names. */
export const PLACES_LIBRARY_TAG_KEYS_MAX = 200;

const tagIdsSchema = z
  .array(z.number().int().positive())
  .max(PLACES_LIBRARY_TAGS_MAX)
  .describe('Ids of personal tags of the user (list_tags)');

/** The personal tags an entry carries from now on, all of them: an empty list takes every tag off. */
export const placesLibraryEntryTagsRequestSchema = z
  .object({
    key: placesLibraryKeySchema,
    tag_ids: tagIdsSchema.describe('Every personal tag the entry carries from now on; an empty list takes all off'),
  })
  .strict();
export type PlacesLibraryEntryTagsRequest = z.infer<typeof placesLibraryEntryTagsRequestSchema>;

/** Put tags on several entries and take others off, in one go. */
export const placesLibraryBulkTagsRequestSchema = z
  .object({
    keys: z
      .array(placesLibraryKeySchema)
      .min(1)
      .max(PLACES_LIBRARY_TAG_KEYS_MAX)
      .describe('The entries to change, by their key from list_all_places'),
    add: tagIdsSchema.optional().describe('Personal tags to put on every one of the entries'),
    remove: tagIdsSchema.optional().describe('Personal tags to take off every one of the entries'),
  })
  .strict()
  .refine((body) => (body.add?.length ?? 0) + (body.remove?.length ?? 0) > 0, {
    message: 'Name tags to add or to remove',
    path: ['add'],
  })
  .refine((body) => !(body.add ?? []).some((id) => (body.remove ?? []).includes(id)), {
    message: 'A tag cannot be added and removed at once',
    path: ['remove'],
  });
export type PlacesLibraryBulkTagsRequest = z.infer<typeof placesLibraryBulkTagsRequestSchema>;

/** The entry after the change, null when the user does not reach it any more. */
export const placesLibraryEntryTagsResponseSchema = z.object({
  entry: placesLibraryEntrySchema.nullable(),
});
export type PlacesLibraryEntryTagsResponse = z.infer<typeof placesLibraryEntryTagsResponseSchema>;

/** The entries after a bulk change, in the order the request named them. */
export const placesLibraryBulkTagsResponseSchema = z.object({
  entries: z.array(placesLibraryEntrySchema),
});
export type PlacesLibraryBulkTagsResponse = z.infer<typeof placesLibraryBulkTagsResponseSchema>;
