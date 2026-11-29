import type { LibraryCollectionPlaceRow, LibraryTripPlaceRow } from '../../db/repositories/PlacesLibrary.repository';
import type { CopyTarget, PlaceCopyChanges, PlaceCopyFacts } from '../common/place-copies.port';
import type { EntryRows } from './places-library.helpers';

/** The facts that follow from one copy to the others, in the order the port names them. */
const FACT_KEYS = [
  'name',
  'description',
  'address',
  'lat',
  'lng',
  'category_id',
  'image_url',
  'website',
  'phone',
] as const satisfies readonly (keyof PlaceCopyFacts)[];

/** The general facts of a trip place or a saved place. */
export function factsOf(row: LibraryTripPlaceRow | LibraryCollectionPlaceRow): PlaceCopyFacts {
  return {
    name: row.name,
    description: row.description ?? null,
    address: row.address ?? null,
    lat: row.lat ?? null,
    lng: row.lng ?? null,
    category_id: row.category_id ?? null,
    image_url: row.image_url ?? null,
    website: row.website ?? null,
    phone: row.phone ?? null,
  };
}

/** The facts that differ between `before` and `after`, with their value after. */
export function changesOf(before: PlaceCopyFacts, after: PlaceCopyFacts): PlaceCopyChanges {
  const changes: Record<string, unknown> = {};
  for (const key of FACT_KEYS) {
    if (before[key] !== after[key]) changes[key] = after[key];
  }
  return changes as PlaceCopyChanges;
}

/** Of `changes`, the ones a copy does not hold already; an existing difference elsewhere stays as it is. */
export function ownChangesOf(changes: PlaceCopyChanges, facts: PlaceCopyFacts): PlaceCopyChanges {
  const own: Record<string, unknown> = {};
  for (const key of FACT_KEYS) {
    if (key in changes && changes[key] !== facts[key]) own[key] = changes[key];
  }
  return own as PlaceCopyChanges;
}

/** Which copies an edit may reach, and the editor's checks on each. */
interface CopyReachOf {
  trips: boolean;
  lists: boolean;
  canEditTrip: (row: LibraryTripPlaceRow) => boolean;
  canEditList: (row: LibraryCollectionPlaceRow) => boolean;
}

/**
 * The copies of one entry an edit follows onto: every one but the use the edit
 * started from (from_list 0: a trip place, 1: a saved place), of the kinds it
 * reaches, that the editor may edit. Any other copy is skipped, never refused.
 */
export function copyTargetsOf(
  rows: EntryRows,
  origin: { fromList: number; id: number },
  reach: CopyReachOf,
): CopyTarget[] {
  const trips = reach.trips
    ? rows.trips
        .filter((row) => !(origin.fromList === 0 && origin.id === row.id) && reach.canEditTrip(row))
        .map((row): CopyTarget => ({ kind: 'trip', containerId: row.trip_id, placeId: row.id, facts: factsOf(row) }))
    : [];
  const lists = reach.lists
    ? rows.saved
        .filter((row) => !(origin.fromList === 1 && origin.id === row.id) && reach.canEditList(row))
        .map((row): CopyTarget => ({
          kind: 'list',
          containerId: row.collection_id,
          placeId: row.id,
          facts: factsOf(row),
        }))
    : [];
  return [...trips, ...lists];
}
