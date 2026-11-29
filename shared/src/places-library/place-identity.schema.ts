import { idSchema } from '../common/primitives.schema';
import {
  PLACES_LIBRARY_KINDS,
  placesLibraryCategorySchema,
  placesLibraryEntrySchema,
  placesLibraryKeySchema,
  placesLibraryOriginSchema,
} from './places-library.schema';

import { z } from 'zod';

/**
 * D5/PLC-13: the user's own places. A user may say that some of their trip
 * places and saved places are one place (an identity of their own), take one
 * back out, have TREK suggest likely duplicates, merge two entries and undo
 * that. All of it groups only the user's own "All places": no trip place and
 * no saved place is written, renamed, moved or deleted.
 */

/** One use of a place: a trip place (kind trip, its place id) or a saved place (kind list, its collection place id). */
export const placesLibraryUseSchema = z
  .object({
    kind: z.enum(PLACES_LIBRARY_KINDS).describe('trip for a trip place id, list for a saved place id'),
    id: idSchema.describe('The place_id of a trip place or the collection_place_id of a saved place'),
  })
  .strict();
export type PlacesLibraryUse = z.infer<typeof placesLibraryUseSchema>;

export const PLACES_LIBRARY_LINK_MAX_USES = 50;

/**
 * Put uses together as one place of the user's own. With `identity_id` they
 * join that place; without it a new one is made from the first use's name,
 * position, address, category and provider ids. A use that belonged to another
 * of the user's places moves.
 */
export const placesLibraryLinkRequestSchema = z
  .object({
    uses: z
      .array(placesLibraryUseSchema)
      .min(1)
      .max(PLACES_LIBRARY_LINK_MAX_USES)
      .describe('The trip places and saved places to put together, the first one naming a new place'),
    identity_id: idSchema.optional().describe('The own place they join; leave it out to make a new one'),
  })
  .strict();
export type PlacesLibraryLinkRequest = z.infer<typeof placesLibraryLinkRequestSchema>;

/** Take one use out of the user's own place again. */
export const placesLibraryUnlinkRequestSchema = placesLibraryUseSchema.describe(
  'The trip place or saved place to take out of the own place it belongs to',
);
export type PlacesLibraryUnlinkRequest = PlacesLibraryUse;

/** The entry a use belongs to after the change, null when it is out of reach by now. */
export const placesLibraryEntryResponseSchema = z.object({
  entry: placesLibraryEntrySchema.nullable(),
});
export type PlacesLibraryEntryResponse = z.infer<typeof placesLibraryEntryResponseSchema>;

export const PLACES_LIBRARY_DUPLICATES_PAGE_DEFAULT = 20;
export const PLACES_LIBRARY_DUPLICATES_PAGE_MAX = 50;

const duplicatesLimitSchema = z
  .union([z.number().int(), z.string().regex(/^\d+$/)])
  .transform(Number)
  .pipe(z.number().int().min(1).max(PLACES_LIBRARY_DUPLICATES_PAGE_MAX));

export const placesLibraryDuplicatesQuerySchema = z
  .object({
    cursor: z
      .string()
      .max(200)
      .optional()
      .describe('Where to go on: the next_cursor of the page before. Leave it out for the first page.'),
    limit: duplicatesLimitSchema
      .optional()
      .describe(
        `How many pairs at most (default ${PLACES_LIBRARY_DUPLICATES_PAGE_DEFAULT}, at most ${PLACES_LIBRARY_DUPLICATES_PAGE_MAX})`,
      ),
  })
  .strict();
export type PlacesLibraryDuplicatesQuery = z.infer<typeof placesLibraryDuplicatesQuerySchema>;
export type PlacesLibraryDuplicatesQueryInput = z.input<typeof placesLibraryDuplicatesQuerySchema>;

/** Why two entries look like one place: a provider id they share, or the same name a few metres apart. */
export const PLACES_LIBRARY_DUPLICATE_REASONS = ['provider_id', 'name_nearby'] as const;

/** The facts the two sides of a suggestion can differ in. */
export const PLACES_LIBRARY_DUPLICATE_FIELDS = [
  'name',
  'position',
  'address',
  'category',
  'google_place_id',
  'google_ftid',
  'osm_id',
] as const;

/** One side of a suggestion, as "All places" shows the entry, with the provider ids it is recognised by. */
export const placesLibraryDuplicateSideSchema = z.object({
  key: z.string(),
  identity_id: z.number().int().nullable(),
  name: z.string(),
  address: z.string().nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  category: placesLibraryCategorySchema.nullable(),
  google_place_id: z.string().nullable(),
  google_ftid: z.string().nullable(),
  osm_id: z.string().nullable(),
  origins: z.array(placesLibraryOriginSchema).min(1),
});
export type PlacesLibraryDuplicateSide = z.infer<typeof placesLibraryDuplicateSideSchema>;

/**
 * A likely duplicate: both entries, why they look alike, which facts differ,
 * and whether they may be merged. `can_merge` is false while one side's own
 * place still holds a use the user cannot open any more (a trip they left).
 */
export const placesLibraryDuplicateSchema = z.object({
  a: placesLibraryDuplicateSideSchema,
  b: placesLibraryDuplicateSideSchema,
  reasons: z.array(z.enum(PLACES_LIBRARY_DUPLICATE_REASONS)).min(1),
  differing: z.array(z.enum(PLACES_LIBRARY_DUPLICATE_FIELDS)),
  can_merge: z.boolean(),
});
export type PlacesLibraryDuplicate = z.infer<typeof placesLibraryDuplicateSchema>;

export const placesLibraryDuplicatesResponseSchema = z.object({
  duplicates: z.array(placesLibraryDuplicateSchema),
  next_cursor: z.string().nullable(),
});
export type PlacesLibraryDuplicatesResponse = z.infer<typeof placesLibraryDuplicatesResponseSchema>;

/** A pair of entries by their keys, in either order. */
export const placesLibraryPairRequestSchema = z
  .object({
    a: placesLibraryKeySchema,
    b: placesLibraryKeySchema,
  })
  .strict();
export type PlacesLibraryPairRequest = z.infer<typeof placesLibraryPairRequestSchema>;

/**
 * Merge two entries into one place of the user's own. `leading` names the
 * entry whose name and position the place keeps; nothing is written into a
 * trip or a list.
 */
export const placesLibraryMergeRequestSchema = z
  .object({
    leading: placesLibraryKeySchema.describe('The entry whose name and position the merged place keeps'),
    other: placesLibraryKeySchema.describe('The entry merged into it'),
  })
  .strict();
export type PlacesLibraryMergeRequest = z.infer<typeof placesLibraryMergeRequestSchema>;

export const placesLibraryMergeResponseSchema = z.object({
  /** Pass it to the undo route to take the merge back. */
  merge_id: z.number().int(),
  entry: placesLibraryEntrySchema.nullable(),
});
export type PlacesLibraryMergeResponse = z.infer<typeof placesLibraryMergeResponseSchema>;

/** The merge an undo takes back, for MCP (REST names it in the path). */
export const placesLibraryUndoMergeRequestSchema = z.object({ merge_id: idSchema }).strict();
export type PlacesLibraryUndoMergeRequest = z.infer<typeof placesLibraryUndoMergeRequestSchema>;
