/**
 * The endpoints an external MCP or OAuth client calls from its own origin, on the
 * real app with ALLOWED_ORIGINS set (#3497). The handlers answer for themselves: a
 * refusal here has to be theirs, never the CORS allowlist's 403.
 */
import { buildApp } from '../../src/bootstrap';
import { Addons } from '../../src/db/entities/Addons.entity';
import { updateRows } from '../helpers/factories/rows';
import { MikroORM } from '@mikro-orm/core';
import type { INestApplication } from '@nestjs/common';

import type { Application } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const ORIGIN = 'https://inspector.example';

let nestApp: INestApplication;
let app: Application;

beforeAll(async () => {
  // Read once, when the middleware is applied.
  vi.stubEnv('ALLOWED_ORIGINS', 'https://trek.example.com');
  nestApp = await buildApp();
  vi.unstubAllEnvs();
  app = nestApp.getHttpAdapter().getInstance();
  await updateRows(nestApp.get(MikroORM), Addons, { id: 'mcp' }, { enabled: true });
});

afterAll(async () => {
  await nestApp.close();
});

describe('external clients on another origin with ALLOWED_ORIGINS set', () => {
  it.each([
    ['get', '/.well-known/oauth-authorization-server', 200],
    ['get', '/.well-known/oauth-protected-resource/mcp', 200],
    ['post', '/oauth/register', 400],
    ['get', '/oauth/authorize', 400],
    ['post', '/oauth/token', 401],
    ['post', '/oauth/revoke', 400],
    ['get', '/oauth/userinfo', 401],
    ['post', '/mcp', 401],
    ['post', '/mcp/', 401],
    ['get', '/mcp/.well-known/oauth-protected-resource', 200],
  ] as const)('OAUTH-CORS-001: %s %s reaches its handler', async (method, path, status) => {
    const res = await request(app)[method](path).set('Origin', ORIGIN);
    expect(res.status).toBe(status);
    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('OAUTH-CORS-002: the session API still refuses that origin', async () => {
    const res = await request(app).get('/api/auth/me').set('Origin', ORIGIN);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'Not allowed by CORS' });
  });
});
