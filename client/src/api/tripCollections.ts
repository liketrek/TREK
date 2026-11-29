import type { TripCollectionLayerResponse, TripCollectionLinksResponse } from '@trek/shared';
import apiClient from './client';

/** PLC-15/PLC-16: the lists a trip draws on, and their saved places for the trip map. */
export const tripCollectionsApi = {
  list: (tripId: number, signal?: AbortSignal): Promise<TripCollectionLinksResponse> =>
    apiClient.get(`/trips/${tripId}/collections`, { signal }).then((r) => r.data),
  layer: (tripId: number, signal?: AbortSignal): Promise<TripCollectionLayerResponse> =>
    apiClient.get(`/trips/${tripId}/collections/places`, { signal }).then((r) => r.data),
  link: (tripId: number, collectionId: number): Promise<TripCollectionLinksResponse> =>
    apiClient.post(`/trips/${tripId}/collections`, { collection_id: collectionId }).then((r) => r.data),
  unlink: (tripId: number, collectionId: number): Promise<TripCollectionLinksResponse> =>
    apiClient.delete(`/trips/${tripId}/collections/${collectionId}`).then((r) => r.data),
};
