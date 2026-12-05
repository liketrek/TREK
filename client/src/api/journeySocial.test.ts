// FE-API-JOURNEY-SOCIAL-001
//
// #1702, #1669: every call pins its method and path and hands back what the server answered.
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../../tests/helpers/msw/server';
import { journeySocialApi } from './journeySocial';

describe('journeySocialApi', () => {
  it('FE-API-JOURNEY-SOCIAL-001: calls the comment, follower and link routes', async () => {
    const seen: string[] = [];
    const record =
      (body: JsonBodyType) =>
      ({ request }: { request: Request }) => {
        seen.push(`${request.method} ${new URL(request.url).pathname}`);
        return HttpResponse.json(body);
      };
    const ok = { success: true };
    server.use(
      http.get('/api/journeys/7/comments', record({ comments: [], can_moderate: false })),
      http.post('/api/journeys/7/entries/2/comments', record({ comment: { id: 1 } })),
      http.patch('/api/journeys/7/comments/1', record(ok)),
      http.delete('/api/journeys/7/comments/1', record(ok)),
      http.get('/api/journeys/7/share-link/subscribers', record({ count: 0, pending: 0, subscribers: [] })),
      http.delete('/api/journeys/7/share-link/subscribers/4', record(ok)),
      http.get('/api/public/journey/:token/comments', record({ comments: [] })),
      http.post('/api/public/journey/:token/entries/2/comments', record(ok)),
      http.post('/api/public/journey/:token/subscribe', record(ok)),
      http.post('/api/public/journey-subscriptions/confirm', record({ title: 'Azores', link: 'tok' })),
      http.post('/api/public/journey-subscriptions/unsubscribe', record(ok))
    );

    expect(await journeySocialApi.comments(7)).toEqual({ comments: [], can_moderate: false });
    expect(await journeySocialApi.addComment(7, 2, 'Hi')).toEqual({ comment: { id: 1 } });
    expect(await journeySocialApi.setCommentHidden(7, 1, true)).toEqual(ok);
    expect(await journeySocialApi.deleteComment(7, 1)).toEqual(ok);
    expect(await journeySocialApi.subscribers(7)).toEqual({ count: 0, pending: 0, subscribers: [] });
    expect(await journeySocialApi.removeSubscriber(7, 4)).toEqual(ok);
    expect(await journeySocialApi.publicComments('a/b')).toEqual({ comments: [] });
    expect(await journeySocialApi.addPublicComment('tok', 2, { name: 'Bo', body: 'Hi' })).toEqual(ok);
    expect(await journeySocialApi.subscribe('tok', { email: 'bo@example.com' })).toEqual(ok);
    expect(await journeySocialApi.confirmSubscription('c')).toEqual({ title: 'Azores', link: 'tok' });
    expect(await journeySocialApi.unsubscribe('u')).toEqual(ok);
    expect(seen).toContain('GET /api/public/journey/a%2Fb/comments');
    expect(seen).toHaveLength(11);
  });
});
