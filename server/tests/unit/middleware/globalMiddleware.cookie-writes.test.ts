/**
 * The cookie write origin check as the global middleware mounts it: a refusal
 * is a 403 with a code, each refused origin is logged once, and APP_URL lets a
 * proxy that rewrites the Host header keep working.
 */
import { applyGlobalMiddleware } from '../../../src/middleware/globalMiddleware';
import { httpConfig } from '../../../src/nest/app-config/tokens';

import express, { type Request, type Response } from 'express';
import request from 'supertest';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const log = vi.hoisted(() => ({
  LOG_LEVEL: 'error',
  logInfo: vi.fn(),
  logDebug: vi.fn(),
  logWarn: vi.fn(),
  logError: vi.fn(),
}));
vi.mock('../../../src/nest/audit/audit-log.logger', () => log);

const SESSION = 'trek_session=test-session';

/** An app with the global middleware applied while APP_URL has the given value. */
function app(appUrl?: string) {
  const a = express();
  // The middleware reads APP_URL once, when it is applied.
  const before = process.env.APP_URL;
  if (appUrl) process.env.APP_URL = appUrl;
  else delete process.env.APP_URL;
  try {
    applyGlobalMiddleware(a, { http: httpConfig() });
  } finally {
    if (before === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = before;
  }
  a.post('/api/write', (_req: Request, res: Response) => res.json({ ok: true }));
  return a;
}

function refusalWarnings(): string[] {
  return log.logWarn.mock.calls.map(([line]) => String(line)).filter((line) => line.startsWith('Refused a signed-in'));
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('cookie write origin check', () => {
  it('refuses a foreign origin with a coded 403 and logs each refused origin once', async () => {
    const a = app();
    const post = (origin: string) =>
      request(a).post('/api/write').set('Host', 'trek.example').set('Cookie', SESSION).set('Origin', origin).send({});

    const first = await post('https://attacker.example');
    await post('https://attacker.example');
    await post('https://other.example');

    expect(first.status).toBe(403);
    expect(first.body).toEqual({ error: 'Request origin is not allowed', code: 'ORIGIN_NOT_ALLOWED' });
    const warnings = refusalWarnings();
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toContain('https://attacker.example');
    expect(warnings[0]).toContain('APP_URL');
    expect(warnings[1]).toContain('https://other.example');
  });

  it('accepts the APP_URL origin when a proxy rewrites the Host header', async () => {
    const res = await request(app('https://trek.example.com'))
      .post('/api/write')
      .set('Host', 'trek:3000')
      .set('Cookie', SESSION)
      .set('Origin', 'https://trek.example.com')
      .send({});

    expect(res.status).toBe(200);
    expect(refusalWarnings()).toEqual([]);
  });

  it('accepts the page origin over https while the server itself is reached over http', async () => {
    const res = await request(app())
      .post('/api/write')
      .set('Host', 'trek.example')
      .set('Cookie', SESSION)
      .set('Origin', 'https://trek.example')
      .send({});

    expect(res.status).toBe(200);
  });
});
