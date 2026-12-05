import {
  ANCHOR_LIST,
  ANCHOR_OWN,
  ANCHOR_SPAN,
  ANCHOR_TRIP,
  type LibraryAnchorRow,
  type LibraryCollectionPlaceRow,
  type LibraryIdentityRow,
  type LibraryPosition,
  type LibrarySort,
  type LibraryTripPlaceRow,
  type LibraryUseRow,
} from '../../db/repositories/PlacesLibrary.repository';
import type { LibraryRatingRow } from '../../db/repositories/PlacesLibraryDetails.repository';
import { avatarUrl } from '../common/avatarUrl';
import {
  collectionStatusSchema,
  PLACES_LIBRARY_KEY_PATTERN,
  PLACES_LIBRARY_SORTS,
  type PlacesLibraryCategory,
  type PlacesLibraryEntry,
  type PlacesLibraryInfo,
  type PlacesLibraryKind,
  type PlacesLibraryListOrigin,
  type PlacesLibraryRating,
  type PlacesLibraryTripOrigin,
  type PlacesLibraryVote,
} from '@trek/shared';

import { z } from 'zod';

/** A cursor as it is encoded: the sort it belongs to, the last entry's sort value and its key. */
const cursorSchema = z.tuple([z.enum(PLACES_LIBRARY_SORTS), z.string(), z.number().int()]);

const PREFIX_OF_KIND: Record<number, string> = { [ANCHOR_TRIP]: 'trip', [ANCHOR_LIST]: 'list', [ANCHOR_OWN]: 'own' };
const KIND_OF_PREFIX: Record<string, number> = { trip: ANCHOR_TRIP, list: ANCHOR_LIST, own: ANCHOR_OWN };

/** The key an entry is known by: own:<id>, trip:<place id> or list:<saved place id>. */
export function entryKey(anchor: number): string {
  return `${PREFIX_OF_KIND[anchor % ANCHOR_SPAN] ?? 'list'}:${Math.floor(anchor / ANCHOR_SPAN)}`;
}

/** The anchor an entry key names, or null for a key no entry can have. */
export function anchorOfKey(key: string): number | null {
  if (!PLACES_LIBRARY_KEY_PATTERN.test(key)) return null;
  const [prefix = '', digits = ''] = key.split(':');
  const kind = KIND_OF_PREFIX[prefix];
  const anchor = Number(digits) * ANCHOR_SPAN + (kind ?? 0);
  return kind === undefined || !Number.isSafeInteger(anchor) ? null : anchor;
}

/** The own place an anchor names, or null for an entry no one put together. */
export function identityOfAnchor(anchor: number): number | null {
  return anchor % ANCHOR_SPAN === ANCHOR_OWN ? Math.floor(anchor / ANCHOR_SPAN) : null;
}

/** The anchor of the user's own place `id`. */
export function anchorOfIdentity(id: number): number {
  return id * ANCHOR_SPAN + ANCHOR_OWN;
}

/** How a use is named: `trip:<place id>` or `list:<saved place id>`. */
export function useKey(fromList: number, id: number): string {
  return `${fromList === 0 ? 'trip' : 'list'}:${id}`;
}

/** How many ids one `IN (...)` of the library binds at most. */
export const IN_LIST_CHUNK = 500;

/**
 * Reads `items` in blocks of `IN_LIST_CHUNK` and joins what each block
 * answered, in the blocks' order; nothing is read for no items. Keeps a large
 * library under SQLite's and Postgres' limits on bound parameters.
 */
export async function readInChunks<T, R>(items: readonly T[], read: (chunk: T[]) => Promise<R[]>): Promise<R[]> {
  const chunks = Array.from({ length: Math.ceil(items.length / IN_LIST_CHUNK) }, (_, index) =>
    items.slice(index * IN_LIST_CHUNK, (index + 1) * IN_LIST_CHUNK),
  );
  return (await Promise.all(chunks.map(read))).flat();
}

/** The `from_list` of a use kind. */
export function fromListOf(kind: PlacesLibraryKind): number {
  return kind === 'trip' ? 0 : 1;
}

/** The value an entry stands at in the order of `sort`, as a cursor carries it. */
function sortValueOf(sort: LibrarySort, anchor: LibraryAnchorRow): string {
  if (sort === 'name') return anchor.sort_name;
  if (sort === 'updated') return anchor.sort_time;
  return String(anchor.sort_rating);
}

/** The position after which the next page starts, opaque to the client. */
export function encodeLibraryCursor(sort: LibrarySort, anchor: LibraryAnchorRow): string {
  return Buffer.from(JSON.stringify([sort, sortValueOf(sort, anchor), anchor.anchor_key])).toString('base64url');
}

/** The position a cursor names, or null for one this sort did not hand out. */
export function decodeLibraryCursor(sort: LibrarySort, cursor: string): LibraryPosition | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  const result = cursorSchema.safeParse(parsed);
  if (!result.success || result.data[0] !== sort) return null;
  // The rating sort's value is a whole score (see RATING_SCORE_SCALE).
  if (sort === 'rating' && !/^-?\d{1,10}$/.test(result.data[1])) return null;
  return { value: result.data[1], key: result.data[2] };
}

/** One vote as the place shows it beside its stars: who cast it, their picture and the stars. */
function voteOf(row: LibraryRatingRow): PlacesLibraryVote {
  return {
    user_id: row.user_id,
    username: row.username ?? '',
    avatar_url: avatarUrl({ avatar: row.avatar ?? null }),
    rating: row.rating,
  };
}

/**
 * The votes of one place: their mean, how many there are, the user's own and
 * who cast them, in the order they were cast (changed, then row).
 */
export function ratingOf(rows: readonly LibraryRatingRow[], userId: number): PlacesLibraryRating {
  if (rows.length === 0) return { average: null, count: 0, mine: null, votes: [] };
  const sum = rows.reduce((total, row) => total + row.rating, 0);
  const cast = [...rows].sort((a, b) => (castAfter(a, b) ? 1 : castAfter(b, a) ? -1 : 0));
  return {
    average: sum / rows.length,
    count: rows.length,
    mine: rows.find((row) => row.user_id === userId)?.rating ?? null,
    votes: cast.map(voteOf),
  };
}

/**
 * Whether vote `a` came after vote `b`: changed later, or on the same second
 * in a later row (only a tiebreak that keeps the answer stable: two votes
 * changed in one second carry the same stars when one vote wrote both).
 */
export function castAfter(
  a: { changed_at?: string | null; id?: number },
  b: { changed_at?: string | null; id?: number },
): boolean {
  const at = a.changed_at ?? '';
  const bt = b.changed_at ?? '';
  return at !== bt ? at > bt : (a.id ?? 0) > (b.id ?? 0);
}

/**
 * The votes on the copies of one place as one: each person once, with the
 * vote they changed last where they voted differently on two copies, then their
 * mean, how many and the user's own.
 */
export function unifiedRatingOf(rows: readonly LibraryRatingRow[], userId: number): PlacesLibraryRating {
  const last = new Map<number, LibraryRatingRow>();
  for (const row of rows) {
    const seen = last.get(row.user_id);
    if (seen === undefined || castAfter(row, seen)) last.set(row.user_id, row);
  }
  return ratingOf([...last.values()], userId);
}

type FactsRow = LibraryTripPlaceRow | LibraryCollectionPlaceRow;
type LeadRow = FactsRow | LibraryIdentityRow;

export function categoryOf(row: LeadRow): PlacesLibraryCategory | null {
  if (row.category_id === null || row.category_name === null) return null;
  return { id: row.category_id, name: row.category_name, color: row.category_color, icon: row.category_icon };
}

/** The general facts of a place as this row keeps them. */
export function infoOf(row: FactsRow): PlacesLibraryInfo {
  return {
    name: row.name,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    description: row.description,
    website: row.website,
    phone: row.phone,
    image_url: row.image_url,
    category: categoryOf(row),
  };
}

function tripOriginOf(row: LibraryTripPlaceRow, canEdit: boolean, linked: boolean): PlacesLibraryTripOrigin {
  return {
    kind: 'trip',
    trip_id: row.trip_id,
    trip_title: row.trip_title,
    trip_start: row.trip_start,
    trip_end: row.trip_end,
    trip_cover: row.trip_cover ?? null,
    place_id: row.id,
    can_edit: canEdit,
    read_only: !canEdit,
    linked,
  };
}

function listOriginOf(row: LibraryCollectionPlaceRow, canEdit: boolean, linked: boolean): PlacesLibraryListOrigin {
  return {
    kind: 'list',
    collection_id: row.collection_id,
    collection_name: row.collection_name,
    collection_color: row.collection_color ?? null,
    collection_icon: row.collection_icon ?? null,
    collection_place_id: row.id,
    status: collectionStatusSchema.parse(row.status),
    can_edit: canEdit,
    linked,
  };
}

/** What may be done with each origin, as the service resolved it. */
export interface OriginAccess {
  canEditTrip: (row: LibraryTripPlaceRow) => boolean;
  canEditList: (row: LibraryCollectionPlaceRow) => boolean;
}

/** One entry's rows: the user's own place where it is one, its trip places and its saved places. */
export interface EntryRows {
  anchor: number;
  identity: LibraryIdentityRow | null;
  trips: LibraryTripPlaceRow[];
  saved: LibraryCollectionPlaceRow[];
  /** The uses the user linked themselves, by `useKey`. */
  linked: ReadonlySet<string>;
}

/**
 * The rows of each anchor, in the anchors' order. An anchor whose rows went
 * away between the reads (a place deleted in between, an own place pruned) is
 * left out.
 */
export function rowsByAnchor(
  anchors: readonly number[],
  uses: readonly LibraryUseRow[],
  trips: readonly LibraryTripPlaceRow[],
  saved: readonly LibraryCollectionPlaceRow[],
  identities: readonly LibraryIdentityRow[],
): EntryRows[] {
  const tripById = new Map(trips.map((row) => [row.id, row]));
  const savedById = new Map(saved.map((row) => [row.id, row]));
  const identityById = new Map(identities.map((row) => [row.id, row]));
  return anchors.flatMap((anchor) => {
    const own = uses.filter((use) => use.anchor_key === anchor);
    const identityId = identityOfAnchor(anchor);
    const identity = identityId === null ? null : (identityById.get(identityId) ?? null);
    if (identityId !== null && identity === null) return [];
    const entry: EntryRows = {
      anchor,
      identity,
      trips: own.flatMap((use) => {
        const row = use.from_list === 0 ? tripById.get(use.use_id) : undefined;
        return row ? [row] : [];
      }),
      saved: own.flatMap((use) => {
        const row = use.from_list === 1 ? savedById.get(use.use_id) : undefined;
        return row ? [row] : [];
      }),
      linked: new Set(own.filter((use) => use.linked).map((use) => useKey(use.from_list, use.use_id))),
    };
    return entry.trips.length > 0 || entry.saved.length > 0 ? [entry] : [];
  });
}

/** The facts an entry shows: its own place's, else its first trip place's, else its first saved place's. */
export function leadOf(rows: EntryRows): LeadRow {
  const lead = rows.identity ?? rows.trips[0] ?? rows.saved[0];
  // rowsByAnchor never hands out an entry with neither a trip place nor a saved place.
  if (!lead) throw new Error('An entry without a place');
  return lead;
}

/** The facts of the use that stands first in an entry: its first trip place, else its first saved place. */
export function firstUseOf(rows: EntryRows): FactsRow {
  const first = rows.trips[0] ?? rows.saved[0];
  if (!first) throw new Error('An entry without a place');
  return first;
}

/** The origins of an entry: its trip places first, then its saved places. */
export function originsOf(rows: EntryRows, access: OriginAccess): PlacesLibraryEntry['origins'] {
  return [
    ...rows.trips.map((row) => tripOriginOf(row, access.canEditTrip(row), rows.linked.has(useKey(0, row.id)))),
    ...rows.saved.map((row) => listOriginOf(row, access.canEditList(row), rows.linked.has(useKey(1, row.id)))),
  ];
}

/** An entry of the list: its own place's facts, else its trip place's where there is one. */
export function entryOf(rows: EntryRows, access: OriginAccess): PlacesLibraryEntry {
  const lead = leadOf(rows);
  const facts: FactsRow[] = [...rows.trips, ...rows.saved];
  return {
    key: entryKey(rows.anchor),
    identity_id: rows.identity?.id ?? null,
    name: lead.name,
    address: lead.address,
    lat: lead.lat,
    lng: lead.lng,
    category: categoryOf(lead),
    image_url: facts.find((row) => row.image_url !== null)?.image_url ?? null,
    updated_at: lead.updated_at,
    origins: originsOf(rows, access),
  };
}

/** Groups rows by one numeric field, keeping their order. */
export function groupBy<T>(rows: readonly T[], keyOf: (row: T) => number): Map<number, T[]> {
  const groups = new Map<number, T[]>();
  for (const row of rows) groups.set(keyOf(row), [...(groups.get(keyOf(row)) ?? []), row]);
  return groups;
}
