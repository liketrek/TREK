import type { PlacesLibraryOrigin } from '@trek/shared';

/** The name an origin goes by: the list's or the trip's. */
export function originName(origin: PlacesLibraryOrigin): string {
  return origin.kind === 'list' ? origin.collection_name : origin.trip_title;
}
