/**
 * Where Places lives (PLC-07). The old Collections area moved under /places: the
 * overview of every place from the trips and lists is /places, the union of the
 * saved lists /places/saved, and one list /places/:id. The old /collections links
 * (bookmarks, notifications, the assistant's cards) are sent on by the router.
 */
export const PLACES_ROOT = '/places';
export const PLACES_SAVED = '/places/saved';

/** Router state for a trip or list opened from a place's origins on mobile. */
export const MOBILE_PLACES_ORIGIN = 'mobile-places';

/** The path of one list, of the saved union (`'saved'`) or of the overview (`'library'`). */
export function placesPath(target: number | 'saved' | 'library' | null | undefined): string {
  if (typeof target === 'number') return `${PLACES_ROOT}/${target}`;
  return target === 'saved' ? PLACES_SAVED : PLACES_ROOT;
}

/** The new home of an old /collections path, query string kept. Null when it is not one. */
export function placesPathForLegacy(pathname: string, search = ''): string | null {
  const match = /^\/collections(?:\/(\d+))?\/?$/.exec(pathname);
  if (!match) return null;
  return `${match[1] ? placesPath(Number(match[1])) : PLACES_ROOT}${search}`;
}
