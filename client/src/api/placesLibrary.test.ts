// FE-API-PLACES-LIBRARY-001 to FE-API-PLACES-LIBRARY-002
//
// PLC-07/PLC-08: each method pins its verb, its path and its query, and hands
// back what the server answered.
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { server } from '../../tests/helpers/msw/server';
import { placesLibraryApi } from './placesLibrary';

const BASE = '/api/addons/collections/library/places';
const page = { entries: [], total: 0, counts: { all: 0, trip: 0, list: 0 }, next_cursor: null };

let calls: Array<{ path: string; query: Record<string, string> }> = [];

beforeEach(() => {
  calls = [];
});

function record(data: object) {
  return ({ request }: { request: Request }) => {
    const url = new URL(request.url);
    calls.push({ path: url.pathname, query: Object.fromEntries(url.searchParams) });
    return HttpResponse.json(data);
  };
}

describe('placesLibraryApi', () => {
  it('FE-API-PLACES-LIBRARY-001: lists a page with the filters as query parameters', async () => {
    server.use(http.get(BASE, record(page)));
    expect(await placesLibraryApi.list()).toEqual(page);
    expect(
      await placesLibraryApi.list({ q: 'cafe', kind: 'list', collection_id: 3, limit: 20, cursor: 'abc' })
    ).toEqual(page);
    expect(calls).toEqual([
      { path: BASE, query: {} },
      { path: BASE, query: { q: 'cafe', kind: 'list', collection_id: '3', limit: '20', cursor: 'abc' } },
    ]);
  });

  it('FE-API-PLACES-LIBRARY-002: opens one entry by the trip place or the saved place it names', async () => {
    const answer = { entry: { key: 'trip:4' }, details: [] };
    server.use(http.get(`${BASE}/trip/4`, record(answer)), http.get(`${BASE}/list/9`, record(answer)));
    expect(await placesLibraryApi.detail('trip', 4)).toEqual(answer);
    expect(await placesLibraryApi.detail('list', 9)).toEqual(answer);
    expect(calls.map((call) => call.path)).toEqual([`${BASE}/trip/4`, `${BASE}/list/9`]);
  });
});
