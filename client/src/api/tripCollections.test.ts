// FE-API-TRIP-COLLECTIONS-001
//
// PLC-15/PLC-16: each method pins its verb, its path and its body.
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { server } from '../../tests/helpers/msw/server';
import { tripCollectionsApi } from './tripCollections';

const links = { links: [], can_link: true };
let calls: Array<[string, string, unknown]> = [];

beforeEach(() => {
  calls = [];
});

function record(data: object) {
  return async ({ request }: { request: Request }) => {
    const text = request.method === 'POST' ? await request.text() : '';
    calls.push([request.method, new URL(request.url).pathname, text ? JSON.parse(text) : null]);
    return HttpResponse.json(data);
  };
}

describe('tripCollectionsApi', () => {
  it('FE-API-TRIP-COLLECTIONS-001: lists, maps, links and unlinks the lists of a trip', async () => {
    server.use(
      http.get('/api/trips/4/collections', record(links)),
      http.get('/api/trips/4/collections/places', record({ places: [] })),
      http.post('/api/trips/4/collections', record(links)),
      http.delete('/api/trips/4/collections/9', record(links))
    );
    expect(await tripCollectionsApi.list(4)).toEqual(links);
    expect(await tripCollectionsApi.layer(4)).toEqual({ places: [] });
    expect(await tripCollectionsApi.link(4, 9)).toEqual(links);
    expect(await tripCollectionsApi.unlink(4, 9)).toEqual(links);
    expect(calls).toEqual([
      ['GET', '/api/trips/4/collections', null],
      ['GET', '/api/trips/4/collections/places', null],
      ['POST', '/api/trips/4/collections', { collection_id: 9 }],
      ['DELETE', '/api/trips/4/collections/9', null],
    ]);
  });
});
