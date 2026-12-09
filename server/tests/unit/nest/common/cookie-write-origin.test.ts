import { refusedCookieWriteSource, trustedWriteOrigins } from '../../../../src/nest/common/same-origin';

import type { IncomingHttpHeaders } from 'node:http';
import { describe, expect, it } from 'vitest';

const trusted = trustedWriteOrigins(['https://trusted.example/'], 'https://public.example/path');

function check({
  headers = {},
  method = 'POST',
  signedIn = true,
}: {
  headers?: IncomingHttpHeaders;
  method?: string;
  signedIn?: boolean;
}): string | null {
  return refusedCookieWriteSource(
    { method, headers: { host: 'trek.example', ...headers }, hasSessionCookie: signedIn },
    trusted,
  );
}

describe('cookie write origin policy', () => {
  it('reduces the trusted list to origins and skips entries that are not http(s) URLs', () => {
    expect([...trustedWriteOrigins(['https://a.example/', 'a.example', 'ftp://b.example'], undefined)]).toEqual([
      'https://a.example',
    ]);
  });

  it.each([
    { origin: 'https://trek.example' },
    { origin: 'https://trusted.example' },
    { origin: 'https://public.example' },
    { referer: 'https://trek.example/trips/123' },
    { origin: 'https://trek.example:443' },
    // TLS usually ends at a proxy, so the server cannot know the page's scheme.
    { origin: 'http://trek.example' },
  ])('allows trusted browser sources: %o', (headers) => {
    expect(check({ headers })).toBeNull();
  });

  it.each([
    { origin: 'https://external.example' },
    { origin: 'https://trek.example:8443' },
    { origin: 'https://trek.example/trips' },
    { origin: 'null', referer: 'https://trek.example/trips' },
    { origin: 'https://external.example', 'x-forwarded-host': 'external.example' },
    { 'sec-fetch-site': 'cross-site' },
    { referer: 'https://external.example' },
    { referer: 'https://user:pass@trek.example/' },
  ])('refuses unauthorised or unverifiable browser sources: %o', (headers) => {
    expect(check({ headers })).not.toBeNull();
  });

  it('names the refused source for the log', () => {
    expect(check({ headers: { origin: 'https://external.example' } })).toBe('https://external.example');
    expect(check({ headers: { referer: 'https://external.example/page' } })).toBe('https://external.example');
    expect(check({ headers: { 'sec-fetch-site': 'cross-site' } })).toBe('(none)');
  });

  it.each(['application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', 'Text/Plain;charset=UTF-8'])(
    'treats a form media type as a browser write even without Origin or Fetch Metadata: %s',
    (contentType) => {
      expect(check({ headers: { 'content-type': contentType } })).toBe('(none)');
    },
  );

  it('lets originless native cookie writes reach the API', () => {
    expect(check({ method: 'PUT', headers: { 'content-type': 'application/json' } })).toBeNull();
  });

  it('leaves read requests and writes without a session cookie to their regular authentication', () => {
    const headers = { origin: 'https://external.example', authorization: 'Bearer test-token' };
    expect(check({ method: 'GET', headers })).toBeNull();
    expect(check({ method: 'OPTIONS', headers })).toBeNull();
    expect(check({ signedIn: false, headers })).toBeNull();
    expect(check({ signedIn: false, headers: { 'content-type': 'application/x-www-form-urlencoded' } })).toBeNull();
  });
});
