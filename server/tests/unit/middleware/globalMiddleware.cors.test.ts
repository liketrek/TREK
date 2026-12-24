import { applyGlobalMiddleware } from '../../../src/middleware/globalMiddleware';
import { httpConfig } from '../../../src/nest/app-config/tokens';
import { isSameHostOrigin } from '../../../src/nest/common/same-origin';

import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { describe, it, expect } from 'vitest';

/**
 * An app with ALLOWED_ORIGINS set, and the error mapping TrekExceptionFilter
 * applies to a plain error (statusCode, else 500).
 */
function appWithAllowlist(corsOrigins: string[] | null) {
  const app = express();
  // The middleware reads ALLOWED_ORIGINS once, when it is applied.
  const before = process.env.ALLOWED_ORIGINS;
  if (corsOrigins) process.env.ALLOWED_ORIGINS = corsOrigins.join(',');
  else delete process.env.ALLOWED_ORIGINS;
  try {
    applyGlobalMiddleware(app, { http: httpConfig() });
  } finally {
    if (before === undefined) delete process.env.ALLOWED_ORIGINS;
    else process.env.ALLOWED_ORIGINS = before;
  }
  app.post('/api/auth/login', (_req, res) => res.json({ ok: true }));
  app.get('/api/auth/me', (_req, res) => res.json({ ok: true }));
  const answered = ['/.well-known/*path', '/mcp/.well-known/*path', '/oauth/*path', '/mcp', '/api/oauth/*path'];
  app.all(answered, (_req, res) => res.json({ ok: true }));
  app.all('/plugin-frame/:pluginId/*path', (_req, res) => res.type('text/css').send('body{}'));
  app.use((err: { statusCode?: number; message?: string }, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.statusCode || 500;
    res.status(status).json({ error: status < 500 ? err.message : 'Internal server error' });
  });
  return app;
}

describe('CORS with ALLOWED_ORIGINS set (#2543)', () => {
  const app = appWithAllowlist(['https://trek.example.com']);

  it('lets a request through whose Origin is the host it was sent to', async () => {
    // The instance reached under another name than the one in ALLOWED_ORIGINS
    // (its LAN address, http instead of https): the login POST carries the page's
    // own Origin, and refusing it answered the login form with a 500.
    const res = await request(app)
      .post('/api/auth/login')
      .set('Host', '192.168.1.20:30080')
      .set('Origin', 'http://192.168.1.20:30080')
      .send({});
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('http://192.168.1.20:30080');
  });

  it('still lets the listed origin through, with credentials', async () => {
    const res = await request(app).post('/api/auth/login').set('Origin', 'https://trek.example.com').send({});
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('https://trek.example.com');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('still lets a request without Origin through', async () => {
    const res = await request(app).post('/api/auth/login').send({});
    expect(res.status).toBe(200);
  });

  it('refuses a foreign origin with a 403 that names the cause, not a 500', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Host', 'trek.example.com')
      .set('Origin', 'https://evil.example')
      .send({});
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'Not allowed by CORS' });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('refuses Origin: null', async () => {
    const res = await request(app).post('/api/auth/login').set('Origin', 'null').send({});
    expect(res.status).toBe(403);
    const read = await request(app).get('/api/auth/me').set('Origin', 'null');
    expect(read.status).toBe(403);
  });
});

describe('CORS for the sandboxed plugin frame with ALLOWED_ORIGINS set (#3341)', () => {
  const app = appWithAllowlist(['https://trek.example.com']);

  it("serves the frame's own files to its opaque origin, without credentials", async () => {
    // The frame is sandboxed without allow-same-origin, so its <link>/<script>
    // loads of ./style.css and ./app.js arrive with Origin: null.
    const files = await Promise.all(
      ['style.css', 'app.js', 'assets/index.js'].map((file) =>
        request(app).get(`/plugin-frame/visa-manager/${file}`).set('Origin', 'null'),
      ),
    );
    for (const res of files) {
      expect(res.status).toBe(200);
      expect(res.headers['access-control-allow-origin']).toBe('*');
      expect(res.headers['access-control-allow-credentials']).toBeUndefined();
    }
    const head = await request(app).head('/plugin-frame/visa-manager/style.css').set('Origin', 'null');
    expect(head.status).toBe(200);
  });

  it('never echoes a credentialed origin on a frame file', async () => {
    const res = await request(app).get('/plugin-frame/visa-manager/style.css').set('Origin', 'https://evil.example');
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('keeps refusing anything but a read of the frame files', async () => {
    const res = await request(app).post('/plugin-frame/visa-manager/style.css').set('Origin', 'null').send({});
    expect(res.status).toBe(403);
  });

  it('does not open a path that only starts like the frame route', async () => {
    const res = await request(app).get('/plugin-frame-x/visa-manager/style.css').set('Origin', 'null');
    expect(res.status).toBe(403);
  });
});

const EXTERNAL_CLIENT_CALLS = [
  ['get', '/.well-known/oauth-authorization-server'],
  ['get', '/.well-known/oauth-protected-resource/mcp'],
  ['post', '/oauth/register'],
  ['get', '/oauth/authorize'],
  ['post', '/oauth/token'],
  ['post', '/oauth/revoke'],
  ['get', '/oauth/userinfo'],
  ['post', '/mcp'],
  ['post', '/mcp/'],
  ['get', '/mcp/.well-known/oauth-protected-resource'],
] as const;

describe('CORS for external MCP and OAuth clients with ALLOWED_ORIGINS set (#3497)', () => {
  const app = appWithAllowlist(['https://trek.example.com']);

  it.each(EXTERNAL_CLIENT_CALLS)('answers %s %s to any origin, without credentials', async (method, path) => {
    const res = await request(app)[method](path).set('Origin', 'https://inspector.example');
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
    expect(res.headers['access-control-expose-headers']).toContain('Mcp-Session-Id');
  });

  it.each(EXTERNAL_CLIENT_CALLS)('passes the preflight for %s %s', async (method, path) => {
    const res = await request(app)
      .options(path)
      .set('Origin', 'https://inspector.example')
      .set('Access-Control-Request-Method', method.toUpperCase())
      .set('Access-Control-Request-Headers', 'authorization,content-type');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
    expect(res.headers['access-control-allow-headers']).toBe('authorization,content-type');
  });

  it('keeps the allowlist on the consent routes and on paths that only look alike', async () => {
    const paths = ['/api/oauth/authorize', '/oauth/consent', '/oauth/token/x', '/oauth/tokens'];
    const answers = await Promise.all(
      paths.map((path) => request(app).get(path).set('Origin', 'https://inspector.example')),
    );
    expect(answers.map((res) => res.status)).toEqual([403, 403, 403, 403]);
  });
});

describe('CORS without ALLOWED_ORIGINS', () => {
  it('passes everything through as before (the test env is not production)', async () => {
    const res = await request(appWithAllowlist(null))
      .post('/api/auth/login')
      .set('Origin', 'https://anything.example')
      .send({});
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('https://anything.example');
  });
});

describe('isSameHostOrigin', () => {
  it('matches host and port', () => {
    expect(isSameHostOrigin('http://192.168.1.20:30080', '192.168.1.20:30080')).toBe(true);
    expect(isSameHostOrigin('https://trek.example.com', 'trek.example.com')).toBe(true);
    expect(isSameHostOrigin('https://Trek.Example.com', 'TREK.example.com')).toBe(true);
  });

  it("drops the default port of the Origin's scheme from the Host", () => {
    expect(isSameHostOrigin('https://trek.example.com', 'trek.example.com:443')).toBe(true);
    expect(isSameHostOrigin('http://trek.example.com', 'trek.example.com:80')).toBe(true);
  });

  it('does not match another host or another port', () => {
    expect(isSameHostOrigin('https://evil.example', 'trek.example.com')).toBe(false);
    expect(isSameHostOrigin('http://192.168.1.20:3000', '192.168.1.20:30080')).toBe(false);
    expect(isSameHostOrigin('https://trek.example.com.evil.example', 'trek.example.com')).toBe(false);
  });

  it('refuses anything that is not an http(s) origin or a plain host', () => {
    expect(isSameHostOrigin('null', 'trek.example.com')).toBe(false);
    expect(isSameHostOrigin(undefined, 'trek.example.com')).toBe(false);
    expect(isSameHostOrigin('https://trek.example.com', undefined)).toBe(false);
    expect(isSameHostOrigin('file://trek.example.com', 'trek.example.com')).toBe(false);
    expect(isSameHostOrigin('https://evil.example', 'x@evil.example')).toBe(false);
    expect(isSameHostOrigin('https://evil.example', 'evil.example/path')).toBe(false);
  });
});
