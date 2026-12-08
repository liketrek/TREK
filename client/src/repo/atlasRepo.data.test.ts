// FE-ATLAS2-DATA-090 to FE-ATLAS2-DATA-101: the online-only Atlas reads, adding a
// wish, and the online writes the offline suite does not reach.
import 'fake-indexeddb/auto';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../tests/helpers/msw/server';
import { clearAll, offlineDb } from '../db/offlineDb';
import { keepAtlasPart, keptAtlasPart } from '../sync/atlasSnapshot';
import { setAuthed } from '../sync/authGate';
import { mutationQueue } from '../sync/mutationQueue';
import { atlasRepo } from './atlasRepo';

function setOnline(value: boolean): void {
  Object.defineProperty(navigator, 'onLine', { value, writable: true, configurable: true });
}

beforeEach(async () => {
  await clearAll();
  mutationQueue._resetFlushing();
  setAuthed(true);
  setOnline(true);
});

afterEach(() => {
  vi.restoreAllMocks();
  setAuthed(false);
  setOnline(true);
});

describe('people', () => {
  it('FE-ATLAS2-DATA-090: the directory and the counts are joined by id, an unknown id reads as ?', async () => {
    let askedIds: string | null = null;
    server.use(
      http.get('/api/auth/users', () =>
        HttpResponse.json({
          users: [
            { id: 1, username: 'ana', avatar_url: '/a.png' },
            { id: 2, username: 'ben' },
          ],
        })
      ),
      http.get('/api/addons/atlas/people', ({ request }) => {
        askedIds = new URL(request.url).searchParams.get('ids');
        return HttpResponse.json({
          people: [
            { id: 1, countries: 3, continents: 1, regions: 2, flightKm: 10, codes: ['PT'], badges: [] },
            { id: 2, countries: 0, continents: 0, regions: 0, flightKm: 0, codes: [], badges: [] },
            { id: 9, countries: 1, continents: 1, regions: 0, flightKm: 0, codes: ['DE'], badges: [] },
          ],
        });
      })
    );

    const people = await atlasRepo.people();

    expect(askedIds).toBe('1,2');
    expect(people.map((p) => [p.id, p.username, p.avatar_url, p.countries])).toEqual([
      [1, 'ana', '/a.png', 3],
      [2, 'ben', null, 0],
      [9, '?', null, 1],
    ]);
  });

  it('FE-ATLAS2-DATA-091: an empty directory asks for no counts', async () => {
    let countsAsked = 0;
    server.use(
      http.get('/api/auth/users', () => HttpResponse.json({})),
      http.get('/api/addons/atlas/people', () => {
        countsAsked += 1;
        return HttpResponse.json({ people: [] });
      })
    );
    expect(await atlasRepo.people()).toEqual([]);
    expect(countsAsked).toBe(0);
  });

  it('FE-ATLAS2-DATA-092: a counts answer without a people list reads as nobody', async () => {
    server.use(
      http.get('/api/auth/users', () => HttpResponse.json({ users: [{ id: 1, username: 'ana' }] })),
      http.get('/api/addons/atlas/people', () => HttpResponse.json({}))
    );
    expect(await atlasRepo.people()).toEqual([]);
  });

  it('FE-ATLAS2-DATA-092b: a directory past the server cap of 200 is asked for in batches, nobody left out', async () => {
    const users = Array.from({ length: 450 }, (_, i) => ({ id: i + 1, username: `u${i + 1}` }));
    const batches: number[] = [];
    server.use(
      http.get('/api/auth/users', () => HttpResponse.json({ users })),
      http.get('/api/addons/atlas/people', ({ request }) => {
        const ids = (new URL(request.url).searchParams.get('ids') ?? '').split(',').map(Number);
        batches.push(ids.length);
        return HttpResponse.json({
          people: ids.slice(0, 200).map((id) => ({
            id,
            countries: 0,
            continents: 0,
            regions: 0,
            flightKm: 0,
            codes: [],
            badges: [],
          })),
        });
      })
    );
    const people = await atlasRepo.people();
    expect(batches).toEqual([200, 200, 50]);
    expect(people).toHaveLength(450);
    expect(people[449]).toMatchObject({ id: 450, username: 'u450' });
  });
});

describe('online-only reads', () => {
  it('FE-ATLAS2-DATA-093: mesh reads a file below the mesh path and hands its body back', async () => {
    server.use(
      http.get('/api/addons/atlas/mesh/manifest.json', () => HttpResponse.json({ files: ['countries.abc.json'] }))
    );
    expect(await atlasRepo.mesh('manifest.json')).toEqual({ files: ['countries.abc.json'] });
  });

  it('FE-ATLAS2-DATA-094: a country detail is read from the server, never kept', async () => {
    server.use(http.get('/api/addons/atlas/country/PT', () => HttpResponse.json({ places: [], status: 'visited' })));
    expect(await atlasRepo.countryDetail('PT')).toEqual({ places: [], status: 'visited' });
    expect(await offlineDb.atlasSnapshot.count()).toBe(0);
  });

  it('FE-ATLAS2-DATA-095: a regions or bucket answer without its list reads as empty', async () => {
    server.use(
      http.get('/api/addons/atlas/regions', () => HttpResponse.json({})),
      http.get('/api/addons/atlas/bucket-list', () => HttpResponse.json({}))
    );
    expect(await atlasRepo.regions()).toEqual({});
    expect(await atlasRepo.bucketList()).toEqual([]);
  });
});

describe('adding a wish', () => {
  it('FE-ATLAS2-DATA-096: the new wish leads the kept bucket list', async () => {
    await keepAtlasPart('bucketList', [{ id: 1, name: 'Old' }]);
    let posted: unknown = null;
    server.use(
      http.post('/api/addons/atlas/bucket-list', async ({ request }) => {
        posted = await request.json();
        return HttpResponse.json({ item: { id: 2, name: 'Azores' } });
      })
    );

    const item = await atlasRepo.addBucketItem({ name: 'Azores' });

    expect(posted).toEqual({ name: 'Azores' });
    expect(item).toEqual({ id: 2, name: 'Azores' });
    expect((await keptAtlasPart('bucketList'))?.data).toEqual([
      { id: 2, name: 'Azores' },
      { id: 1, name: 'Old' },
    ]);
  });

  it('FE-ATLAS2-DATA-097: with no kept list, or no item in the answer, nothing is kept', async () => {
    server.use(http.post('/api/addons/atlas/bucket-list', () => HttpResponse.json({ item: { id: 3 } })));
    await atlasRepo.addBucketItem({ name: 'A' });
    expect(await keptAtlasPart('bucketList')).toBeUndefined();

    await keepAtlasPart('bucketList', [{ id: 1 }]);
    server.use(http.post('/api/addons/atlas/bucket-list', () => HttpResponse.json({})));
    expect(await atlasRepo.addBucketItem({ name: 'B' })).toBeUndefined();
    expect((await keptAtlasPart('bucketList'))?.data).toEqual([{ id: 1 }]);
  });

  it('FE-ATLAS2-DATA-098: a duplicate (409) is not swallowed and never queued', async () => {
    server.use(
      http.post('/api/addons/atlas/bucket-list', () => HttpResponse.json({ error: 'exists' }, { status: 409 }))
    );
    await expect(atlasRepo.addBucketItem({ name: 'A' })).rejects.toMatchObject({ response: { status: 409 } });
    expect(await offlineDb.userMutationQueue.count()).toBe(0);
  });
});

describe('online writes', () => {
  it('FE-ATLAS2-DATA-099: a region mark goes out with its name and country and lands in the kept regions', async () => {
    await keepAtlasPart('regions', { ES: [] });
    let body: unknown = null;
    server.use(
      http.post('/api/addons/atlas/region/ES-CT/mark', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ success: true });
      })
    );

    await atlasRepo.markRegion('ES-CT', 'Catalunya', 'ES');

    expect(body).toEqual({ name: 'Catalunya', country_code: 'ES' });
    expect((await keptAtlasPart('regions'))?.data).toEqual({
      ES: [{ code: 'ES-CT', name: 'Catalunya', placeCount: 0, status: 'visited', manuallyMarked: true }],
    });
  });

  it('FE-ATLAS2-DATA-100: a region unmark and a country unmark online reach the server and the kept reads', async () => {
    await keepAtlasPart('regions', { ES: [{ code: 'ES-CT', name: 'Catalunya', placeCount: 0, manuallyMarked: true }] });
    await keepAtlasPart('stats', { countries: [{ code: 'IS', status: 'visited' }], stats: { totalCountries: 1 } });
    const hits: string[] = [];
    server.use(
      http.delete('/api/addons/atlas/region/ES-CT/mark', () => {
        hits.push('region');
        return HttpResponse.json({ success: true });
      }),
      http.delete('/api/addons/atlas/country/IS/mark', () => {
        hits.push('country');
        return HttpResponse.json({ success: true });
      })
    );

    await atlasRepo.unmarkRegion('ES-CT');
    await atlasRepo.unmarkCountry('IS');

    expect(hits).toEqual(['region', 'country']);
    expect((await keptAtlasPart('regions'))?.data).toEqual({});
    expect((await keptAtlasPart('stats'))?.data).toMatchObject({ countries: [], stats: { totalCountries: 0 } });
    expect(await offlineDb.userMutationQueue.count()).toBe(0);
  });

  it('FE-ATLAS2-DATA-101: a write the server refuses is thrown to the caller and not queued', async () => {
    await keepAtlasPart('stats', { countries: [] });
    server.use(
      http.post('/api/addons/atlas/country/DE/mark', () => HttpResponse.json({ error: 'nope' }, { status: 403 }))
    );

    await expect(atlasRepo.markCountry('DE')).rejects.toMatchObject({ response: { status: 403 } });
    expect(await offlineDb.userMutationQueue.count()).toBe(0);
    expect((await keptAtlasPart('stats'))?.data).toEqual({ countries: [] });
  });
});
