import { requireCookieWriteOrigin } from '../../../src/middleware/cookie-write-origin';
import { withSameOrigin } from '../../helpers/auth';

import cookieParser from 'cookie-parser';
import express, { type Request, type Response } from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

const checkOrigin = requireCookieWriteOrigin(['https://trusted.example'], 'https://public.example/path');

function check({
  headers = {},
  method = 'POST',
  protocol = 'https',
  signedIn = true,
}: {
  headers?: Request['headers'];
  method?: string;
  protocol?: string;
  signedIn?: boolean;
}) {
  const request = {
    method,
    protocol,
    headers: { host: 'trek.example', ...headers },
    cookies: signedIn ? { trek_session: 'test-session' } : {},
  } as Request;
  const status = vi.fn();
  const response = { status, json: vi.fn() } as unknown as Response;
  status.mockReturnValue(response);
  const next = vi.fn();

  checkOrigin(request, response, next);

  return { next, status };
}

describe('cookie write origin policy', () => {
  it.each([
    { origin: 'https://trek.example' },
    { origin: 'https://trusted.example' },
    { origin: 'https://public.example' },
    { referer: 'https://trek.example/trips/123' },
    { origin: 'https://trek.example:443' },
    { origin: 'https://trek.example', 'content-type': 'multipart/form-data; boundary=example' },
  ])('allows trusted browser sources: %o', (headers) => {
    const { next, status } = check({ headers });
    expect(next).toHaveBeenCalledOnce();
    expect(status).not.toHaveBeenCalled();
  });

  it.each([
    { origin: 'https://external.example' },
    { origin: 'https://trek.example:8443' },
    { origin: 'http://trek.example' },
    { origin: 'https://trek.example/trips' },
    { origin: 'null', referer: 'https://trek.example/trips' },
    { origin: 'https://external.example', 'x-forwarded-host': 'external.example' },
    { 'sec-fetch-site': 'cross-site' },
    { 'content-type': 'application/x-www-form-urlencoded' },
    { 'content-type': 'multipart/form-data; boundary=example' },
    { 'content-type': 'Text/Plain; charset=UTF-8' },
    { referer: 'https://external.example' },
  ])('refuses unauthorised or unverifiable browser sources: %o', (headers) => {
    const { next, status } = check({ headers });
    expect(next).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(403);
  });

  it('lets a same-origin multipart form reach its handler', async () => {
    const app = express();
    app.use(cookieParser());
    app.use('/api', requireCookieWriteOrigin([], undefined));
    app.post('/api/form', (_req, res) => res.sendStatus(204));

    await request(app)
      .post('/api/form')
      .set('Cookie', 'trek_session=test-session')
      .use(withSameOrigin)
      .field('example', 'fixture')
      .expect(204);
  });

  it('lets originless native cookie writes reach the API', () => {
    const { next } = check({ method: 'PUT', headers: { 'content-type': 'application/json' } });
    expect(next).toHaveBeenCalledOnce();
  });

  it('leaves read requests and writes without a session cookie to their regular authentication', () => {
    const headers = { origin: 'https://external.example', authorization: 'Bearer test-token' };
    expect(check({ method: 'GET', headers }).next).toHaveBeenCalledOnce();
    expect(check({ method: 'OPTIONS', headers }).next).toHaveBeenCalledOnce();
    expect(check({ signedIn: false, headers }).next).toHaveBeenCalledOnce();
    expect(
      check({ signedIn: false, headers: { 'content-type': 'application/x-www-form-urlencoded' } }).next,
    ).toHaveBeenCalledOnce();
  });
});
