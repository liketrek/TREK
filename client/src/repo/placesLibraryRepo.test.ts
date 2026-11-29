import type { PlacesLibraryDetailResponse, PlacesLibraryPageResponse } from '@trek/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mapsApi, placesApi } from '../api/client';
import { collectionsApi } from '../api/collections';
import { placesLibraryApi } from '../api/placesLibrary';
import { OnlineOnlyError } from './onlineOnly';
import { placesLibraryRepo } from './placesLibraryRepo';
import { tripTagRepo } from './tripTagRepo';

// FE-REPO-PLACES-LIBRARY-001 to FE-REPO-PLACES-LIBRARY-011

const network = vi.hoisted(() => ({ offline: false }));
vi.mock('../sync/networkMode', () => ({ isEffectivelyOffline: () => network.offline }));

beforeEach(() => {
  network.offline = false;
  vi.restoreAllMocks();
});

describe('placesLibraryRepo', () => {
  it('FE-REPO-PLACES-LIBRARY-001: reads only online, never from a cache', async () => {
    network.offline = true;
    const list = vi.spyOn(placesLibraryApi, 'list');
    const detail = vi.spyOn(placesLibraryApi, 'detail');
    await expect(placesLibraryRepo.list()).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(placesLibraryRepo.detail('trip', 4)).rejects.toBeInstanceOf(OnlineOnlyError);
    expect(list).not.toHaveBeenCalled();
    expect(detail).not.toHaveBeenCalled();
  });

  it('FE-REPO-PLACES-LIBRARY-002: passes each call on with its signal and answers what the server said', async () => {
    const page: PlacesLibraryPageResponse = {
      entries: [],
      total: 0,
      counts: { all: 0, trip: 0, list: 0 },
      next_cursor: null,
    };
    const answer = { entry: { key: 'list:9' }, details: [] } as unknown as PlacesLibraryDetailResponse;
    const list = vi.spyOn(placesLibraryApi, 'list').mockResolvedValue(page);
    const detail = vi.spyOn(placesLibraryApi, 'detail').mockResolvedValue(answer);
    const signal = new AbortController().signal;
    expect(await placesLibraryRepo.list({ sort: 'updated' }, signal)).toBe(page);
    expect(await placesLibraryRepo.detail('list', 9, signal)).toBe(answer);
    expect(list).toHaveBeenCalledWith({ sort: 'updated' }, signal);
    expect(detail).toHaveBeenCalledWith('list', 9, signal);
  });

  it("FE-REPO-PLACES-LIBRARY-003: a cover photo is the provider's photo for the place's position", async () => {
    const photo = vi.spyOn(mapsApi, 'placePhoto').mockResolvedValueOnce({ photoUrl: 'https://photos.example/c.jpg' });
    expect(await placesLibraryRepo.coverPhoto({ name: 'Colosseum', lat: 41.89, lng: 12.49 })).toBe(
      'https://photos.example/c.jpg'
    );
    expect(photo).toHaveBeenCalledWith('41.89,12.49', 41.89, 12.49, 'Colosseum');

    photo.mockResolvedValueOnce({ photoUrl: null });
    expect(await placesLibraryRepo.coverPhoto({ name: 'Colosseum', lat: 41.89, lng: 12.49 })).toBeNull();
  });

  it('FE-REPO-PLACES-LIBRARY-004: a place without a position has no cover, and offline nothing is asked', async () => {
    const photo = vi.spyOn(mapsApi, 'placePhoto');
    expect(await placesLibraryRepo.coverPhoto({ name: 'Nowhere', lat: null, lng: 12.49 })).toBeNull();
    expect(await placesLibraryRepo.coverPhoto({ name: 'Nowhere', lat: 41.89, lng: null })).toBeNull();

    network.offline = true;
    await expect(placesLibraryRepo.coverPhoto({ name: 'Colosseum', lat: 41.89, lng: 12.49 })).rejects.toBeInstanceOf(
      OnlineOnlyError
    );
    expect(photo).not.toHaveBeenCalled();
  });
});

describe('placesLibraryRepo: the tags of an origin (PLC-21)', () => {
  const list = { kind: 'list', collection_id: 9, collection_place_id: 900 } as const;
  const trip = { kind: 'trip', trip_id: 5, place_id: 42 } as const;

  it('FE-REPO-PLACES-LIBRARY-005: sets the tags where they live, the list labels or the trip tags, the whole set', async () => {
    const updatePlace = vi.spyOn(collectionsApi, 'updatePlace').mockResolvedValue({} as never);
    const update = vi.spyOn(placesApi, 'update').mockResolvedValue({} as never);
    await placesLibraryRepo.setOriginTags(list, [3, 4]);
    await placesLibraryRepo.setOriginTags(trip, []);
    expect(updatePlace).toHaveBeenCalledWith(900, { label_ids: [3, 4] });
    expect(update).toHaveBeenCalledWith(5, 42, { tags: [] });
  });

  it('FE-REPO-PLACES-LIBRARY-006: creates a tag in the list or the trip and answers it as the detail names tags', async () => {
    const createLabel = vi
      .spyOn(collectionsApi, 'createLabel')
      .mockResolvedValue({ id: 7, collection_id: 9, name: 'Coffee', color: null, sort_order: 2 });
    const createTripTag = vi
      .spyOn(tripTagRepo, 'create')
      .mockResolvedValue({ id: 8, user_id: 1, trip_id: 5, name: 'View', color: '#00aa00' });
    expect(await placesLibraryRepo.createOriginTag(list, { name: 'Coffee' })).toEqual({
      id: 7,
      name: 'Coffee',
      color: null,
    });
    expect(await placesLibraryRepo.createOriginTag(trip, { name: 'View', color: '#00aa00' })).toEqual({
      id: 8,
      name: 'View',
      color: '#00aa00',
    });
    expect(createLabel).toHaveBeenCalledWith(9, 'Coffee', undefined);
    expect(createTripTag).toHaveBeenCalledWith(5, { name: 'View', color: '#00aa00' });
  });

  it('FE-REPO-PLACES-LIBRARY-007: changes no tag offline', async () => {
    network.offline = true;
    const updatePlace = vi.spyOn(collectionsApi, 'updatePlace');
    const createLabel = vi.spyOn(collectionsApi, 'createLabel');
    await expect(placesLibraryRepo.setOriginTags(list, [1])).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(placesLibraryRepo.createOriginTag(list, { name: 'x' })).rejects.toBeInstanceOf(OnlineOnlyError);
    expect(updatePlace).not.toHaveBeenCalled();
    expect(createLabel).not.toHaveBeenCalled();
  });
});

describe('placesLibraryRepo: editing one copy of a place', () => {
  const patch = { name: 'Arena', category_id: 3, address: null, description: 'Old', lat: 41.9, lng: 12.5 };

  it('FE-REPO-PLACES-LIBRARY-008: saves the details where the copy lives, in its list or in its trip', async () => {
    const updatePlace = vi.spyOn(collectionsApi, 'updatePlace').mockResolvedValue({} as never);
    const update = vi.spyOn(placesApi, 'update').mockResolvedValue({} as never);
    await placesLibraryRepo.saveDetails({ kind: 'list', collection_place_id: 900 }, patch);
    expect(updatePlace).toHaveBeenCalledWith(900, patch);
    expect(update).not.toHaveBeenCalled();
    await placesLibraryRepo.saveDetails({ kind: 'trip', trip_id: 5, place_id: 42 }, patch);
    expect(update).toHaveBeenCalledWith(5, 42, patch);
    expect(updatePlace).toHaveBeenCalledTimes(1);
  });

  it('FE-REPO-PLACES-LIBRARY-009: saves nothing offline', async () => {
    network.offline = true;
    const updatePlace = vi.spyOn(collectionsApi, 'updatePlace');
    const update = vi.spyOn(placesApi, 'update');
    await expect(
      placesLibraryRepo.saveDetails({ kind: 'list', collection_place_id: 900 }, patch)
    ).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(
      placesLibraryRepo.saveDetails({ kind: 'trip', trip_id: 5, place_id: 42 }, patch)
    ).rejects.toBeInstanceOf(OnlineOnlyError);
    expect(updatePlace).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });
});

describe('placesLibraryRepo: the one vote on a place', () => {
  const answer = { key: 'trip:42', rating: { average: 4, count: 1, mine: 4, votes: [] } };

  it('FE-REPO-PLACES-LIBRARY-010: votes by the entry key and answers the votes as one', async () => {
    const rate = vi.spyOn(placesLibraryApi, 'rate').mockResolvedValue(answer);
    expect(await placesLibraryRepo.rateEntry('trip:42', 4)).toEqual(answer);
    await placesLibraryRepo.rateEntry('trip:42', null);
    expect(rate.mock.calls).toEqual([
      ['trip:42', 4],
      ['trip:42', null],
    ]);
  });

  it('FE-REPO-PLACES-LIBRARY-011: casts no vote offline', async () => {
    network.offline = true;
    const rate = vi.spyOn(placesLibraryApi, 'rate');
    await expect(placesLibraryRepo.rateEntry('trip:42', 4)).rejects.toBeInstanceOf(OnlineOnlyError);
    expect(rate).not.toHaveBeenCalled();
  });
});
