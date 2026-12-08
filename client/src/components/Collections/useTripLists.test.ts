// FE-COMP-TRIPLISTS-001 to FE-COMP-TRIPLISTS-016: the lists a trip draws on (PLC-15) and
// their saved places as pins on the trip map (PLC-16), behind the desktop stage and the phone map.
import { act, renderHook, waitFor } from '@testing-library/react';
import type { Collection, TripCollectionLayerPlace, TripCollectionLink } from '@trek/shared';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { resetAllStores } from '../../../tests/helpers/store';
import { addListener, removeListener } from '../../api/websocket';
import { OnlineOnlyError } from '../../repo/onlineOnly';
import { useCollectionStore } from '../../store/collectionStore';
import { useTripCollectionsStore } from '../../store/tripCollectionsStore';
import { useTripStore } from '../../store/tripStore';
import { SAVED_PLACE_POI_CATEGORY, type Poi } from '../Map/poiCategories';
import { savedPlaceIdOf, savedPlacePoi, useTripLists } from './useTripLists';

const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock('../shared/Toast', () => ({ useToast: () => toast }));

const t = (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k);

const TRIP = 4;
const KEY = `anon:${TRIP}`;

function link(collectionId: number, over: Partial<TripCollectionLink> = {}): TripCollectionLink {
  return {
    collection_id: collectionId,
    name: `List ${collectionId}`,
    color: null,
    role: 'owner',
    place_count: 2,
    linked_by: 1,
    created_at: null,
    ...over,
  };
}

function layerPlace(id: number, collectionId: number, over: Partial<TripCollectionLayerPlace> = {}) {
  return {
    id,
    collection_id: collectionId,
    name: `Place ${id}`,
    lat: 1,
    lng: 2,
    category: null,
    status: 'want',
    in_trip: false,
    trip_place_id: null,
    ...over,
  } satisfies TripCollectionLayerPlace;
}

function list(id: number, over: Partial<Collection> = {}): Collection {
  return { id, name: `List ${id}`, color: null, icon: null, ...over } as Collection;
}

let load: Mock;
let loadLayer: Mock;
let linkFn: Mock;
let unlinkFn: Mock;
let loadAll: Mock;
let copyToTrip: Mock;
let refreshPlaces: Mock;

function seedEntry(entry: {
  links: TripCollectionLink[];
  canLink?: boolean;
  layer?: TripCollectionLayerPlace[] | null;
}) {
  useTripCollectionsStore.setState({
    trips: { [KEY]: { links: entry.links, canLink: entry.canLink ?? true, layer: entry.layer ?? null } },
  });
}

function setup(canEdit = true) {
  return renderHook(({ edit }: { edit: boolean }) => useTripLists({ tripId: TRIP, canEdit: edit, t }), {
    initialProps: { edit: canEdit },
  });
}

beforeEach(() => {
  resetAllStores();
  for (const fn of Object.values(toast)) fn.mockReset();
  load = vi.fn().mockResolvedValue(undefined);
  loadLayer = vi.fn().mockResolvedValue([]);
  linkFn = vi.fn().mockResolvedValue(undefined);
  unlinkFn = vi.fn().mockResolvedValue(undefined);
  loadAll = vi.fn().mockResolvedValue(undefined);
  copyToTrip = vi.fn().mockResolvedValue({ copied: 1, skipped: [] });
  refreshPlaces = vi.fn().mockResolvedValue(undefined);
  useTripCollectionsStore.setState({ trips: {}, load, loadLayer, link: linkFn, unlink: unlinkFn });
  useCollectionStore.setState({ collections: [], loadAll, copyToTrip } as never);
  useTripStore.setState({ refreshPlaces } as never);
});

describe('savedPlacePoi / savedPlaceIdOf', () => {
  it('FE-COMP-TRIPLISTS-001: a saved place becomes a saved-place pin in its list look, and maps back to its id', () => {
    const poi = savedPlacePoi(layerPlace(7, 9, { name: 'Café', lat: 3, lng: 4 }), { color: '#f00', icon: 'coffee' });
    expect(poi).toMatchObject({
      osm_id: 'saved:7',
      name: 'Café',
      lat: 3,
      lng: 4,
      category: SAVED_PLACE_POI_CATEGORY,
      poi_type: SAVED_PLACE_POI_CATEGORY,
      source: 'list',
      color: '#f00',
      icon: 'coffee',
    });
    expect(savedPlaceIdOf(poi)).toBe(7);
  });

  it('FE-COMP-TRIPLISTS-002: an empty look leaves colour and icon out; other or broken ids are not ours', () => {
    const poi = savedPlacePoi(layerPlace(7, 9), { color: null, icon: '' });
    expect(poi).not.toHaveProperty('color');
    expect(poi).not.toHaveProperty('icon');
    expect(savedPlaceIdOf({ osm_id: 'node/123' })).toBeNull();
    expect(savedPlaceIdOf({ osm_id: 'saved:abc' })).toBeNull();
    expect(savedPlaceIdOf({ osm_id: 'saved:0' })).toBeNull();
    expect(savedPlaceIdOf({ osm_id: 'saved:-3' })).toBeNull();
  });
});

describe('useTripLists', () => {
  it('FE-COMP-TRIPLISTS-003: reads the links on mount, listens for pushes and stops on unmount', async () => {
    const { result, unmount } = setup();
    await waitFor(() => expect(load).toHaveBeenCalledWith(TRIP));
    expect(addListener).toHaveBeenCalled();
    expect(result.current.links).toEqual([]);
    expect(result.current.canLink).toBe(false);
    expect(result.current.visible).toEqual([]);
    expect(result.current.pois).toEqual([]);
    unmount();
    expect(removeListener).toHaveBeenCalled();
  });

  it('FE-COMP-TRIPLISTS-004: a failed read of the links stays quiet', async () => {
    load.mockRejectedValue(new Error('offline'));
    setup();
    await waitFor(() => expect(load).toHaveBeenCalled());
    await Promise.resolve();
    for (const fn of Object.values(toast)) expect(fn).not.toHaveBeenCalled();
  });

  it('FE-COMP-TRIPLISTS-005: the layer starts off; showing a list reads it, remembers the choice and pins its places', async () => {
    seedEntry({ links: [link(9), link(10)] });
    useCollectionStore.setState({ collections: [list(9, { color: '#0a0', icon: 'star' })] });
    const { result } = setup();
    expect(loadLayer).not.toHaveBeenCalled();

    act(() => result.current.toggle(9));
    expect(result.current.visible).toEqual([9]);
    expect(JSON.parse(localStorage.getItem(`trek:tripListsShown:${TRIP}`) ?? 'null')).toEqual([9]);
    await waitFor(() => expect(loadLayer).toHaveBeenCalledWith(TRIP));

    act(() => {
      useTripCollectionsStore.setState({
        trips: {
          [KEY]: {
            links: [link(9), link(10, { color: '#00f' })],
            canLink: true,
            layer: [layerPlace(1, 9), layerPlace(2, 9, { in_trip: true }), layerPlace(3, 10)],
          },
        },
      });
    });
    // Only the shown list, and only what the trip does not have yet.
    expect(result.current.pois.map((p) => p.osm_id)).toEqual(['saved:1']);
    expect(result.current.pois[0]).toMatchObject({ color: '#0a0', icon: 'star' });

    act(() => result.current.toggle(10));
    // List 10 is not among the reader's lists, so its link's colour stands in.
    expect(result.current.pois.map((p) => p.osm_id)).toEqual(['saved:1', 'saved:3']);
    expect(result.current.pois[1]).toMatchObject({ color: '#00f' });
    expect(result.current.pois[1]).not.toHaveProperty('icon');

    act(() => result.current.toggle(9));
    expect(result.current.visible).toEqual([10]);
    expect(JSON.parse(localStorage.getItem(`trek:tripListsShown:${TRIP}`) ?? 'null')).toEqual([10]);
  });

  it('FE-COMP-TRIPLISTS-006: the remembered choice comes back, without what is no longer linked or not a number', async () => {
    localStorage.setItem(`trek:tripListsShown:${TRIP}`, JSON.stringify([9, 11, 'x', 1.5]));
    seedEntry({ links: [link(9)], layer: [layerPlace(1, 9)] });
    const { result } = setup();
    expect(result.current.visible).toEqual([9]);
    // The layer held from before shows at once and is read again behind it.
    expect(result.current.pois.map((p) => p.osm_id)).toEqual(['saved:1']);
    await waitFor(() => expect(loadLayer).toHaveBeenCalledTimes(1));
  });

  it('FE-COMP-TRIPLISTS-015: the layer is read again when a trip place comes, goes or moves', async () => {
    localStorage.setItem(`trek:tripListsShown:${TRIP}`, JSON.stringify([9]));
    seedEntry({ links: [link(9)], layer: [layerPlace(1, 9)] });
    const harbour = { id: 30, trip_id: TRIP, name: 'Harbour', lat: 1, lng: 2 };
    useTripStore.setState({ places: [harbour] } as never);
    setup();
    await waitFor(() => expect(loadLayer).toHaveBeenCalledTimes(1));

    act(() => useTripStore.setState({ places: [harbour, { ...harbour, id: 31, name: 'Place 1' }] } as never));
    await waitFor(() => expect(loadLayer).toHaveBeenCalledTimes(2));
    act(() => useTripStore.setState({ places: [{ ...harbour, lat: 3 }] } as never));
    await waitFor(() => expect(loadLayer).toHaveBeenCalledTimes(3));
    // Anything the match does not read leaves the layer alone.
    act(() => useTripStore.setState({ places: [{ ...harbour, lat: 3, notes: 'Bring cash' }] } as never));
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(loadLayer).toHaveBeenCalledTimes(3);
  });

  it('FE-COMP-TRIPLISTS-007: broken or non-list storage shows nothing', () => {
    seedEntry({ links: [link(9)] });
    localStorage.setItem(`trek:tripListsShown:${TRIP}`, '{not json');
    expect(setup().result.current.visible).toEqual([]);
    localStorage.setItem(`trek:tripListsShown:${TRIP}`, JSON.stringify({ 9: true }));
    expect(setup().result.current.visible).toEqual([]);
  });

  it('FE-COMP-TRIPLISTS-008: a failed layer read toasts the error', async () => {
    loadLayer.mockRejectedValue({ response: { data: { error: 'No layer' } } });
    localStorage.setItem(`trek:tripListsShown:${TRIP}`, JSON.stringify([9]));
    seedEntry({ links: [link(9)] });
    setup();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('No layer'));
  });

  it('FE-COMP-TRIPLISTS-016: a failed read again keeps the held layer quietly, offline or refused', async () => {
    loadLayer.mockRejectedValue(new OnlineOnlyError());
    localStorage.setItem(`trek:tripListsShown:${TRIP}`, JSON.stringify([9]));
    seedEntry({ links: [link(9)], layer: [layerPlace(1, 9)] });
    const { result } = setup();
    await waitFor(() => expect(loadLayer).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(toast.error).not.toHaveBeenCalled();
    expect(result.current.pois.map((p) => p.osm_id)).toEqual(['saved:1']);
  });

  it('FE-COMP-TRIPLISTS-009: a tap on a saved pin asks to add it when the reader may edit; other pins pass on', () => {
    const { result, rerender } = setup(true);
    const saved = { osm_id: 'saved:5', name: 'Bakery' } as Poi;
    let claimed = false;
    act(() => {
      claimed = result.current.claim(saved);
    });
    expect(claimed).toBe(true);
    expect(result.current.pending).toEqual({ id: 5, name: 'Bakery' });
    act(() => result.current.cancelPending());
    expect(result.current.pending).toBeNull();

    expect(result.current.claim({ osm_id: 'node/1', name: 'Café' } as Poi)).toBe(false);

    rerender({ edit: false });
    act(() => {
      claimed = result.current.claim(saved);
    });
    // Still ours, so the map does nothing else with it, but a reader cannot add it.
    expect(claimed).toBe(true);
    expect(result.current.pending).toBeNull();
  });

  it('FE-COMP-TRIPLISTS-010: adding the pending place copies it, toasts, and reads the trip and layer again', async () => {
    const { result } = setup();
    act(() => {
      result.current.claim({ osm_id: 'saved:5', name: 'Bakery' } as Poi);
    });
    await act(async () => {
      await result.current.addPending();
    });
    expect(copyToTrip).toHaveBeenCalledWith(TRIP, [5]);
    expect(toast.success).toHaveBeenCalledWith('tripLists.added:{"name":"Bakery"}');
    expect(refreshPlaces).toHaveBeenCalledWith(TRIP);
    expect(loadLayer).toHaveBeenCalledWith(TRIP);
    expect(result.current.pending).toBeNull();
    expect(result.current.busy).toBe(false);
  });

  it('FE-COMP-TRIPLISTS-011: a place the trip has already gets an info note; a failed copy toasts and keeps it pending', async () => {
    copyToTrip.mockResolvedValueOnce({ copied: 0, skipped: [{ id: 5, name: 'Bakery' }] });
    const { result } = setup();
    act(() => {
      result.current.claim({ osm_id: 'saved:5', name: 'Bakery' } as Poi);
    });
    await act(async () => {
      await result.current.addPending();
    });
    expect(toast.info).toHaveBeenCalledWith('tripLists.alreadyInTrip:{"name":"Bakery"}');

    copyToTrip.mockRejectedValueOnce({ response: { data: { error: 'Nope' } } });
    act(() => {
      result.current.claim({ osm_id: 'saved:6', name: 'Bar' } as Poi);
    });
    await act(async () => {
      await result.current.addPending();
    });
    expect(toast.error).toHaveBeenLastCalledWith('Nope');
    expect(result.current.pending).toEqual({ id: 6, name: 'Bar' });
    expect(result.current.busy).toBe(false);
  });

  it('FE-COMP-TRIPLISTS-012: adding with nothing pending copies nothing', async () => {
    const { result } = setup();
    await act(async () => {
      await result.current.addPending();
    });
    expect(copyToTrip).not.toHaveBeenCalled();
  });

  it('FE-COMP-TRIPLISTS-013: linking shows the new list on the map; unlinking goes through the store; failures toast', async () => {
    seedEntry({ links: [link(9)] });
    useCollectionStore.setState({ collections: [list(9), list(12)] });
    const { result } = setup();
    expect(result.current.linkable.map((c) => c.id)).toEqual([12]);

    linkFn.mockImplementation(async () => {
      seedEntry({ links: [link(9), link(12)] });
    });
    await act(async () => {
      await result.current.link(12);
    });
    expect(linkFn).toHaveBeenCalledWith(TRIP, 12);
    expect(result.current.visible).toEqual([12]);
    expect(JSON.parse(localStorage.getItem(`trek:tripListsShown:${TRIP}`) ?? 'null')).toEqual([12]);
    expect(result.current.linkable).toEqual([]);

    await act(async () => {
      await result.current.unlink(9);
    });
    expect(unlinkFn).toHaveBeenCalledWith(TRIP, 9);

    unlinkFn.mockRejectedValueOnce(new Error('boom'));
    await act(async () => {
      await result.current.unlink(12);
    });
    // No server message, so the generic one.
    expect(toast.error).toHaveBeenLastCalledWith('common.error');
  });

  it('FE-COMP-TRIPLISTS-014: the reader lists are read once for the picker, a failure toasts', async () => {
    const { result } = setup();
    act(() => result.current.loadLinkable());
    expect(loadAll).toHaveBeenCalledTimes(1);

    loadAll.mockRejectedValueOnce({ response: { data: { error: 'Down' } } });
    act(() => result.current.loadLinkable());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Down'));

    act(() => useCollectionStore.setState({ collections: [list(9)] }));
    act(() => result.current.loadLinkable());
    expect(loadAll).toHaveBeenCalledTimes(2);
  });
});
