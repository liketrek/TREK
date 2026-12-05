// FE-ATLAS2-DATA-110 to FE-ATLAS2-DATA-114: the online lookups of the Atlas.
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../tests/helpers/msw/server';
import { mapsApi } from '../api/client';
import { dawarichApi } from '../api/dawarich';
import { atlasBucketRepo } from './atlasBucketRepo';

type SearchResult = Awaited<ReturnType<typeof mapsApi.search>>;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('atlasBucketRepo', () => {
  it('FE-ATLAS2-DATA-110: a place search hands back the places of the maps search, in the given language', async () => {
    const search = vi
      .spyOn(mapsApi, 'search')
      .mockResolvedValue({ places: [{ name: 'Azores', lat: 38.7, lng: -27.2 }] } as unknown as SearchResult);

    expect(await atlasBucketRepo.searchPlaces('azores', 'pt')).toEqual([{ name: 'Azores', lat: 38.7, lng: -27.2 }]);
    expect(search).toHaveBeenCalledWith('azores', 'pt');
  });

  it('FE-ATLAS2-DATA-111: a search answer without places reads as none', async () => {
    vi.spyOn(mapsApi, 'search').mockResolvedValue({} as unknown as SearchResult);
    expect(await atlasBucketRepo.searchPlaces('nowhere', 'en')).toEqual([]);
  });

  it('FE-ATLAS2-DATA-112: locate asks the server where a point lies', async () => {
    let asked: string | null = null;
    server.use(
      http.get('/api/addons/atlas/locate', ({ request }) => {
        asked = new URL(request.url).search;
        return HttpResponse.json({ country_code: 'PT', region_code: 'PT-11', region_name: 'Lisboa' });
      })
    );
    expect(await atlasBucketRepo.locate(38.72, -9.14)).toEqual({
      country_code: 'PT',
      region_code: 'PT-11',
      region_name: 'Lisboa',
    });
    expect(asked).toBe('?lat=38.72&lng=-9.14');
  });

  it('FE-ATLAS2-DATA-113: clearing a visit takes back the Dawarich tick of that wish', async () => {
    const clear = vi.spyOn(dawarichApi, 'clearBucketVisit').mockResolvedValue({ success: true });
    await atlasBucketRepo.clearVisit(12);
    expect(clear).toHaveBeenCalledWith(12);
  });

  it('FE-ATLAS2-DATA-114: a failed clear reaches the caller', async () => {
    vi.spyOn(dawarichApi, 'clearBucketVisit').mockRejectedValue(new Error('down'));
    await expect(atlasBucketRepo.clearVisit(12)).rejects.toThrow('down');
  });
});
