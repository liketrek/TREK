import type { PersonalTagAssignment } from '../../db/repositories/PersonalPlaceTags.repository';
import type { LibraryEntryTagRow } from '../../db/repositories/PlacesLibrary.repository';
import { ANCHOR_LIST, ANCHOR_OWN, ANCHOR_SPAN, ANCHOR_TRIP } from '../../db/repositories/PlacesLibrary.repository';
import type { EntryRows } from './places-library.helpers';
import type { PlacesLibraryTag } from '@trek/shared';

/**
 * PLC-21, the pure half of the personal tags on "All places": where an entry's
 * tags are read from, where a new one is put, and which rows belong to which
 * entry.
 */

interface TagTargets {
  identityIds: number[];
  placeIds: number[];
  collectionPlaceIds: number[];
}

/**
 * Everything the entries' tags can sit on: their own places, trip places and
 * saved places. Read for showing them and for taking one off, so a tag comes
 * off every copy of it on the entry.
 */
export function tagTargetsOf(rows: readonly EntryRows[]): TagTargets {
  return {
    identityIds: rows.flatMap((row) => (row.identity ? [row.identity.id] : [])),
    placeIds: rows.flatMap((row) => row.trips.map((trip) => trip.id)),
    collectionPlaceIds: rows.flatMap((row) => row.saved.map((saved) => saved.id)),
  };
}

/** Whether a tag row sits on the entry: on its own place (or one merged into it), or on one of its uses. */
function belongsTo(row: LibraryEntryTagRow, entry: EntryRows): boolean {
  const identityId = entry.identity?.id;
  if (identityId !== undefined && row.user_place_id !== null) {
    return row.user_place_id === identityId || row.merged_into_id === identityId;
  }
  if (row.place_id !== null) return entry.trips.some((trip) => trip.id === row.place_id);
  if (row.collection_place_id !== null) return entry.saved.some((saved) => saved.id === row.collection_place_id);
  return false;
}

/** Each entry's tags, once each, in the name order the rows come in. */
export function tagsByEntry(entries: readonly EntryRows[], rows: readonly LibraryEntryTagRow[]): PlacesLibraryTag[][] {
  return entries.map((entry) => {
    const seen = new Set<number>();
    return rows.flatMap((row) => {
      if (seen.has(row.id) || !belongsTo(row, entry)) return [];
      seen.add(row.id);
      return [{ id: row.id, name: row.name, color: row.color }];
    });
  });
}

/** The target a tag of the entry `anchor` is put on: its own place, else the trip place or saved place it is. */
export function assignmentOf(anchor: number, tagId: number): PersonalTagAssignment {
  const id = Math.floor(anchor / ANCHOR_SPAN);
  const kind = anchor % ANCHOR_SPAN;
  return {
    tag_id: tagId,
    user_place_id: kind === ANCHOR_OWN ? id : null,
    place_id: kind === ANCHOR_TRIP ? id : null,
    collection_place_id: kind === ANCHOR_LIST ? id : null,
  };
}

/** The ids once each, in their first order. */
export function uniqueIds(ids: readonly number[]): number[] {
  return [...new Set(ids)];
}
