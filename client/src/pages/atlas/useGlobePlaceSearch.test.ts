// FE-ATLAS2-HOOK-101 to FE-ATLAS2-HOOK-110: the debounced place search of the globe and locatePlace.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { atlasBucketRepo, type BucketPlaceHit } from '../../repo/atlasBucketRepo';
import { locatePlace, useGlobePlaceSearch } from './useGlobePlaceSearch';

vi.mock('../../repo/atlasBucketRepo', () => ({
  atlasBucketRepo: { searchPlaces: vi.fn(), locate: vi.fn() },
}));

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function mount(query: string, lang = 'en') {
  return renderHook(({ q, l }) => useGlobePlaceSearch(q, l), { initialProps: { q: query, l: lang } });
}

async function tick(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(atlasBucketRepo.searchPlaces).mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('useGlobePlaceSearch', () => {
  it('FE-ATLAS2-HOOK-101: under three characters nothing is asked and nothing loads', async () => {
    const { result } = mount(' pa ');
    expect(result.current).toEqual({ placeHits: [], placesLoading: false });
    await tick(1000);
    expect(atlasBucketRepo.searchPlaces).not.toHaveBeenCalled();
  });

  it('FE-ATLAS2-HOOK-102: from three characters it loads, asks after 350 ms with the trimmed query and the language', async () => {
    vi.mocked(atlasBucketRepo.searchPlaces).mockResolvedValue([
      { name: 'Paris', address: 'France', lat: 48.8, lng: 2.3 },
    ]);
    const { result } = mount('  par  ', 'de');
    expect(result.current.placesLoading).toBe(true);
    await tick(349);
    expect(atlasBucketRepo.searchPlaces).not.toHaveBeenCalled();
    await tick(1);
    expect(atlasBucketRepo.searchPlaces).toHaveBeenCalledWith('par', 'de');
    expect(result.current).toEqual({
      placeHits: [{ name: 'Paris', address: 'France', lat: 48.8, lng: 2.3 }],
      placesLoading: false,
    });
  });

  it('FE-ATLAS2-HOOK-103: places without coordinates are dropped, names and addresses fall back, at most five', async () => {
    const places: BucketPlaceHit[] = [
      { name: 'No coords' },
      { lat: 1, lng: 1 },
      { name: 'B', address: '', lat: 2, lng: 2 },
      { name: 'C', lat: 3, lng: 3 },
      { name: 'D', lat: 4, lng: 4 },
      { name: 'E', lat: 5, lng: 5 },
      { name: 'F', lat: 6, lng: 6 },
    ];
    vi.mocked(atlasBucketRepo.searchPlaces).mockResolvedValue(places);
    const { result } = mount('rome');
    await tick(350);
    expect(result.current.placeHits).toEqual([
      { name: 'rome', address: null, lat: 1, lng: 1 },
      { name: 'B', address: null, lat: 2, lng: 2 },
      { name: 'C', address: null, lat: 3, lng: 3 },
      { name: 'D', address: null, lat: 4, lng: 4 },
      { name: 'E', address: null, lat: 5, lng: 5 },
    ]);
  });

  it('FE-ATLAS2-HOOK-104: typing on within the pause asks only once, for the last query', async () => {
    const { rerender } = mount('par');
    await tick(200);
    rerender({ q: 'pari', l: 'en' });
    await tick(200);
    rerender({ q: 'paris', l: 'en' });
    await tick(350);
    expect(atlasBucketRepo.searchPlaces).toHaveBeenCalledTimes(1);
    expect(atlasBucketRepo.searchPlaces).toHaveBeenCalledWith('paris', 'en');
  });

  it('FE-ATLAS2-HOOK-105: a slow answer for an older query never shows for the newer one', async () => {
    const slow = deferred<BucketPlaceHit[]>();
    const fast = deferred<BucketPlaceHit[]>();
    vi.mocked(atlasBucketRepo.searchPlaces).mockReturnValueOnce(slow.promise).mockReturnValueOnce(fast.promise);
    const { result, rerender } = mount('lis');
    await tick(350);
    rerender({ q: 'lisb', l: 'en' });
    await tick(350);
    await act(async () => {
      slow.resolve([{ name: 'Lisieux', lat: 49, lng: 0.2 }]);
      await slow.promise;
    });
    expect(result.current).toEqual({ placeHits: [], placesLoading: true });
    await act(async () => {
      fast.resolve([{ name: 'Lisbon', lat: 38.7, lng: -9.1 }]);
      await fast.promise;
    });
    expect(result.current.placeHits.map((h) => h.name)).toEqual(['Lisbon']);
    expect(result.current.placesLoading).toBe(false);
  });

  it('FE-ATLAS2-HOOK-106: a failed lookup answers with no places and stops loading', async () => {
    vi.mocked(atlasBucketRepo.searchPlaces).mockRejectedValue(new Error('geocoder down'));
    const { result } = mount('oslo');
    await tick(350);
    expect(result.current).toEqual({ placeHits: [], placesLoading: false });
  });

  it('FE-ATLAS2-HOOK-107: a failure for an older query does not answer the newer one', async () => {
    const old = deferred<BucketPlaceHit[]>();
    vi.mocked(atlasBucketRepo.searchPlaces)
      .mockReturnValueOnce(old.promise.then(() => Promise.reject(new Error('late'))))
      .mockReturnValueOnce(new Promise(() => undefined));
    const { result, rerender } = mount('ber');
    await tick(350);
    rerender({ q: 'bern', l: 'en' });
    await tick(350);
    await act(async () => {
      old.resolve([]);
      await old.promise;
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.placesLoading).toBe(true);
  });

  it('FE-ATLAS2-HOOK-108: clearing the query drops the shown places', async () => {
    vi.mocked(atlasBucketRepo.searchPlaces).mockResolvedValue([{ name: 'Rome', lat: 41.9, lng: 12.5 }]);
    const { result, rerender } = mount('rom');
    await tick(350);
    expect(result.current.placeHits).toHaveLength(1);
    rerender({ q: '', l: 'en' });
    expect(result.current).toEqual({ placeHits: [], placesLoading: false });
  });
});

describe('locatePlace', () => {
  it('FE-ATLAS2-HOOK-109: answers where the picked place lies', async () => {
    const where = { country_code: 'FR', region_code: 'FR-IDF', region_name: 'Île-de-France' };
    vi.mocked(atlasBucketRepo.locate).mockResolvedValue(where);
    await expect(locatePlace({ name: 'Paris', address: null, lat: 48.8, lng: 2.3 })).resolves.toEqual(where);
    expect(atlasBucketRepo.locate).toHaveBeenCalledWith(48.8, 2.3);
  });

  it('FE-ATLAS2-HOOK-110: a failed lookup answers null', async () => {
    vi.mocked(atlasBucketRepo.locate).mockRejectedValue(new Error('offline'));
    await expect(locatePlace({ name: 'Paris', address: null, lat: 48.8, lng: 2.3 })).resolves.toBeNull();
  });
});
