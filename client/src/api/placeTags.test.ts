// FE-API-PLACE-TAGS-001 to FE-API-PLACE-TAGS-003
//
// PLC-21: each method pins its verb, its path and its body, and hands back
// what the server answered; the All places list sends a tag filter joined by commas.
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { server } from '../../tests/helpers/msw/server';
import { placeTagsApi } from './placeTags';
import { placesLibraryApi } from './placesLibrary';

const TAGS = '/api/addons/collections/library/places/tags';
const tag = { id: 3, user_id: 1, trip_id: null, name: 'Wine', color: '#aa0000' };

let calls: Array<{ method: string; path: string; body: unknown; query: Record<string, string> }> = [];

beforeEach(() => {
  calls = [];
});

function record(data: object) {
  return async ({ request }: { request: Request }) => {
    const url = new URL(request.url);
    const text = request.method === 'GET' || request.method === 'DELETE' ? '' : await request.text();
    calls.push({
      method: request.method,
      path: url.pathname,
      body: text ? JSON.parse(text) : null,
      query: Object.fromEntries(url.searchParams),
    });
    return HttpResponse.json(data);
  };
}

describe('placeTagsApi', () => {
  it('FE-API-PLACE-TAGS-001: lists, creates, renames and deletes personal tags under /tags', async () => {
    server.use(
      http.get('/api/tags', record({ tags: [tag] })),
      http.post('/api/tags', record({ tag })),
      http.put('/api/tags/3', record({ tag })),
      http.delete('/api/tags/3', record({ success: true }))
    );
    expect(await placeTagsApi.list()).toEqual({ tags: [tag] });
    expect(await placeTagsApi.create({ name: 'Wine' })).toEqual({ tag });
    expect(await placeTagsApi.update(3, { color: '#000000' })).toEqual({ tag });
    expect(await placeTagsApi.remove(3)).toEqual({ success: true });
    expect(calls.map(({ method, path, body }) => ({ method, path, body }))).toEqual([
      { method: 'GET', path: '/api/tags', body: null },
      { method: 'POST', path: '/api/tags', body: { name: 'Wine' } },
      { method: 'PUT', path: '/api/tags/3', body: { color: '#000000' } },
      { method: 'DELETE', path: '/api/tags/3', body: null },
    ]);
  });

  it('FE-API-PLACE-TAGS-002: sets the tags of one entry and changes several', async () => {
    server.use(http.put(TAGS, record({ entry: null })), http.post(`${TAGS}/bulk`, record({ entries: [] })));
    expect(await placeTagsApi.setForEntry({ key: 'trip:4', tag_ids: [3] })).toEqual({ entry: null });
    expect(await placeTagsApi.bulk({ keys: ['list:9'], add: [3], remove: [5] })).toEqual({ entries: [] });
    expect(calls.map(({ method, path, body }) => ({ method, path, body }))).toEqual([
      { method: 'PUT', path: TAGS, body: { key: 'trip:4', tag_ids: [3] } },
      { method: 'POST', path: `${TAGS}/bulk`, body: { keys: ['list:9'], add: [3], remove: [5] } },
    ]);
  });

  it('FE-API-PLACE-TAGS-003: All places sends the tag filter as ids joined by commas', async () => {
    const page = { entries: [], total: 0, counts: { all: 0, trip: 0, list: 0 }, next_cursor: null };
    server.use(http.get('/api/addons/collections/library/places', record(page)));
    await placesLibraryApi.list({ tag_ids: [3, 7], q: 'x' });
    await placesLibraryApi.list({ tag_ids: '5' });
    await placesLibraryApi.list({ tag_ids: [] });
    expect(calls.map((call) => call.query)).toEqual([{ q: 'x', tag_ids: '3,7' }, { tag_ids: '5' }, {}]);
  });
});
