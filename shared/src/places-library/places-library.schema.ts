import { COLLECTION_STATUSES } from '../collection/collection.schema';
import { idParamSchema, idSchema } from '../common/primitives.schema';

import { z } from 'zod';

/**
 * PLC-07/PLC-08: "All places", every saved place of the lists a user can open
 * and every place of the trips they can open, read only, in one paged list,
 * and one entry of it in detail. A saved place and a trip place are one entry
 * only where the saved place names that trip place as its source, the user
 * still reaches it, and the two agree (the same provider id, or the same name
 * at the same spot); everything else stays an entry of its own.
 */

export const PLACES_LIBRARY_PAGE_DEFAULT = 50;
export const PLACES_LIBRARY_PAGE_MAX = 200;

/** Where an entry comes from: a trip, or a list of saved places. */
export const PLACES_LIBRARY_KINDS = ['trip', 'list'] as const;
export type PlacesLibraryKind = (typeof PLACES_LIBRARY_KINDS)[number];

/** By name (A to Z) or by the last change (newest first). */
export const PLACES_LIBRARY_SORTS = ['name', 'updated'] as const;
export type PlacesLibrarySort = (typeof PLACES_LIBRARY_SORTS)[number];

/** PLC-21: the most personal tags one filter or one assignment names. */
export const PLACES_LIBRARY_TAGS_MAX = 50;

/**
 * Personal tag ids as a filter takes them: a list of ids (MCP, JSON), or the
 * ids joined by commas as a query string carries them (`tag_ids=3,7`). Each
 * one is decimal digits naming a positive safe integer.
 */
export const placesLibraryTagIdsSchema = z
  .union([
    z.array(z.number().int().positive()),
    z
      .string()
      .regex(/^\d+(,\d+)*$/, 'Invalid id')
      .transform((joined) => joined.split(',').map(Number)),
  ])
  .pipe(
    z.array(z.number().int().positive().refine(Number.isSafeInteger, 'Invalid id')).min(1).max(PLACES_LIBRARY_TAGS_MAX),
  );

/** A count from a query string: its digits, or a number from a client that sends one. */
const pageLimitSchema = z
  .union([z.number().int(), z.string().regex(/^\d+$/)])
  .transform(Number)
  .pipe(z.number().int().min(1).max(PLACES_LIBRARY_PAGE_MAX));

export const placesLibraryQuerySchema = z
  .object({
    q: z.string().trim().max(100).optional().describe('A part of the name or the address, case ignored'),
    category_id: idParamSchema.optional().describe('Only places of this category'),
    kind: z
      .enum(PLACES_LIBRARY_KINDS)
      .optional()
      .describe('Only entries that come from a trip (trip) or from a list of saved places (list)'),
    collection_id: idParamSchema.optional().describe('Only entries in this list'),
    trip_id: idParamSchema.optional().describe('Only entries in this trip'),
    status: z.enum(COLLECTION_STATUSES).optional().describe('Only entries with this status in one of the lists'),
    tag_ids: placesLibraryTagIdsSchema
      .optional()
      .describe(
        'Only entries carrying at least one of these personal tags of the user (ids from list_tags; in a query string joined by commas)',
      ),
    sort: z
      .enum(PLACES_LIBRARY_SORTS)
      .optional()
      .describe('name (A to Z, the default) or updated (last changed first)'),
    cursor: z
      .string()
      // A cursor carries the sort value of the last entry, a place name among them.
      .max(4000)
      .optional()
      .describe('Where to go on: the next_cursor of the page before. Leave it out for the first page.'),
    limit: pageLimitSchema
      .optional()
      .describe(
        `How many entries at most (default ${PLACES_LIBRARY_PAGE_DEFAULT}, at most ${PLACES_LIBRARY_PAGE_MAX})`,
      ),
  })
  .strict();
export type PlacesLibraryQuery = z.infer<typeof placesLibraryQuerySchema>;
export type PlacesLibraryQueryInput = z.input<typeof placesLibraryQuerySchema>;

/** One entry by the origin it was opened from: a trip place id or a saved place id. */
export const placesLibraryDetailRequestSchema = z
  .object({
    kind: z.enum(PLACES_LIBRARY_KINDS).describe('trip for a trip place id, list for a saved place id'),
    id: idSchema.describe('The place_id of a trip origin or the collection_place_id of a list origin'),
  })
  .strict();
export type PlacesLibraryDetailRequest = z.infer<typeof placesLibraryDetailRequestSchema>;

/** PLC-21: a personal tag of the user on an entry. Nobody else sees it. */
export const placesLibraryTagSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  color: z.string().nullable(),
});
export type PlacesLibraryTag = z.infer<typeof placesLibraryTagSchema>;

export const placesLibraryCategorySchema = z.object({
  id: z.number().int(),
  name: z.string(),
  color: z.string().nullable(),
  icon: z.string().nullable(),
});
export type PlacesLibraryCategory = z.infer<typeof placesLibraryCategorySchema>;

/** The place as a list of saved places has it, and whether the user may change it there. */
export const placesLibraryListOriginSchema = z.object({
  kind: z.literal('list'),
  collection_id: z.number().int(),
  collection_name: z.string(),
  /** The list's own colour and symbol, null for the defaults. */
  collection_color: z.string().nullable().optional(),
  collection_icon: z.string().nullable().optional(),
  collection_place_id: z.number().int(),
  status: z.enum(COLLECTION_STATUSES),
  can_edit: z.boolean(),
  /** True when the user assigned this saved place to the entry's own place (D5), so it can be taken out again. */
  linked: z.boolean().optional(),
});
export type PlacesLibraryListOrigin = z.infer<typeof placesLibraryListOriginSchema>;

/** The place as a trip has it; read_only where the trip lets the user see but not change its places. */
export const placesLibraryTripOriginSchema = z.object({
  kind: z.literal('trip'),
  trip_id: z.number().int(),
  trip_title: z.string(),
  trip_start: z.string().nullable(),
  trip_end: z.string().nullable(),
  /** The trip's cover picture, null without one. */
  trip_cover: z.string().nullable().optional(),
  place_id: z.number().int(),
  can_edit: z.boolean(),
  read_only: z.boolean(),
  /** True when the user assigned this trip place to the entry's own place (D5), so it can be taken out again. */
  linked: z.boolean().optional(),
});
export type PlacesLibraryTripOrigin = z.infer<typeof placesLibraryTripOriginSchema>;

export const placesLibraryOriginSchema = z.discriminatedUnion('kind', [
  placesLibraryTripOriginSchema,
  placesLibraryListOriginSchema,
]);
export type PlacesLibraryOrigin = z.infer<typeof placesLibraryOriginSchema>;

/** How an entry is named: its own place, else its trip place, else its saved place. */
export const PLACES_LIBRARY_KEY_PATTERN = /^(own|trip|list):[1-9]\d{0,15}$/;
export const placesLibraryKeySchema = z
  .string()
  .regex(PLACES_LIBRARY_KEY_PATTERN, 'Invalid key')
  .describe('An entry key of list_all_places: own:<id>, trip:<place_id> or list:<collection_place_id>');

/**
 * One place of "All places". `key` stays the same across pages and sorts:
 * `own:<identity_id>` for uses the user put together as one place of their
 * own (D5), else `trip:<place_id>` when the entry has a trip origin, else
 * `list:<collection_place_id>`. Name, address, position and category are the
 * own place's, else the trip place's where there is one; trip origins come first.
 */
export const placesLibraryEntrySchema = z.object({
  key: z.string(),
  /** The user's own place this entry is, or null for an entry no one put together. */
  identity_id: z.number().int().nullable().optional(),
  name: z.string(),
  address: z.string().nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  category: placesLibraryCategorySchema.nullable(),
  image_url: z.string().nullable(),
  updated_at: z.string().nullable(),
  origins: z.array(placesLibraryOriginSchema).min(1),
  /**
   * D7/PLC-10: how many days the user visited this entry, read from the
   * trips they reach (a dated day up to today with the place planned on it,
   * the stop naming no one or them), each day once however many of its uses
   * name it, and the latest of them; 0 and null for none.
   */
  visit_count: z.number().int().nonnegative().optional(),
  last_visit: z.string().nullable().optional(),
  /**
   * PLC-21: the user's own personal tags on this entry, by name: the ones on
   * its own place (and on one merged into it) and on any of its uses. Private:
   * only ever the asking user's.
   */
  tags: z.array(placesLibraryTagSchema).optional(),
});
export type PlacesLibraryEntry = z.infer<typeof placesLibraryEntrySchema>;

/** How many entries the search and category reach, as a whole and by where they come from. */
export const placesLibraryCountsSchema = z.object({
  all: z.number().int().nonnegative(),
  trip: z.number().int().nonnegative(),
  list: z.number().int().nonnegative(),
});
export type PlacesLibraryCounts = z.infer<typeof placesLibraryCountsSchema>;

export const placesLibraryPageResponseSchema = z.object({
  entries: z.array(placesLibraryEntrySchema),
  /** Entries every filter of the query matches, on every page. */
  total: z.number().int().nonnegative(),
  /** Entries `q`, `category_id` and `tag_ids` match, whatever the other filters say, for the kind tabs. */
  counts: placesLibraryCountsSchema,
  next_cursor: z.string().nullable(),
});
export type PlacesLibraryPageResponse = z.infer<typeof placesLibraryPageResponseSchema>;

/** The general facts of a place as one origin stores them; two origins of one entry may differ. */
export const placesLibraryInfoSchema = z.object({
  name: z.string(),
  address: z.string().nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  description: z.string().nullable(),
  website: z.string().nullable(),
  phone: z.string().nullable(),
  image_url: z.string().nullable(),
  category: placesLibraryCategorySchema.nullable(),
});
export type PlacesLibraryInfo = z.infer<typeof placesLibraryInfoSchema>;

/** The votes on a place where it is: their mean, how many, and the user's own. */
export const placesLibraryRatingSchema = z.object({
  average: z.number().nullable(),
  count: z.number().int().nonnegative(),
  mine: z.number().int().nullable(),
});
export type PlacesLibraryRating = z.infer<typeof placesLibraryRatingSchema>;

export const placesLibraryLabelSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  color: z.string().nullable(),
});

/** A day of the trip the place is planned on, with its time there when one is set. */
export const placesLibraryDaySchema = z.object({
  day_id: z.number().int(),
  day_number: z.number().int(),
  date: z.string().nullable(),
  title: z.string().nullable(),
  time: z.string().nullable(),
  end_time: z.string().nullable(),
});
export type PlacesLibraryDay = z.infer<typeof placesLibraryDaySchema>;

/** What a list keeps of the place: its facts, the list's notes and labels, and the members' votes. */
export const placesLibraryListDetailSchema = z.object({
  kind: z.literal('list'),
  collection_place_id: z.number().int(),
  info: placesLibraryInfoSchema,
  notes: z.string().nullable(),
  labels: z.array(placesLibraryLabelSchema),
  rating: placesLibraryRatingSchema,
});
export type PlacesLibraryListDetail = z.infer<typeof placesLibraryListDetailSchema>;

/** What a trip keeps of the place: its facts, the trip's notes and votes, the days, and whether a stay or booking uses it. */
export const placesLibraryTripDetailSchema = z.object({
  kind: z.literal('trip'),
  place_id: z.number().int(),
  info: placesLibraryInfoSchema,
  notes: z.string().nullable(),
  rating: placesLibraryRatingSchema,
  days: z.array(placesLibraryDaySchema),
  has_accommodation: z.boolean(),
  has_reservation: z.boolean(),
});
export type PlacesLibraryTripDetail = z.infer<typeof placesLibraryTripDetailSchema>;

export const placesLibraryDetailSchema = z.discriminatedUnion('kind', [
  placesLibraryTripDetailSchema,
  placesLibraryListDetailSchema,
]);
export type PlacesLibraryDetail = z.infer<typeof placesLibraryDetailSchema>;

/** One entry with what each of its origins holds, in the order of `entry.origins`. */
export const placesLibraryDetailResponseSchema = z.object({
  entry: placesLibraryEntrySchema,
  details: z.array(placesLibraryDetailSchema),
});
export type PlacesLibraryDetailResponse = z.infer<typeof placesLibraryDetailResponseSchema>;
