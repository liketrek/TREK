import type {
  PlaceMediaResponse,
  PlacesLibraryKind,
  PlaceVisitsForPlaceResponse,
  PlaceVisitsListQuery,
  PlaceVisitsListResponse,
  PlaceVisitTripVisitedResponse,
} from '@trek/shared';
import apiClient from './client';

/**
 * D7/PLC-10, PLC-19, PLC-20, PLC-23: the visits the server reads from the
 * trips (nothing to write: a visit comes from the trip's plan), the trip
 * places visited, and the photos and files of an entry of All places.
 */
export const placeVisitsApi = {
  list: (query: PlaceVisitsListQuery = {}, signal?: AbortSignal): Promise<PlaceVisitsListResponse> =>
    apiClient.get('/place-visits', { params: query, signal }).then((r) => r.data),
  forPlace: (kind: PlacesLibraryKind, id: number, signal?: AbortSignal): Promise<PlaceVisitsForPlaceResponse> =>
    apiClient.get('/place-visits/place', { params: { kind, id }, signal }).then((r) => r.data),
  tripVisited: (tripId: number, signal?: AbortSignal): Promise<PlaceVisitTripVisitedResponse> =>
    apiClient.get(`/trips/${tripId}/place-visits/mine`, { signal }).then((r) => r.data),
  media: (kind: PlacesLibraryKind, id: number, signal?: AbortSignal): Promise<PlaceMediaResponse> =>
    apiClient.get(`/addons/collections/library/places/${kind}/${id}/media`, { signal }).then((r) => r.data),
};
