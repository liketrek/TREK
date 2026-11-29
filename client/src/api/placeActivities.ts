import type {
  PlaceActivitiesResponse,
  PlaceActivityCandidatesResponse,
  PlaceLibraryActivitiesResponse,
  PlacesLibraryKind,
  TripPlaceActivityLinkRequest,
} from '@trek/shared';
import apiClient from './client';

const tripBase = (tripId: number, placeId: number) => `/trips/${tripId}/places/${placeId}/activities`;
const savedBase = (collectionPlaceId: number) => `/addons/collections/places/${collectionPlaceId}/activities`;

/**
 * PLC-18: the bookings and tours a place is about. A trip place links bookings
 * and tours of its trip, a saved place tours kept in its list; an entry of All
 * places reads them over every origin it has. Unlinking takes only the link off.
 */
export const placeActivitiesApi = {
  tripPlace: (tripId: number, placeId: number, signal?: AbortSignal): Promise<PlaceActivitiesResponse> =>
    apiClient.get(tripBase(tripId, placeId), { signal }).then((r) => r.data),
  tripCandidates: (tripId: number, placeId: number, signal?: AbortSignal): Promise<PlaceActivityCandidatesResponse> =>
    apiClient.get(`${tripBase(tripId, placeId)}/candidates`, { signal }).then((r) => r.data),
  linkTrip: (tripId: number, placeId: number, body: TripPlaceActivityLinkRequest): Promise<PlaceActivitiesResponse> =>
    apiClient.post(tripBase(tripId, placeId), body).then((r) => r.data),
  unlinkTripBooking: (tripId: number, placeId: number, reservationId: number): Promise<PlaceActivitiesResponse> =>
    apiClient.delete(`${tripBase(tripId, placeId)}/reservations/${reservationId}`).then((r) => r.data),
  unlinkTripTour: (tripId: number, placeId: number, tourId: number): Promise<PlaceActivitiesResponse> =>
    apiClient.delete(`${tripBase(tripId, placeId)}/tours/${tourId}`).then((r) => r.data),

  savedPlace: (collectionPlaceId: number, signal?: AbortSignal): Promise<PlaceActivitiesResponse> =>
    apiClient.get(savedBase(collectionPlaceId), { signal }).then((r) => r.data),
  savedCandidates: (collectionPlaceId: number, signal?: AbortSignal): Promise<PlaceActivityCandidatesResponse> =>
    apiClient.get(`${savedBase(collectionPlaceId)}/candidates`, { signal }).then((r) => r.data),
  linkSaved: (collectionPlaceId: number, collectionTourId: number): Promise<PlaceActivitiesResponse> =>
    apiClient.post(savedBase(collectionPlaceId), { collection_tour_id: collectionTourId }).then((r) => r.data),
  unlinkSaved: (collectionPlaceId: number, collectionTourId: number): Promise<PlaceActivitiesResponse> =>
    apiClient.delete(`${savedBase(collectionPlaceId)}/tours/${collectionTourId}`).then((r) => r.data),

  libraryEntry: (kind: PlacesLibraryKind, id: number, signal?: AbortSignal): Promise<PlaceLibraryActivitiesResponse> =>
    apiClient.get(`/addons/collections/library/places/${kind}/${id}/activities`, { signal }).then((r) => r.data),
};
