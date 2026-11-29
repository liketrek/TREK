import type { PlacesLibraryDetailResponse, PlacesLibraryPageResponse } from '@trek/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mapsApi } from '../api/client';
import { placesLibraryApi } from '../api/placesLibrary';
import { OnlineOnlyError } from './onlineOnly';
import { placesLibraryRepo } from './placesLibraryRepo';

// FE-REPO-PLACES-LIBRARY-001 to FE-REPO-PLACES-LIBRARY-004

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
