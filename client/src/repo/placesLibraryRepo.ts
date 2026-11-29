import type {
  PlacesLibraryDetailResponse,
  PlacesLibraryKind,
  PlacesLibraryPageResponse,
  PlacesLibraryQueryInput,
} from '@trek/shared';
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
};
