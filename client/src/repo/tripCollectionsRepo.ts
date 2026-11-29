import type { TripCollectionLayerResponse, TripCollectionLinksResponse } from '@trek/shared';

import { tripCollectionsApi } from '../api/tripCollections';
import { requireOnline } from './onlineOnly';

/**
 * The lists a trip draws on (PLC-15/PLC-16). Online only on purpose: who sees
 * which linked list is the server's answer for each member, and the lists
 * themselves are online only.
 */
export const tripCollectionsRepo = {
  async list(tripId: number, signal?: AbortSignal): Promise<TripCollectionLinksResponse> {
    requireOnline();
    return await tripCollectionsApi.list(tripId, signal);
  },

  async layer(tripId: number, signal?: AbortSignal): Promise<TripCollectionLayerResponse> {
    requireOnline();
    return await tripCollectionsApi.layer(tripId, signal);
  },

  async link(tripId: number, collectionId: number): Promise<TripCollectionLinksResponse> {
    requireOnline();
    return await tripCollectionsApi.link(tripId, collectionId);
  },

  async unlink(tripId: number, collectionId: number): Promise<TripCollectionLinksResponse> {
    requireOnline();
    return await tripCollectionsApi.unlink(tripId, collectionId);
  },
};
