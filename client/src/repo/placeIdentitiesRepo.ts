import type {
  PlacesLibraryDuplicatesQueryInput,
  PlacesLibraryDuplicatesResponse,
  PlacesLibraryEntryResponse,
  PlacesLibraryLinkRequest,
  PlacesLibraryMergeResponse,
  PlacesLibraryUse,
} from '@trek/shared';

import { placeIdentitiesApi } from '../api/placeIdentities';
import { requireOnline } from './onlineOnly';

/**
 * The user's own places in "All places" (D5/PLC-13). Online only, like the
 * library itself: they group trips and lists the server checks on every call,
 * and nothing of them is kept on the device.
 */
export const placeIdentitiesRepo = {
  async link(body: PlacesLibraryLinkRequest): Promise<PlacesLibraryEntryResponse> {
    requireOnline();
    return await placeIdentitiesApi.link(body);
  },

  async unlink(use: PlacesLibraryUse): Promise<PlacesLibraryEntryResponse> {
    requireOnline();
    return await placeIdentitiesApi.unlink(use);
  },

  async duplicates(
    query: PlacesLibraryDuplicatesQueryInput = {},
    signal?: AbortSignal
  ): Promise<PlacesLibraryDuplicatesResponse> {
    requireOnline();
    return await placeIdentitiesApi.duplicates(query, signal);
  },

  async dismiss(a: string, b: string): Promise<void> {
    requireOnline();
    await placeIdentitiesApi.dismiss(a, b);
  },

  async merge(leading: string, other: string): Promise<PlacesLibraryMergeResponse> {
    requireOnline();
    return await placeIdentitiesApi.merge(leading, other);
  },

  async undoMerge(mergeId: number): Promise<void> {
    requireOnline();
    await placeIdentitiesApi.undoMerge(mergeId);
  },
};
