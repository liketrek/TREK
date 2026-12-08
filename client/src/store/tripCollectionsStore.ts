import type { TripCollectionLayerPlace, TripCollectionLink } from '@trek/shared';
import { create } from 'zustand';

import { addListener, removeListener } from '../api/websocket';
import { tripCollectionsRepo } from '../repo/tripCollectionsRepo';
import { onSessionAccountChange, trackAccountRequest } from '../sync/authGate';
import { useAuthStore } from './authStore';

/**
 * The lists each trip draws on (PLC-15) and their saved places for the trip
 * map (PLC-16), as the server answered for the signed-in account. Keyed by
 * account and trip, because who sees which linked list is per person. A
 * `tripCollections:changed` push reads again whatever the store holds for that
 * trip, so a list linked or unlinked by another member shows up or goes away.
 * A `collections:updated` push for a linked list reads the map layer of every
 * held trip it is linked to again, so its places move on the trip map too.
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

function accountPrefix(): string {
  return `${useAuthStore.getState().user?.id ?? 'anon'}:`;
}

function keyOf(tripId: number): string {
  return `${accountPrefix()}${tripId}`;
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
  const changeLink = async (
    tripId: number,
    collectionId: number,
    change: typeof tripCollectionsRepo.link
  ): Promise<void> => {
    const isCurrent = trackAccountRequest();
    const { links, can_link } = await change(tripId, collectionId);
    if (!isCurrent()) return;
    put(tripId, { links, canLink: can_link });
    await refreshLayer(tripId);
  };

  return {
    trips: {},

    load: async (tripId) => {
      const isCurrent = trackAccountRequest();
      const { links, can_link } = await tripCollectionsRepo.list(tripId);
      return isCurrent() ? put(tripId, { links, canLink: can_link }) : EMPTY;
    },

    loadLayer: async (tripId) => {
      const isCurrent = trackAccountRequest();
      const { places } = await tripCollectionsRepo.layer(tripId);
      if (!isCurrent()) return [];
      put(tripId, { layer: places });
      return places;
    },

    link: (tripId, collectionId) => changeLink(tripId, collectionId, tripCollectionsRepo.link),
    unlink: (tripId, collectionId) => changeLink(tripId, collectionId, tripCollectionsRepo.unlink),
  };
});

onSessionAccountChange(() => useTripCollectionsStore.setState({ trips: {} }));

/** The trip's entry for the signed-in account, if the store holds one. */
export function tripCollectionsEntry(
  state: TripCollectionsState,
  tripId: number | null | undefined
): TripCollectionsEntry | undefined {
  return tripId == null ? undefined : state.trips[keyOf(tripId)];
}

/** A linked list's places changed: the map layer of every held trip it is linked to is read again. */
function readLayersOfList(collectionId: number): void {
  if (!Number.isSafeInteger(collectionId) || collectionId < 1) return;
  const prefix = accountPrefix();
  const store = useTripCollectionsStore.getState();
  for (const [key, entry] of Object.entries(store.trips)) {
    if (!key.startsWith(prefix) || !entry.layer) continue;
    if (!entry.links.some((l) => l.collection_id === collectionId)) continue;
    store.loadLayer(Number(key.slice(prefix.length))).catch(() => {
      // Offline or refused: the store keeps the last answer until the next read.
      return undefined;
    });
  }
}

/**
 * Applies `tripCollections:changed`: reads again the links (and the map layer,
 * when it was read) of a trip the store holds. The push carries nothing, since
 * the answer differs per member. `collections:updated` reads the layer of the
 * held trips the list is linked to again. Returns the function that stops listening.
 */
export function watchTripCollections(): () => void {
  const onEvent = (event: Record<string, unknown>) => {
    if (event?.type === 'collections:updated') {
      readLayersOfList(Number(event.collectionId));
      return;
    }
    if (event?.type !== 'tripCollections:changed') return;
    const tripId = Number(event.tripId);
    if (!Number.isSafeInteger(tripId) || tripId < 1) return;
    const entry = tripCollectionsEntry(useTripCollectionsStore.getState(), tripId);
    if (!entry) return;
    const store = useTripCollectionsStore.getState();
    const isCurrent = trackAccountRequest();
    void store
      .load(tripId)
      .then(() => (isCurrent() && entry.layer ? store.loadLayer(tripId) : undefined))
      .catch(() => {
        // Offline or refused: the store keeps the last answer until the next read.
        return undefined;
      });
  };
  addListener(onEvent);
  return () => removeListener(onEvent);
}
