// FE-API-JOURNEY-FROM-PHOTOS-001
//
// #1920: the preview and the create pin their path and body and hand back what the server answered.
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '../../tests/helpers/msw/server';
import apiClient from './client';
import { journeyEntriesFromPhotosApi } from './journeyEntriesFromPhotos';

describe('journeyEntriesFromPhotosApi', () => {
  it('gives the preview enough time for its lookup budget while keeping cancellation', async () => {
    const preview = { clusters: [], withoutCaptureTime: 0, maxGapMinutes: 180, maxDistanceKm: 20 };
    server.use(http.post('/api/journeys/7/entries/from-photos/preview', () => HttpResponse.json(preview)));
    const post = vi.spyOn(apiClient, 'post');
    const signal = new AbortController().signal;
    try {
      await journeyEntriesFromPhotosApi.preview(7, {}, signal);
      expect(post.mock.calls[0]?.[2]).toMatchObject({ timeout: 30_000, signal });
    } finally {
      post.mockRestore();
    }
  });

  it('FE-API-JOURNEY-FROM-PHOTOS-001: posts the preview and the create of a journey', async () => {
    const sent: Array<{ path: string; body: unknown }> = [];
    const preview = { clusters: [], withoutCaptureTime: 0, maxGapMinutes: 180, maxDistanceKm: 20 };
    const created = { entries: [], skippedPhotoIds: [4] };
    server.use(
      http.post('/api/journeys/7/entries/from-photos/preview', async ({ request }) => {
        sent.push({ path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json(preview);
      }),
      http.post('/api/journeys/7/entries/from-photos', async ({ request }) => {
        sent.push({ path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json(created);
      })
    );
    expect(await journeyEntriesFromPhotosApi.preview(7, { lang: 'de' })).toEqual(preview);
    expect(await journeyEntriesFromPhotosApi.create(7, { groups: [{ photoIds: [4] }] })).toEqual(created);
    expect(sent).toEqual([
      { path: '/api/journeys/7/entries/from-photos/preview', body: { lang: 'de' } },
      { path: '/api/journeys/7/entries/from-photos', body: { groups: [{ photoIds: [4] }] } },
    ]);
  });
});
