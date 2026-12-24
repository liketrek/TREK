import { z } from 'zod';

/**
 * Maps / geo API contract — single source of truth for the /api/maps endpoints.
 *
 * server/src/nest/maps/maps.service.ts talks to Nominatim/Overpass (and
 * optionally Google Places when a key is configured) and applies the SSRF guard
 * on every outbound URL. The place objects these return are provider-shaped and
 * vary by source, so the response schemas keep them as open records — the
 * contract pins down the request shapes and the stable envelope fields, not the
 * provider blobs.
 *
 * Since the maps body-contract ratchet, the request schemas below are enforced
 * on the server via createZodDto wrappers (maps.dto.ts) and the global
 * ZodValidationPipe — invalid bodies get the pipe's uniform
 * { error: 'field: message; …' } envelope. The per-endpoint kill-switch
 * responses and the non-body validation (query params, URL params) keep their
 * bespoke bodies in the controller.
 */

const latLng = z.object({ lat: z.number(), lng: z.number() });

export const mapsSearchRequestSchema = z.object({
  query: z.string().min(1),
  // Optional bias toward a coordinate (lat/lng[/radius]); improves
  // foreign-region queries. z.number() is finite-only (zod v4), matching the
  // legacy Number.isFinite() check; radius was never validated beyond "number".
  locationBias: latLng.extend({ radius: z.number().optional() }).optional(),
  /**
   * Ask one provider alone for this search. The index and OpenStreetMap answer
   * first by default and Google is only asked when they find nothing; a caller
   * whose results were not the place they meant can send the same query to
   * Google instead. Ignored unless Google holds the keyed slot: without a
   * Google key, or with Amap or OpenStreetMap picked as the places provider,
   * the index and OpenStreetMap answer as usual.
   */
  provider: z.enum(['google']).optional(),
});
export type MapsSearchRequest = z.infer<typeof mapsSearchRequestSchema>;

/**
 * Places of any kind around a point, nearest first (#976). No category and no
 * box: the circle is the question. Both are capped, because the Google path
 * bills per call and a city centre has more named places than anyone reads.
 */
export const mapsNearbyRequestSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  /** Metres, 500 when left out. */
  radius: z.number().int().min(50).max(5000).optional(),
  /** How many places, 20 when left out. */
  limit: z.number().int().min(1).max(20).optional(),
});
export type MapsNearbyRequest = z.infer<typeof mapsNearbyRequestSchema>;

/**
 * Language of the answer, as a BCP 47 tag ("de", "pt-BR"). 35 characters holds
 * every real tag; the cap keeps a caller from filling the per-language caches
 * behind these routes with arbitrary strings.
 */
export const mapsLangSchema = z.string().max(35);

/** The `?lang=` query parameter every /api/maps route that names places reads. */
export const mapsLangQuerySchema = z.object({ lang: mapsLangSchema.optional() });

export const mapsAutocompleteRequestSchema = z.object({
  input: z.string().min(1).max(200),
  lang: mapsLangSchema.optional(),
  locationBias: z.object({ low: latLng, high: latLng }).optional(),
  /**
   * Ties the keystrokes of one search, and the details call that ends it, into a
   * single Google billing session. Google caps it at 36 URL-safe ASCII
   * characters; anything else is dropped rather than forwarded, so a bad token
   * degrades to per-request billing instead of failing the search.
   */
  sessionToken: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,36}$/)
    .optional(),
});
export type MapsAutocompleteRequest = z.infer<typeof mapsAutocompleteRequestSchema>;

export const mapsReverseQuerySchema = z.object({
  lat: z.string().min(1),
  lng: z.string().min(1),
  lang: mapsLangSchema.optional(),
});
export type MapsReverseQuery = z.infer<typeof mapsReverseQuerySchema>;

export const mapsResolveUrlRequestSchema = z.object({
  url: z.string().min(1),
});
export type MapsResolveUrlRequest = z.infer<typeof mapsResolveUrlRequestSchema>;

/** Provider-shaped place blob (Google/OSM fields differ); kept open by design. */
const placeRecord = z.record(z.string(), z.unknown());

export const mapsSearchResultSchema = z.object({
  places: z.array(placeRecord),
  source: z.string(),
});
export type MapsSearchResult = z.infer<typeof mapsSearchResultSchema>;

export const mapsAutocompleteSuggestionSchema = z.object({
  placeId: z.string(),
  mainText: z.string(),
  secondaryText: z.string(),
  /**
   * Which index this one row came from, when the answer is more than one index
   * interleaved. The list-level `source` cannot say it: the keystroke path asks
   * the TREK index and the OpenStreetMap layer together, so a single name above
   * the list marks half the rows wrong.
   *
   * Optional because Google and the Nominatim fallback each answer from one
   * place, and a row that names no source falls back to the list's.
   */
  source: z.string().optional(),
  /**
   * Where the place is, when the index that answered already said so.
   *
   * The OpenStreetMap layer returns coordinates with every row, and throwing
   * them away here cost the client a second round trip on every pick — and,
   * when that round trip failed, a text search built out of a name and its
   * local spelling, which is not a query anybody would type.
   */
  lat: z.number().optional(),
  lng: z.number().optional(),
});
export const mapsAutocompleteResultSchema = z.object({
  suggestions: z.array(mapsAutocompleteSuggestionSchema),
  source: z.string(),
});
export type MapsAutocompleteResult = z.infer<typeof mapsAutocompleteResultSchema>;

export const mapsPlaceDetailsResultSchema = z.object({
  place: placeRecord.nullable(),
  disabled: z.boolean().optional(),
});
export type MapsPlaceDetailsResult = z.infer<typeof mapsPlaceDetailsResultSchema>;

export const mapsPlacePhotoResultSchema = z.object({
  photoUrl: z.string().nullable(),
  attribution: z.string().nullable().optional(),
});
export type MapsPlacePhotoResult = z.infer<typeof mapsPlacePhotoResultSchema>;

export const mapsReverseResultSchema = z.object({
  name: z.string().nullable(),
  address: z.string().nullable(),
});
export type MapsReverseResult = z.infer<typeof mapsReverseResultSchema>;

export const mapsResolveUrlResultSchema = z.object({
  lat: z.number(),
  lng: z.number(),
  name: z.string().nullable(),
  address: z.string().nullable(),
  google_ftid: z.string().nullable().optional(),
});
export type MapsResolveUrlResult = z.infer<typeof mapsResolveUrlResultSchema>;

/**
 * Place enrichment — the photo candidates and description shown next to the
 * search field while adding a place.
 *
 * Unlike the endpoints above this one is not provider-shaped: the whole point
 * is that a Commons image and a Google photo arrive in the same shape, so the
 * column renders one strip regardless of which sources the instance has.
 * Everything nullable is genuinely optional per source — Commons gives us a
 * licence and an author, Google gives us neither in a form we may reproduce.
 */
export const placePhotoSourceSchema = z.enum(['google', 'wikimedia', 'wikipedia', 'cached', 'community']);
export type PlacePhotoSource = z.infer<typeof placePhotoSourceSchema>;

export const placePhotoCandidateSchema = z.object({
  /** Cache key, also the React key. Candidates use `<placeId>~p<n>`. */
  key: z.string(),
  /** Proxy URL (/api/maps/place-photo/<key>/bytes) — never a provider URL. */
  url: z.string(),
  /** Author/creator as the provider names them, not the provider itself. */
  attribution: z.string().nullable(),
  /** Short licence name, e.g. "CC BY-SA 4.0". */
  license: z.string().nullable(),
  licenseUrl: z.string().nullable(),
  /** The file description page, where the full terms live. */
  sourceUrl: z.string().nullable(),
  source: placePhotoSourceSchema,
});
export type PlacePhotoCandidate = z.infer<typeof placePhotoCandidateSchema>;

export const placeDescriptionSourceSchema = z.enum([
  'google',
  'osm',
  'wikivoyage',
  'wikipedia',
  /** Quoted from the place's own site, via the TREK Places API. */
  'website',
  /** Written by a TREK user, shared by an installation and checked before it was published. */
  'community',
]);
export type PlaceDescriptionSource = z.infer<typeof placeDescriptionSourceSchema>;

export const placeDescriptionSchema = z.object({
  text: z.string(),
  source: placeDescriptionSourceSchema,
  sourceUrl: z.string().nullable(),
  license: z.string().nullable(),
  /**
   * True when the text describes the CHAIN this place belongs to, not the place
   * itself — an article about L'Osteria the company, reached through the OSM
   * `brand:wikidata` tag, shown for a branch that nothing else describes.
   *
   * A flag rather than a source of its own: it is still a Wikipedia article
   * under the same licence, and the distinction the reader needs is "this is
   * about the brand", which the client says in the heading. Optional so a
   * payload written before this landed still parses.
   */
  aboutBrand: z.boolean().optional(),
});
export type PlaceDescription = z.infer<typeof placeDescriptionSchema>;

/**
 * A practical fact about a place, taken from its OpenStreetMap tags.
 *
 * This is what makes the column worth opening for a restaurant: places like
 * that have no encyclopaedia article and no photograph of their own, but they
 * very often carry a cuisine, opening hours and a link to their menu. The tags
 * arrive with the details lookup the dialog already makes, so none of this
 * costs an extra request.
 *
 * `kind` is translated client-side; `value` is provider data and stays as-is.
 */
export const placeFactKindSchema = z.enum([
  'rating',
  'cuisine',
  'openingHours',
  'menu',
  'outdoorSeating',
  'takeaway',
  'delivery',
  'wheelchair',
  'vegetarian',
  'vegan',
  'internetAccess',
]);
export type PlaceFactKind = z.infer<typeof placeFactKindSchema>;

export const placeFactSchema = z.object({
  kind: placeFactKindSchema,
  /** Free-text detail ("regional", "Mo-Sa 17:30+"); null for a plain yes. */
  value: z.string().nullable(),
  url: z.string().nullable(),
});
export type PlaceFact = z.infer<typeof placeFactSchema>;

/**
 * Opening hours as data rather than as a sentence.
 *
 * `PlaceHours`, not `PlaceOpeningHours`: the client already has an interface by
 * that name in `placeOpenState.ts` with a different shape, and two types with
 * one name in the same import graph is a trap for whoever reads it next.
 *
 * Both halves are needed and neither replaces the other. The weekday lines are
 * display text the provider localised for us and cannot be computed from;
 * `periods` is machine-readable and is the only thing that can answer "open
 * now" in the place's own timezone rather than the server's. Issue #1680 was
 * exactly this distinction.
 */
export const placeHoursTimePointSchema = z.object({
  /** Sunday is 0, the way Google numbers days. */
  day: z.number().int().min(0).max(6),
  hour: z.number().int().min(0).max(23),
  minute: z.number().int().min(0).max(59),
});
export type PlaceHoursTimePoint = z.infer<typeof placeHoursTimePointSchema>;

export const placeHoursPeriodSchema = z.object({
  open: placeHoursTimePointSchema,
  /** Absent or null means the place never closes (a 24/7 tag, an all-night bar). */
  close: placeHoursTimePointSchema.nullable().optional(),
});
export type PlaceHoursPeriod = z.infer<typeof placeHoursPeriodSchema>;

export const placeHoursSchema = z.object({
  /** Monday first, localised by the provider. Deliberately not fixed at seven entries. */
  weekdayDescriptions: z.array(z.string()),
  periods: z.array(placeHoursPeriodSchema).nullable().optional(),
  /** YYYY-MM-DD dates the weekly pattern does not describe (holidays and the like). */
  specialDays: z.array(z.string()).nullable().optional(),
});
export type PlaceHours = z.infer<typeof placeHoursSchema>;

export const placeRatingSchema = z.object({
  value: z.number(),
  /** Google's search results carry a rating but no count, so this is often null. */
  count: z.number().int().nullable(),
});
export type PlaceRating = z.infer<typeof placeRatingSchema>;

export const mapsPlaceEnrichmentRequestSchema = z.object({
  /** Google place id or `osm:<type>/<id>`; empty for a coordinate-only lookup. */
  placeId: z.string().max(300).optional(),
  lat: z.number(),
  lng: z.number(),
  /** Used to resolve a Wikipedia article when the place carries no wiki tag. */
  name: z.string().min(1).max(300),
  lang: mapsLangSchema.optional(),
  /**
   * The place record the client already holds from picking the search result.
   *
   * Enrichment needs the same OSM tags that lookup returned, and fetching them
   * again is not cheap: an Overpass lookup for a large relation was measured at
   * 12.8 seconds. Passing them along turns a second slow round trip into none.
   * Only the tags are read, and the wiki tag is re-validated before use, so a
   * doctored payload can at worst mislead the user who sent it. That holds for
   * the cache too: an answer whose description or links were read off these
   * details is served to this caller and not written to the per-instance
   * enrichment cache, and the index's own description is fetched from the
   * index rather than taken from here, so nothing a sender puts in this record
   * reaches another user's screen.
   */
  details: z.record(z.string(), z.unknown()).optional(),
});
export type MapsPlaceEnrichmentRequest = z.infer<typeof mapsPlaceEnrichmentRequestSchema>;

export const mapsPlaceEnrichmentResultSchema = z.object({
  photos: z.array(placePhotoCandidateSchema),
  description: placeDescriptionSchema.nullable(),
  facts: z.array(placeFactSchema),
  /**
   * Additive, and the `openingHours` / `rating` fact kinds stay in the enum
   * above even though nothing emits them any more: a cached payload written
   * before this landed is still valid, and so is an older server talking to a
   * newer client.
   */
  hours: placeHoursSchema.nullable().optional(),
  rating: placeRatingSchema.nullable().optional(),
  /** True when the admin switched enrichment off; the column then stays quiet. */
  disabled: z.boolean().optional(),
});
export type MapsPlaceEnrichmentResult = z.infer<typeof mapsPlaceEnrichmentResultSchema>;
