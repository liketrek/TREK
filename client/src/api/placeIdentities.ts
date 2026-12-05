import type {
  PlacesLibraryDuplicatesQueryInput,
  PlacesLibraryDuplicatesResponse,
  PlacesLibraryEntryResponse,
  PlacesLibraryLinkRequest,
  PlacesLibraryMergeResponse,
  PlacesLibraryUse,
  SuccessResponse,
} from '@trek/shared';
import apiClient from './client';

const base = '/addons/collections/library';

/** D5/PLC-13: the user's own places in "All places", the duplicate suggestions and merges. */
export const placeIdentitiesApi = {
  link: (body: PlacesLibraryLinkRequest): Promise<PlacesLibraryEntryResponse> =>
    apiClient.post(`${base}/places/link`, body).then((r) => r.data),
  unlink: (use: PlacesLibraryUse): Promise<PlacesLibraryEntryResponse> =>
    apiClient.post(`${base}/places/unlink`, use).then((r) => r.data),
  duplicates: (
    query: PlacesLibraryDuplicatesQueryInput = {},
    signal?: AbortSignal
  ): Promise<PlacesLibraryDuplicatesResponse> =>
    apiClient.get(`${base}/duplicates`, { params: query, signal }).then((r) => r.data),
  dismiss: (a: string, b: string): Promise<SuccessResponse> =>
    apiClient.post(`${base}/duplicates/dismiss`, { a, b }).then((r) => r.data),
  merge: (leading: string, other: string): Promise<PlacesLibraryMergeResponse> =>
    apiClient.post(`${base}/merges`, { leading, other }).then((r) => r.data),
  undoMerge: (mergeId: number): Promise<SuccessResponse> =>
    apiClient.post(`${base}/merges/${mergeId}/undo`).then((r) => r.data),
};
