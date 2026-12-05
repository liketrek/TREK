import type {
  PlaceActivitiesResponse,
  PlaceActivity,
  PlaceActivityCandidatesResponse,
  PlaceLibraryActivitiesResponse,
  PlacesLibraryKind,
  TripPlaceActivityLinkRequest,
} from '@trek/shared';

import { placeActivitiesApi } from '../api/placeActivities';
import { requireOnline } from './onlineOnly';

/**
 * The bookings and tours a place is about (PLC-18). Online only on purpose:
 * what each person sees is the server's answer for their rights (Tours on
 * for the trip, their role on the list), and All places is online only.
 */
export const placeActivitiesRepo = {
  async tripPlace(tripId: number, placeId: number, signal?: AbortSignal): Promise<PlaceActivitiesResponse> {
    requireOnline();
    return await placeActivitiesApi.tripPlace(tripId, placeId, signal);
  },

  async tripCandidates(
    tripId: number,
    placeId: number,
    signal?: AbortSignal
  ): Promise<PlaceActivityCandidatesResponse> {
    requireOnline();
    return await placeActivitiesApi.tripCandidates(tripId, placeId, signal);
  },

  async linkTrip(
    tripId: number,
    placeId: number,
    body: TripPlaceActivityLinkRequest
  ): Promise<PlaceActivitiesResponse> {
    requireOnline();
    return await placeActivitiesApi.linkTrip(tripId, placeId, body);
  },

  async savedPlace(collectionPlaceId: number, signal?: AbortSignal): Promise<PlaceActivitiesResponse> {
    requireOnline();
    return await placeActivitiesApi.savedPlace(collectionPlaceId, signal);
  },

  async savedCandidates(collectionPlaceId: number, signal?: AbortSignal): Promise<PlaceActivityCandidatesResponse> {
    requireOnline();
    return await placeActivitiesApi.savedCandidates(collectionPlaceId, signal);
  },

  async linkSaved(collectionPlaceId: number, collectionTourId: number): Promise<PlaceActivitiesResponse> {
    requireOnline();
    return await placeActivitiesApi.linkSaved(collectionPlaceId, collectionTourId);
  },

  /**
   * Takes the link of an activity off its place, through the route its
   * source and target name: a trip place's booking or tour, a saved place's
   * kept tour. Something that belongs to the place by itself has no link to take.
   */
  async unlink(activity: Pick<PlaceActivity, 'source' | 'target'>): Promise<PlaceActivitiesResponse> {
    requireOnline();
    const { source, target } = activity;
    if (source.kind === 'list') {
      if (target.kind !== 'collection_tour') throw new Error('A saved place only links kept tours');
      return await placeActivitiesApi.unlinkSaved(source.collection_place_id, target.collection_tour_id);
    }
    if (target.kind === 'reservation') {
      return await placeActivitiesApi.unlinkTripBooking(source.trip_id, source.place_id, target.reservation_id);
    }
    if (target.kind === 'tour') {
      return await placeActivitiesApi.unlinkTripTour(source.trip_id, source.place_id, target.tour_id);
    }
    throw new Error('A trip place only links bookings and tours of its trip');
  },

  async libraryEntry(
    kind: PlacesLibraryKind,
    id: number,
    signal?: AbortSignal
  ): Promise<PlaceLibraryActivitiesResponse> {
    requireOnline();
    return await placeActivitiesApi.libraryEntry(kind, id, signal);
  },
};
