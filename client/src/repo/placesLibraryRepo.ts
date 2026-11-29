import type {
  PlacesLibraryDetailResponse,
  PlacesLibraryKind,
  PlacesLibraryPageResponse,
  PlacesLibraryQueryInput,
} from '@trek/shared';
import { mapsApi, placesApi } from '../api/client';
import { collectionsApi } from '../api/collections';
import { placesLibraryApi } from '../api/placesLibrary';
import { requireOnline } from './onlineOnly';

/**
 * PLC-07/PLC-08, online only on purpose, like the collections themselves:
 * "All places" reads across every list and trip the user can open, and which
 * those are is decided by the server at the moment it is asked, so there is no
 * cache it could answer from.
 */
export const placesLibraryRepo = {
  async list(query: PlacesLibraryQueryInput = {}, signal?: AbortSignal): Promise<PlacesLibraryPageResponse> {
    requireOnline();
    return await placesLibraryApi.list(query, signal);
  },

  async detail(kind: PlacesLibraryKind, id: number, signal?: AbortSignal): Promise<PlacesLibraryDetailResponse> {
    requireOnline();
    return await placesLibraryApi.detail(kind, id, signal);
  },

  /**
   * A cover photo from the maps provider for a place without its own image, the one
   * the lists show too: looked up by the place's position. Null when there is none.
   */
  async coverPhoto(place: { name: string; lat: number | null; lng: number | null }): Promise<string | null> {
    if (place.lat == null || place.lng == null) return null;
    requireOnline();
    const res = await mapsApi.placePhoto(`${place.lat},${place.lng}`, place.lat, place.lng, place.name);
    return res?.photoUrl ?? null;
  },

  /**
   * PLC-17: the notes one origin keeps of the place, written where they live: a
   * saved place's notes in its list, a trip place's in its trip. Who may write
   * them is the list's or the trip's own rule, checked by the server.
   */
  async saveNotes(
    origin: { kind: 'trip'; trip_id: number; place_id: number } | { kind: 'list'; collection_place_id: number },
    notes: string | null
  ): Promise<void> {
    requireOnline();
    if (origin.kind === 'list') await collectionsApi.updatePlace(origin.collection_place_id, { notes });
    else await placesApi.update(origin.trip_id, origin.place_id, { notes });
  },
};
