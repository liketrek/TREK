import type { LibraryOwnedTagRow, LibraryTripTagRow } from '../../db/repositories/PlacesLibraryDetails.repository';
import type { EntryRows } from './places-library.helpers';
import type { PlacesLibraryEntryTag, PlacesLibraryTag } from '@trek/shared';

/**
 * PLC-21, the pure half of the tags on "All places". A place carries the tags
 * of the lists and trips it is in: a list's labels on its saved place, a trip's
 * tags on its trip place. Every member of the list or the trip sees them, and
 * they are changed there; All places only gathers them.
 */

/** A label of a list on one of its saved places, as the detail reads them. */
interface LibraryLabelTagRow {
  collection_place_id: number;
  id: number;
  name: string;
  color: string | null;
}

/** Two names are one tag when they read the same, whatever their case. */
function nameKey(name: string): string {
  return name.trim().toLowerCase();
}

/** Lower case for ASCII letters only, the way SQLite's `lower()` reads a name. */
function asciiLower(name: string): string {
  return name.replace(/[A-Z]/g, (char) => char.toLowerCase());
}

/**
 * The names a filter asks for, each in every spelling an engine folds a stored
 * name to (`lower(trim(name))`): SQLite lowers ASCII letters only, Postgres
 * every letter, so a name typed as stored matches on both, whatever its case.
 */
export function foldTagNames(names: readonly string[]): string[] {
  const folded = new Set<string>();
  for (const name of names) {
    const trimmed = name.trim();
    folded.add(trimmed.toLowerCase());
    folded.add(asciiLower(trimmed));
  }
  return [...folded];
}

/** A tag row as a detail names it. */
export function tagOf(row: { id: number; name: string; color: string | null }): PlacesLibraryTag {
  return { id: row.id, name: row.name, color: row.color };
}

/**
 * Each entry's tags in the entries' order: the tags on its trip places, then
 * the labels on its saved places, a name once whatever its case (the colour of
 * the first one read), sorted by name.
 */
export function entryTagsOf(
  entries: readonly EntryRows[],
  tripTags: readonly LibraryTripTagRow[],
  labels: readonly LibraryLabelTagRow[],
): PlacesLibraryEntryTag[][] {
  return entries.map((entry) => {
    const placeIds = new Set(entry.trips.map((trip) => trip.id));
    const savedIds = new Set(entry.saved.map((saved) => saved.id));
    const byName = new Map<string, PlacesLibraryEntryTag>();
    const add = (row: { name: string; color: string | null }) => {
      const key = nameKey(row.name);
      if (key !== '' && !byName.has(key)) byName.set(key, { name: row.name, color: row.color });
    };
    for (const row of tripTags) if (placeIds.has(row.place_id)) add(row);
    for (const row of labels) if (savedIds.has(row.collection_place_id)) add(row);
    return [...byName.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, tag]) => tag);
  });
}

/** The tags each trip or list owns, by its id. */
export function tagsByOwner(rows: readonly LibraryOwnedTagRow[]): Map<number, PlacesLibraryTag[]> {
  const owned = new Map<number, PlacesLibraryTag[]>();
  for (const row of rows) {
    const list = owned.get(row.owner_id) ?? [];
    list.push(tagOf(row));
    owned.set(row.owner_id, list);
  }
  return owned;
}

/**
 * The tags an origin can put on its place: every tag its trip or list owns, then
 * any tag the place already carries that is not one of them (an older personal
 * tag of someone on the trip), so taking it off can be undone from the same list.
 */
export function offeredTags(
  owned: readonly PlacesLibraryTag[],
  assigned: readonly PlacesLibraryTag[],
): PlacesLibraryTag[] {
  const ids = new Set(owned.map((tag) => tag.id));
  return [...owned, ...assigned.filter((tag) => !ids.has(tag.id))];
}
