import type { PlaceHistoryPageResponse, PlaceHistoryQueryInput, PlacesLibraryKind } from '@trek/shared';
import { placeHistoryApi } from '../api/placeHistory';
import { requireOnline } from './onlineOnly';

/**
 * PLC-14, online only like the rest of All places: which changes a person
 * may see follows from the trips and lists they reach right now, which only
 * the server knows at the moment it is asked, so there is no cache to answer
 * from.
 */
export const placeHistoryRepo = {
  async history(
    kind: PlacesLibraryKind,
    id: number,
    query: PlaceHistoryQueryInput = {},
    signal?: AbortSignal
  ): Promise<PlaceHistoryPageResponse> {
    requireOnline();
    return await placeHistoryApi.history(kind, id, query, signal);
  },
};
