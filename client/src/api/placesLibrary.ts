import type {
  PlacesLibraryDetailResponse,
  PlacesLibraryKind,
  PlacesLibraryPageResponse,
  PlacesLibraryQueryInput,
} from '@trek/shared';
import apiClient from './client';

const base = '/addons/collections/library/places';

/** PLC-07/PLC-08 "All places": one page of entries, and one entry by the trip place or saved place it was opened from. */
export const placesLibraryApi = {
  list: (query: PlacesLibraryQueryInput = {}, signal?: AbortSignal): Promise<PlacesLibraryPageResponse> =>
    apiClient.get(base, { params: query, signal }).then((r) => r.data),
  detail: (kind: PlacesLibraryKind, id: number, signal?: AbortSignal): Promise<PlacesLibraryDetailResponse> =>
    apiClient.get(`${base}/${kind}/${id}`, { signal }).then((r) => r.data),
};
