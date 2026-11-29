import type { TripCollectionLayerPlace, TripCollectionLink } from '@trek/shared';
import { create } from 'zustand';

import { addListener, removeListener } from '../api/websocket';
import { tripCollectionsRepo } from '../repo/tripCollectionsRepo';
import { useAuthStore } from './authStore';

/**
 * The lists each trip draws on (PLC-15) and their saved places for the trip
 * map (PLC-16), as the server answered for the signed-in account. Keyed by
 * account and trip, because who sees which linked list is per person. A
 * `tripCollections:changed` push reads again whatever the store holds for that
 * trip, so a list linked or unlinked by another member shows up or goes away.
 */

interface TripCollectionsEntry {
  links: TripCollectionLink[];
  canLink: boolean;
  /** The saved places of the linked lists for the map, or null while the map layer was never asked for. */
  layer: TripCollectionLayerPlace[] | null;
}

interface TripCollectionsState {
  trips: Record<string, TripCollectionsEntry>;
  /** Reads the trip's linked lists. Online only; throws when the server refuses or there is no connection. */
  load: (tripId: number) => Promise<TripCollectionsEntry>;
  /** Reads the saved places of the linked lists for the map. Online only. */
  loadLayer: (tripId: number) => Promise<TripCollectionLayerPlace[]>;
  link: (tripId: number, collectionId: number) => Promise<void>;
  unlink: (tripId: number, collectionId: number) => Promise<void>;
}

function keyOf(tripId: number): string {
  return `${useAuthStore.getState().user?.id ?? 'anon'}:${tripId}`;
}

const EMPTY: TripCollectionsEntry = { links: [], canLink: false, layer: null };

export const useTripCollectionsStore = create<TripCollectionsState>((set, get) => {
  const put = (tripId: number, change: Partial<TripCollectionsEntry>): TripCollectionsEntry => {
    const key = keyOf(tripId);
    const entry = { ...(get().trips[key] ?? EMPTY), ...change };
    set((state) => ({ trips: { ...state.trips, [key]: entry } }));
    return entry;
  };
  /** After a link or unlink the map layer is read again, if the map asked for it. */
  const refreshLayer = async (tripId: number) => {
    if (get().trips[keyOf(tripId)]?.layer) await get().loadLayer(tripId);
  };

  return {
    trips: {},

    load: async (tripId) => {
      const { links, can_link } = await tripCollectionsRepo.list(tripId);
      return put(tripId, { links, canLink: can_link });
    },

    loadLayer: async (tripId) => {
      const { places } = await tripCollectionsRepo.layer(tripId);
      put(tripId, { layer: places });
      return places;
    },

    link: async (tripId, collectionId) => {
      const { links, can_link } = await tripCollectionsRepo.link(tripId, collectionId);
      put(tripId, { links, canLink: can_link });
      await refreshLayer(tripId);
    },

    unlink: async (tripId, collectionId) => {
      const { links, can_link } = await tripCollectionsRepo.unlink(tripId, collectionId);
      put(tripId, { links, canLink: can_link });
      await refreshLayer(tripId);
    },
  };
});

/** The trip's entry for the signed-in account, if the store holds one. */
export function tripCollectionsEntry(
  state: TripCollectionsState,
  tripId: number | null | undefined
): TripCollectionsEntry | undefined {
  return tripId == null ? undefined : state.trips[keyOf(tripId)];
}

/**
 * Applies `tripCollections:changed`: reads again the links (and the map layer,
 * when it was read) of a trip the store holds. The push carries nothing, since
 * the answer differs per member. Returns the function that stops listening.
 */
export function watchTripCollections(): () => void {
  const onEvent = (event: Record<string, unknown>) => {
    if (event?.type !== 'tripCollections:changed') return;
    const tripId = Number(event.tripId);
    if (!Number.isSafeInteger(tripId) || tripId < 1) return;
    const entry = tripCollectionsEntry(useTripCollectionsStore.getState(), tripId);
    if (!entry) return;
    const store = useTripCollectionsStore.getState();
    void store
      .load(tripId)
      .then(() => (entry.layer ? store.loadLayer(tripId) : undefined))
      .catch(() => {
        // Offline or refused: the store keeps the last answer until the next read.
        return undefined;
      });
  };
  addListener(onEvent);
  return () => removeListener(onEvent);
}
