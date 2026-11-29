// FE-ATLAS2-DATA-130 to FE-ATLAS2-DATA-132: the two Atlas writes of the Dawarich seam.
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { server } from '../../tests/helpers/msw/server';
import { dawarichRepo } from './dawarichRepo';

const BASE = '/api/integrations/dawarich';

describe('dawarichRepo Atlas writes', () => {
  it('FE-ATLAS2-DATA-130: confirming wishes sends the ids and the day they were reached', async () => {
    let body: unknown = null;
    server.use(
      http.post(`${BASE}/bucket-list/confirm`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ updated: 2 });
      })
    );
    expect(await dawarichRepo.confirmBucketVisits([3, 4], '2026-04-02T08:00:00Z')).toEqual({ updated: 2 });
    expect(body).toEqual({ itemIds: [3, 4], visitedAt: '2026-04-02T08:00:00Z' });
  });

  it('FE-ATLAS2-DATA-131: accepting countries sends their codes and answers how many were marked', async () => {
    let body: unknown = null;
    server.use(
      http.post(`${BASE}/atlas/accept`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ marked: 1 });
      })
    );
    expect(await dawarichRepo.acceptAtlasCountries(['DE'])).toEqual({ marked: 1 });
    expect(body).toEqual({ countryCodes: ['DE'] });
  });

  it('FE-ATLAS2-DATA-132: a refused confirmation reaches the caller', async () => {
    server.use(http.post(`${BASE}/bucket-list/confirm`, () => HttpResponse.json({ error: 'no' }, { status: 400 })));
    await expect(dawarichRepo.confirmBucketVisits([1])).rejects.toMatchObject({ response: { status: 400 } });
  });
});
