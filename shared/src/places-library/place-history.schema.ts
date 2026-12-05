import { idSchema } from '../common/primitives.schema';
import { PLACES_LIBRARY_KINDS } from './places-library.schema';

import { z } from 'zod';

/**
 * PLC-14: what changed in the details of a place of All places, when and by
 * whom, newest first, over every origin of the entry the reader reaches today
 * (its trip places and its saved places). A change of a trip or list the
 * reader cannot open is not there, and nothing hints at it: no count, no gap.
 *
 * Each change is one field of one origin, from one value to another. A value
 * cleared on purpose takes the earlier changes of that field along, so a
 * deleted note or address does not live on in the history.
 */

export const PLACE_HISTORY_PAGE_DEFAULT = 50;
export const PLACE_HISTORY_PAGE_MAX = 200;

/**
 * The details a history follows. `position` is the coordinates as
 * `lat,lng`, `category` the category's name as it was then, `image` the
 * picture's address, `opening_hours` the hours as the trip place stores
 * them (a trip place only), `status` the list status (a saved place only).
 */
export const PLACE_HISTORY_FIELDS = [
  'name',
  'address',
  'position',
  'category',
  'description',
  'notes',
  'website',
  'phone',
  'image',
  'opening_hours',
  'status',
] as const;
export type PlaceHistoryField = (typeof PLACE_HISTORY_FIELDS)[number];

/** A count from a query string: its digits, or a number. */
const countSchema = z.union([z.number().int(), z.string().regex(/^\d+$/)]).transform(Number);

/** Where to go on: the next_cursor of the page before. */
const cursorSchema = z
  .string()
  .regex(/^[1-9]\d{0,15}$/, 'Invalid cursor: pass the next_cursor of the page before')
  .describe('Where to go on: the next_cursor of the page before. Leave it out for the first page.');

const pageFields = {
  cursor: cursorSchema.optional(),
  limit: countSchema
    .pipe(z.number().int().min(1).max(PLACE_HISTORY_PAGE_MAX))
    .optional()
    .describe(`How many changes at most (default ${PLACE_HISTORY_PAGE_DEFAULT}, at most ${PLACE_HISTORY_PAGE_MAX})`),
};

/** The query of `GET .../library/places/{trip|list}/:id/history`. */
export const placeHistoryQuerySchema = z.object(pageFields).strict();
export type PlaceHistoryQuery = z.infer<typeof placeHistoryQuerySchema>;
export type PlaceHistoryQueryInput = z.input<typeof placeHistoryQuerySchema>;

/** The history of one entry, named by one of its origins (as the detail of All places is). */
export const placeHistoryRequestSchema = z
  .object({
    kind: z.enum(PLACES_LIBRARY_KINDS).describe('trip for a trip place id, list for a saved place id'),
    id: idSchema.describe('The place_id of a trip origin or the collection_place_id of a list origin'),
    ...pageFields,
  })
  .strict();
export type PlaceHistoryRequest = z.infer<typeof placeHistoryRequestSchema>;

/** The origin a change was made in: a trip place or a saved place. */
export const placeHistoryOriginSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('trip'),
    trip_id: z.number().int(),
    trip_title: z.string(),
    place_id: z.number().int(),
  }),
  z.object({
    kind: z.literal('list'),
    collection_id: z.number().int(),
    collection_name: z.string(),
    collection_place_id: z.number().int(),
  }),
]);
export type PlaceHistoryOrigin = z.infer<typeof placeHistoryOriginSchema>;

/** Who made a change; null where the account is gone or nobody did (an automatic fill). */
export const placeHistoryEditorSchema = z.object({
  id: z.number().int(),
  username: z.string(),
  avatar_url: z.string().nullable(),
});
export type PlaceHistoryEditor = z.infer<typeof placeHistoryEditorSchema>;

export const placeHistoryEntrySchema = z.object({
  id: z.number().int(),
  origin: placeHistoryOriginSchema,
  field: z.enum(PLACE_HISTORY_FIELDS),
  /** The value before, null where the field was empty. */
  old_value: z.string().nullable(),
  /** The value after; never null, since a cleared field leaves no change behind. */
  new_value: z.string().nullable(),
  editor: placeHistoryEditorSchema.nullable(),
  /** True for a value TREK filled in itself (a lookup after an import, a picture from the photo cache). */
  automatic: z.boolean(),
  /** When, as `YYYY-MM-DD HH:MM:SS` UTC. */
  changed_at: z.string().nullable(),
});
export type PlaceHistoryEntry = z.infer<typeof placeHistoryEntrySchema>;

export const placeHistoryPageResponseSchema = z.object({
  entries: z.array(placeHistoryEntrySchema),
  /** Passed back as cursor for the next page; null on the last. */
  next_cursor: z.string().nullable(),
});
export type PlaceHistoryPageResponse = z.infer<typeof placeHistoryPageResponseSchema>;
