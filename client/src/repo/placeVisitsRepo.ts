import type {
  PlaceMediaResponse,
  PlacesLibraryKind,
  PlaceVisitsForPlaceResponse,
  PlaceVisitsListQuery,
  PlaceVisitsListResponse,
  PlaceVisitTripVisitedResponse,
} from '@trek/shared';

import { placeVisitsApi } from '../api/placeVisits';
import { requireOnline } from './onlineOnly';

/**
 * Visits (D7, D8), read only: the server derives them from the trips' day
 * plans for each reader with their own rights, so nothing is kept on the
 * device. Offline, every call throws `OnlineOnlyError`, which the views turn
 * into "nothing to show".
 */
export const placeVisitsRepo = {
  async list(query: PlaceVisitsListQuery = {}, signal?: AbortSignal): Promise<PlaceVisitsListResponse> {
    requireOnline();
    return await placeVisitsApi.list(query, signal);
  },

  async forPlace(kind: PlacesLibraryKind, id: number, signal?: AbortSignal): Promise<PlaceVisitsForPlaceResponse> {
    requireOnline();
    return await placeVisitsApi.forPlace(kind, id, signal);
  },

  async tripVisited(tripId: number, signal?: AbortSignal): Promise<PlaceVisitTripVisitedResponse> {
    requireOnline();
    return await placeVisitsApi.tripVisited(tripId, signal);
  },

  async media(kind: PlacesLibraryKind, id: number, signal?: AbortSignal): Promise<PlaceMediaResponse> {
    requireOnline();
    return await placeVisitsApi.media(kind, id, signal);
  },
};
