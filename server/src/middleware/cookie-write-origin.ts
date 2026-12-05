import { isSameHostOrigin } from '../nest/common/same-origin';

import type { Request, RequestHandler } from 'express';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const ORIGIN_HEADER = /^https?:\/\/[^\s,\\/?#@%]+$/i;

function httpOrigin(value: string | undefined): URL | null {
  const url = value && URL.parse(value);
  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:')) return null;
  return url.username || url.password ? null : url;
}

function sourceOrigin(headers: Request['headers']): URL | null {
  // A supplied Origin is authoritative, even when it is opaque or malformed.
  const { origin, referer } = headers;
  if (origin === undefined) return httpOrigin(referer);
  return ORIGIN_HEADER.test(origin) ? httpOrigin(origin) : null;
}

function hasBrowserContext(headers: Request['headers']): boolean {
  return ['origin', 'referer', 'sec-fetch-site', 'sec-fetch-mode', 'sec-fetch-dest'].some(
    (name) => headers[name] !== undefined,
  );
}

/** Checks the initiator of an API write before processing a session cookie. */
export function requireCookieWriteOrigin(
  allowedOrigins: readonly string[],
  appUrl: string | undefined,
): RequestHandler {
  const publicOrigin = httpOrigin(appUrl)?.origin;
  return (req, res, next) => {
    const cookies = req.cookies as Record<string, unknown> | undefined;
    if (SAFE_METHODS.has(req.method) || !cookies?.trek_session || !hasBrowserContext(req.headers)) return next();

    // URLSession and scripts can send a session cookie explicitly without
    // browser headers. Browser writes must have a trusted Origin or Referer.
    const source = sourceOrigin(req.headers);
    if (
      source &&
      (allowedOrigins.includes(source.origin) ||
        source.origin === publicOrigin ||
        (source.protocol === req.protocol + ':' && isSameHostOrigin(source.origin, req.headers.host)))
    ) {
      return next();
    }

    res.status(403).json({ error: 'Request origin is not allowed' });
  };
}
