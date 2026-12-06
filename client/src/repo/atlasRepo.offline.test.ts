// The globe Atlas through the offline core: reads kept in Dexie and served
// offline, writes queued in the account queue and laid over every read.
import 'fake-indexeddb/auto';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../tests/helpers/msw/server';
import { clearAll, offlineDb } from '../db/offlineDb';
import { setAuthed } from '../sync/authGate';
import { mutationQueue } from '../sync/mutationQueue';
import { ATLAS_NOT_CACHED, atlasRepo } from './atlasRepo';

function setOnline(value: boolean): void {
  Object.defineProperty(navigator, 'onLine', { value, writable: true, configurable: true });
}

const STATS = {
  countries: [
    { code: 'PT', tripCount: 1, placeCount: 4, status: 'visited' },
    { code: 'ES', tripCount: 0, placeCount: 0, status: 'planned' },
  ],
  stats: { totalCountries: 1, totalCountriesPlanned: 1, totalTrips: 1, totalPlaces: 4, totalDays: 3 },
  continents: { Europe: 1 },
  continentsPlanned: { Europe: 1 },
};

/** Answer every Atlas read the way the server does. */
function serveAtlas(): void {
  server.use(
    http.get('/api/addons/atlas/stats', () => HttpResponse.json(STATS)),
    http.get('/api/addons/atlas/regions', () =>
      HttpResponse.json({ regions: { PT: [{ code: 'PT-11', name: 'Lisboa', placeCount: 4, status: 'visited' }] } })
    ),
    http.get('/api/addons/atlas/bucket-list', () =>
      HttpResponse.json({
        items: [
          { id: 7, name: 'Azores' },
          { id: 8, name: 'Madeira' },
        ],
      })
    ),
    http.get('/api/addons/atlas/flights', () =>
      HttpResponse.json({ routes: [], airports: [], totals: { flights: 0, km: 0, airports: 0, longestKm: 0 } })
    )
  );
}

/** Read everything once online, so the device keeps it. */
async function readOnline(): Promise<void> {
  serveAtlas();
  await Promise.all([atlasRepo.stats(), atlasRepo.regions(), atlasRepo.bucketList(), atlasRepo.flights()]);
}

type Stats = typeof STATS;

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

describe('atlasRepo reads', () => {
  it('FE-REPO-ATLAS-001: an online read keeps the answer and an offline one serves it', async () => {
    await readOnline();
    setOnline(false);

    expect(await atlasRepo.stats()).toEqual(STATS);
    expect(Object.keys(await atlasRepo.regions())).toEqual(['PT']);
    expect(await atlasRepo.bucketList()).toHaveLength(2);
    expect((await atlasRepo.flights()).totals.flights).toBe(0);
  });

  it('FE-REPO-ATLAS-004: returns the server answer if the cache cannot be written', async () => {
    serveAtlas();
    vi.spyOn(offlineDb.atlasSnapshot, 'put').mockRejectedValue(new Error('QuotaExceededError'));

    expect(await atlasRepo.stats()).toEqual(STATS);
  });

  it('FE-REPO-ATLAS-005: returns the server answer if the queue cannot be opened', async () => {
    serveAtlas();
    vi.spyOn(offlineDb.userMutationQueue, 'where').mockImplementation(() => {
      throw new Error('DatabaseClosedError');
    });

    expect(await atlasRepo.stats()).toEqual(STATS);
  });

  it('FE-REPO-ATLAS-002: a request that never reaches the server falls back to the kept answer', async () => {
    await readOnline();
    server.use(http.get('/api/addons/atlas/stats', () => HttpResponse.error()));

    expect(await atlasRepo.stats()).toEqual(STATS);
  });

  it('FE-REPO-ATLAS-003: offline before the first read says so, and a server error is not swallowed', async () => {
    setOnline(false);
    await expect(atlasRepo.stats()).rejects.toThrow(ATLAS_NOT_CACHED);

    setOnline(true);
    server.use(http.get('/api/addons/atlas/regions', () => HttpResponse.json({ error: 'boom' }, { status: 500 })));
    await expect(atlasRepo.regions()).rejects.toMatchObject({ response: { status: 500 } });
  });
});

describe('atlasRepo writes offline', () => {
  it('FE-REPO-ATLAS-010: a country marked offline waits in the account queue and every read shows it', async () => {
    await readOnline();
    setOnline(false);

    await atlasRepo.markCountry('ES');
    await atlasRepo.markCountry('IS');

    const [first, second] = await offlineDb.userMutationQueue.orderBy('createdAt').toArray();
    expect(first).toMatchObject({ method: 'POST', url: '/addons/atlas/country/ES/mark', entity: 'atlasCountry:ES' });
    expect(second.entity).toBe('atlasCountry:IS');
    const stats = (await atlasRepo.stats()) as Stats;
    expect(stats.countries.map((c) => `${c.code}:${c.status}`)).toEqual(['PT:visited', 'ES:visited', 'IS:visited']);
    expect(stats.stats).toMatchObject({ totalCountries: 3, totalCountriesPlanned: 0 });
    // What the device keeps is still what the server said.
    expect((await offlineDb.atlasSnapshot.get('stats'))?.data).toEqual(STATS);
  });

  it('FE-REPO-ATLAS-011: a fresh server answer cannot hide a write that has not gone out', async () => {
    await readOnline();
    setOnline(false);
    await atlasRepo.unmarkRegion('PT-11');
    await atlasRepo.markRegion('ES-CT', 'Catalunya', 'ES');
    await atlasRepo.deleteBucketItem(7);
    setAuthed(false); // keep the queue from sending while the reads run
    setOnline(true);

    const regions = await atlasRepo.regions();
    expect(regions.PT).toBeUndefined();
    expect(regions.ES).toEqual([
      { code: 'ES-CT', name: 'Catalunya', placeCount: 0, status: 'visited', manuallyMarked: true },
    ]);
    expect(((await atlasRepo.bucketList()) as Array<{ id: number }>).map((b) => b.id)).toEqual([8]);
  });
});

describe('atlasRepo writes online', () => {
  it('FE-REPO-ATLAS-020: an online write goes straight out and stays in the kept reads', async () => {
    await readOnline();
    const keys: Array<string | null> = [];
    server.use(
      http.post('/api/addons/atlas/country/IS/mark', ({ request }) => {
        keys.push(request.headers.get('X-Idempotency-Key'));
        return HttpResponse.json({ success: true });
      })
    );

    await atlasRepo.markCountry('IS');

    expect(keys).toHaveLength(1);
    expect(await offlineDb.userMutationQueue.count()).toBe(0);
    setOnline(false);
    const stats = (await atlasRepo.stats()) as Stats;
    expect(stats.countries.some((c) => c.code === 'IS' && c.status === 'visited')).toBe(true);
  });

  it('FE-REPO-ATLAS-023: sends an online write when the queue cannot be opened', async () => {
    vi.spyOn(offlineDb.userMutationQueue, 'where').mockImplementation(() => {
      throw new Error('DatabaseClosedError');
    });
    let sent = 0;
    server.use(
      http.post('/api/addons/atlas/country/IS/mark', () => {
        sent += 1;
        return HttpResponse.json({ success: true });
      })
    );

    await expect(atlasRepo.markCountry('IS')).resolves.toBeUndefined();
    expect(sent).toBe(1);
  });

  it('FE-REPO-ATLAS-024: a failed cache update after a save keeps the server result', async () => {
    await readOnline();
    vi.spyOn(offlineDb.atlasSnapshot, 'put').mockRejectedValue(new Error('QuotaExceededError'));
    server.use(
      http.post('/api/addons/atlas/country/IS/mark', () => HttpResponse.json({ success: true })),
      http.post('/api/addons/atlas/bucket-list', () => HttpResponse.json({ item: { id: 9, name: 'Faro' } }))
    );

    await expect(atlasRepo.markCountry('IS')).resolves.toBeUndefined();
    await expect(atlasRepo.addBucketItem({ name: 'Faro' })).resolves.toEqual({ id: 9, name: 'Faro' });
  });

  it('FE-REPO-ATLAS-025: a wish removed elsewhere stays gone after the queued delete gets a 404', async () => {
    await readOnline();
    setOnline(false);
    await atlasRepo.deleteBucketItem(7);

    server.use(http.delete('/api/addons/atlas/bucket-list/7', () => new HttpResponse(null, { status: 404 })));
    setOnline(true);
    await mutationQueue.flush();
    setOnline(false);

    expect(await offlineDb.userMutationQueue.count()).toBe(0);
    expect(await atlasRepo.bucketList()).toEqual([{ id: 8, name: 'Madeira' }]);
  });

  it('FE-REPO-ATLAS-026: replaying a region removal refreshes a legacy country read with unknown provenance', async () => {
    await readOnline();
    setOnline(false);
    await atlasRepo.unmarkRegion('PT-11');

    server.use(
      http.delete('/api/addons/atlas/region/PT-11/mark', () => HttpResponse.json({ success: true })),
      http.get('/api/addons/atlas/stats', () => HttpResponse.json({ countries: [STATS.countries[1]] }))
    );
    setOnline(true);
    await mutationQueue.flush();
    setOnline(false);

    expect(await atlasRepo.stats()).toEqual({ countries: [STATS.countries[1]] });
    expect(await atlasRepo.regions()).toEqual({});
  });

  it('FE-REPO-ATLAS-021: online behind an older queued write, a write waits in line', async () => {
    await readOnline();
    setAuthed(false); // the flush stays off, so the line is visible
    setOnline(false);
    await atlasRepo.markCountry('ES');
    setOnline(true);
    let direct = 0;
    server.use(
      http.delete('/api/addons/atlas/country/ES/mark', () => {
        direct += 1;
        return HttpResponse.json({ success: true });
      })
    );

    await atlasRepo.unmarkCountry('ES');

    expect(direct).toBe(0);
    expect((await offlineDb.userMutationQueue.orderBy('createdAt').toArray()).map((row) => row.method)).toEqual([
      'POST',
      'DELETE',
    ]);
  });

  it('FE-REPO-ATLAS-022: a write whose request never reaches the server is queued under the key it was sent with', async () => {
    await readOnline();
    setAuthed(false);
    const keys: Array<string | null> = [];
    server.use(
      http.delete('/api/addons/atlas/bucket-list/8', ({ request }) => {
        keys.push(request.headers.get('X-Idempotency-Key'));
        return HttpResponse.error();
      })
    );

    await atlasRepo.deleteBucketItem(8);

    const [row] = await offlineDb.userMutationQueue.toArray();
    expect(row.id).toBe(keys[0]);
    expect(((await atlasRepo.bucketList()) as Array<{ id: number }>).map((b) => b.id)).toEqual([7]);
  });
});
