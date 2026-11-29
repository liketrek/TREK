import type {
  PlacesLibraryDetailResponse,
  PlacesLibraryKind,
  PlacesLibraryPageResponse,
  PlacesLibraryQueryInput,
} from '@trek/shared';
import { mapsApi } from '../api/client';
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
};
