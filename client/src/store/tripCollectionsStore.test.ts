// FE-STORE-TRIPCOLLECTIONS-001 to FE-STORE-TRIPCOLLECTIONS-004: the lists a trip draws on,
// read per account, linked and unlinked, and read again on a push.
import { waitFor } from '@testing-library/react';
import type { TripCollectionLayerPlace, TripCollectionLink } from '@trek/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildUser } from '../../tests/helpers/factories';
import { resetAllStores, seedStore } from '../../tests/helpers/store';
import { addListener } from '../api/websocket';
import { tripCollectionsRepo } from '../repo/tripCollectionsRepo';
import { useAuthStore } from './authStore';
import { tripCollectionsEntry, useTripCollectionsStore, watchTripCollections } from './tripCollectionsStore';

const link: TripCollectionLink = {
  collection_id: 9,
  name: 'Food',
  color: null,
  role: 'owner',
  place_count: 2,
  linked_by: 1,
  created_at: null,
};
const place: TripCollectionLayerPlace = {
  id: 3,
  collection_id: 9,
  name: 'Café',
  lat: 1,
  lng: 2,
  category: null,
  status: 'want',
  in_trip: false,
  trip_place_id: null,
};
const entry = (tripId: number) => tripCollectionsEntry(useTripCollectionsStore.getState(), tripId);

beforeEach(() => {
  resetAllStores();
  vi.restoreAllMocks();
  vi.mocked(addListener).mockClear();
  useTripCollectionsStore.setState({ trips: {} });
  seedStore(useAuthStore, { user: buildUser({ id: 1 }), isAuthenticated: true });
});

describe('tripCollectionsStore', () => {
  it('FE-STORE-TRIPCOLLECTIONS-001: reads the links and the layer for the signed-in account', async () => {
    vi.spyOn(tripCollectionsRepo, 'list').mockResolvedValue({ links: [link], can_link: true });
    vi.spyOn(tripCollectionsRepo, 'layer').mockResolvedValue({ places: [place] });
    await useTripCollectionsStore.getState().load(4);
    expect(entry(4)).toEqual({ links: [link], canLink: true, layer: null });
    expect(await useTripCollectionsStore.getState().loadLayer(4)).toEqual([place]);
    expect(entry(4)?.layer).toEqual([place]);
    seedStore(useAuthStore, { user: buildUser({ id: 2 }) });
    expect(entry(4)).toBeUndefined();
    expect(tripCollectionsEntry(useTripCollectionsStore.getState(), null)).toBeUndefined();
  });

  it('FE-STORE-TRIPCOLLECTIONS-002: links and unlinks, reading the map layer again once it was asked for', async () => {
    vi.spyOn(tripCollectionsRepo, 'link').mockResolvedValue({ links: [link], can_link: true });
    vi.spyOn(tripCollectionsRepo, 'unlink').mockResolvedValue({ links: [], can_link: true });
    const layer = vi.spyOn(tripCollectionsRepo, 'layer').mockResolvedValue({ places: [place] });
    await useTripCollectionsStore.getState().link(4, 9);
    expect(entry(4)?.links).toEqual([link]);
    expect(layer).not.toHaveBeenCalled();
    await useTripCollectionsStore.getState().loadLayer(4);
    layer.mockResolvedValue({ places: [] });
    await useTripCollectionsStore.getState().unlink(4, 9);
    expect(entry(4)).toEqual({ links: [], canLink: true, layer: [] });
  });

  it('FE-STORE-TRIPCOLLECTIONS-003: a push reads a held trip again and leaves others alone', async () => {
    const list = vi.spyOn(tripCollectionsRepo, 'list').mockResolvedValue({ links: [], can_link: false });
    vi.spyOn(tripCollectionsRepo, 'layer').mockResolvedValue({ places: [place] });
    useTripCollectionsStore.setState({ trips: { '1:4': { links: [link], canLink: true, layer: [] } } });
    const stop = watchTripCollections();
    const listener = vi.mocked(addListener).mock.calls[0][0] as (event: Record<string, unknown>) => void;
    listener({ type: 'tripCollections:changed', tripId: 5 });
    listener({ type: 'tripCollections:changed', tripId: 'x' });
    listener({ type: 'tripAddons:changed', tripId: 4 });
    expect(list).not.toHaveBeenCalled();
    listener({ type: 'tripCollections:changed', tripId: 4 });
    await waitFor(() => expect(entry(4)).toEqual({ links: [], canLink: false, layer: [place] }));
    expect(list).toHaveBeenCalledWith(4);
    stop();
  });

  it('FE-STORE-TRIPCOLLECTIONS-004: a change to a linked list reads the map layer of the trips it is linked to', async () => {
    const layer = vi.spyOn(tripCollectionsRepo, 'layer').mockResolvedValue({ places: [place] });
    useTripCollectionsStore.setState({
      trips: {
        '1:4': { links: [link], canLink: true, layer: [] },
        '1:5': { links: [link], canLink: true, layer: null },
        '1:6': { links: [], canLink: true, layer: [] },
        '2:7': { links: [link], canLink: true, layer: [] },
      },
    });
    const stop = watchTripCollections();
    const listener = vi.mocked(addListener).mock.calls[0][0] as (event: Record<string, unknown>) => void;
    listener({ type: 'collections:updated', collectionId: 'x' });
    listener({ type: 'collections:updated', collectionId: 8 });
    expect(layer).not.toHaveBeenCalled();
    listener({ type: 'collections:updated', collectionId: link.collection_id });
    await waitFor(() => expect(entry(4)?.layer).toEqual([place]));
    expect(layer).toHaveBeenCalledTimes(1);
    expect(layer).toHaveBeenCalledWith(4);
    stop();
  });
});
