import type {
  LibraryAnchorRow,
  LibraryCollectionPlaceRow,
  LibraryPosition,
  LibraryRatingRow,
  LibrarySort,
  LibraryTripPlaceRow,
} from '../../db/repositories/PlacesLibrary.repository';
import {
  collectionStatusSchema,
  PLACES_LIBRARY_SORTS,
  type PlacesLibraryCategory,
  type PlacesLibraryEntry,
  type PlacesLibraryInfo,
  type PlacesLibraryListOrigin,
  type PlacesLibraryRating,
  type PlacesLibraryTripOrigin,
} from '@trek/shared';

import { z } from 'zod';

/** A cursor as it is encoded: the sort it belongs to, the last entry's sort value and its key. */
const cursorSchema = z.tuple([z.enum(PLACES_LIBRARY_SORTS), z.string(), z.number().int()]);

/** The key an entry is known by: its trip place id when it has one, else its saved place id negated. */
export function entryKey(anchor: number): string {
  return anchor > 0 ? `trip:${anchor}` : `list:${-anchor}`;
}

/** The position after which the next page starts, opaque to the client. */
export function encodeLibraryCursor(sort: LibrarySort, anchor: LibraryAnchorRow): string {
  const value = sort === 'name' ? anchor.sort_name : anchor.sort_time;
  return Buffer.from(JSON.stringify([sort, value, anchor.anchor_key])).toString('base64url');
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
  return { value: result.data[1], key: result.data[2] };
}

/** The votes of one place: their mean, how many there are, and the user's own. */
export function ratingOf(rows: readonly LibraryRatingRow[], userId: number): PlacesLibraryRating {
  if (rows.length === 0) return { average: null, count: 0, mine: null };
  const sum = rows.reduce((total, row) => total + row.rating, 0);
  return {
    average: sum / rows.length,
    count: rows.length,
    mine: rows.find((row) => row.user_id === userId)?.rating ?? null,
  };
}

type FactsRow = LibraryTripPlaceRow | LibraryCollectionPlaceRow;

function categoryOf(row: FactsRow): PlacesLibraryCategory | null {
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

function tripOriginOf(row: LibraryTripPlaceRow, canEdit: boolean): PlacesLibraryTripOrigin {
  return {
    kind: 'trip',
    trip_id: row.trip_id,
    trip_title: row.trip_title,
    trip_start: row.trip_start,
    trip_end: row.trip_end,
    place_id: row.id,
    can_edit: canEdit,
    read_only: !canEdit,
  };
}

function listOriginOf(row: LibraryCollectionPlaceRow, canEdit: boolean): PlacesLibraryListOrigin {
  return {
    kind: 'list',
    collection_id: row.collection_id,
    collection_name: row.collection_name,
    collection_place_id: row.id,
    status: collectionStatusSchema.parse(row.status),
    can_edit: canEdit,
  };
}

/** What may be done with each origin, as the service resolved it. */
export interface OriginAccess {
  canEditTrip: (row: LibraryTripPlaceRow) => boolean;
  canEditList: (row: LibraryCollectionPlaceRow) => boolean;
}

/** One entry's rows: its trip place where it has one, and its saved places. */
export interface EntryRows {
  anchor: number;
  trip: LibraryTripPlaceRow | null;
  saved: LibraryCollectionPlaceRow[];
}

/**
 * The rows of each anchor, in the anchors' order. An anchor whose rows went
 * away between the reads (a place deleted in between) is left out.
 */
export function rowsByAnchor(
  anchors: readonly number[],
  trips: readonly LibraryTripPlaceRow[],
  saved: readonly LibraryCollectionPlaceRow[],
): EntryRows[] {
  const tripById = new Map(trips.map((row) => [row.id, row]));
  return anchors.flatMap((anchor) => {
    if (anchor > 0) {
      const trip = tripById.get(anchor);
      if (!trip) return [];
      return [{ anchor, trip, saved: saved.filter((row) => row.grouped_place_id === anchor) }];
    }
    const own = saved.filter((row) => row.id === -anchor && row.grouped_place_id === null);
    return own.length > 0 ? [{ anchor, trip: null, saved: own }] : [];
  });
}

/** An entry of the list: the trip place's facts where there is one, the trip origin first. */
export function entryOf(rows: EntryRows, access: OriginAccess): PlacesLibraryEntry {
  // rowsByAnchor never hands out an entry with neither a trip place nor a saved place.
  const lead: FactsRow = rows.trip ?? rows.saved[0];
  const origins = [
    ...(rows.trip ? [tripOriginOf(rows.trip, access.canEditTrip(rows.trip))] : []),
    ...rows.saved.map((row) => listOriginOf(row, access.canEditList(row))),
  ];
  return {
    key: entryKey(rows.anchor),
    name: lead.name,
    address: lead.address,
    lat: lead.lat,
    lng: lead.lng,
    category: categoryOf(lead),
    image_url: lead.image_url ?? rows.saved.find((row) => row.image_url !== null)?.image_url ?? null,
    updated_at: lead.updated_at,
    origins,
  };
}

/** Groups rows by one numeric field, keeping their order. */
export function groupBy<T>(rows: readonly T[], keyOf: (row: T) => number): Map<number, T[]> {
  const groups = new Map<number, T[]>();
  for (const row of rows) groups.set(keyOf(row), [...(groups.get(keyOf(row)) ?? []), row]);
  return groups;
}
