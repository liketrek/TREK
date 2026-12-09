import type { IncomingHttpHeaders } from 'node:http';

/**
 * Whether a browser `Origin` names the very host the request was sent to.
 *
 * `ALLOWED_ORIGINS` exists to let OTHER origins in. A request whose Origin is the
 * instance's own host is not cross-origin at all, yet a browser still attaches the
 * header to every POST and to every WebSocket upgrade. Checking only the list
 * turned an ordinary login into a refusal as soon as the list and the address in
 * the address bar differed in any way (another hostname, the LAN IP, http against
 * https), which is #2543.
 *
 * The comparison is against the `Host` header only. The browser sets it from the
 * URL it was asked to load, and a page on another site cannot choose it, so a
 * foreign Origin never matches. `X-Forwarded-Host` is deliberately not consulted:
 * that one is client-controlled unless a proxy overwrites it.
 *
 * The scheme is compared through the host normalisation only (a default port on
 * the Host header is dropped for the Origin's own scheme), not for equality: TLS
 * usually ends at a reverse proxy, so the server itself cannot tell which scheme
 * the page was loaded over.
 */
export function isSameHostOrigin(origin: string | undefined, hostHeader: string | undefined): boolean {
  if (!origin || !hostHeader) return false;
  const host = hostHeader.trim();
  // A Host is a hostname with an optional port, nothing that a URL parser would
  // read as userinfo, a path or a query.
  if (!host || /[\s/\\@?#]/.test(host)) return false;
  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return false; // `null` and anything else that is not a URL
  }
  if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') return false;
  try {
    const requestHost = new URL(`${originUrl.protocol}//${host}`).host;
    return requestHost !== '' && requestHost === originUrl.host;
  } catch {
    return false;
  }
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const FORM_CONTENT_TYPES = new Set(['application/x-www-form-urlencoded', 'multipart/form-data', 'text/plain']);
const BROWSER_HEADERS = ['origin', 'referer', 'sec-fetch-site', 'sec-fetch-mode', 'sec-fetch-dest', 'sec-fetch-user'];
const ORIGIN_HEADER = /^https?:\/\/[^\s,\\/?#@%]+$/i;

function httpOrigin(value: string | undefined): URL | null {
  const url = value ? URL.parse(value) : null;
  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:')) return null;
  return url.username || url.password ? null : url;
}

/**
 * The origins a cookie write may come from besides the instance's own host:
 * every `ALLOWED_ORIGINS` entry and the origin of `APP_URL`. Entries are
 * reduced to their origin, so a trailing slash or a path does not matter.
 */
export function trustedWriteOrigins(allowedOrigins: readonly string[], appUrl: string | undefined): Set<string> {
  const origins = new Set<string>();
  for (const entry of [...allowedOrigins, appUrl]) {
    const origin = httpOrigin(entry)?.origin;
    if (origin) origins.add(origin);
  }
  return origins;
}

interface CookieWrite {
  method: string;
  headers: IncomingHttpHeaders;
  hasSessionCookie: boolean;
}

function hasBrowserContext(headers: IncomingHttpHeaders): boolean {
  // The three media types a plain HTML form can send count as a browser even
  // without any Origin or Fetch Metadata header, which older browsers omit.
  const contentType = headers['content-type']?.split(';', 1)[0]?.trim().toLowerCase();
  if (contentType && FORM_CONTENT_TYPES.has(contentType)) return true;
  return BROWSER_HEADERS.some((name) => headers[name] !== undefined);
}

/**
 * Decides whether a state-changing request that carries the session cookie
 * came from a page TREK trusts. Returns null when it may go on, otherwise the
 * source it came from (for the log line).
 *
 * The session cookie is SameSite=Lax, which keeps it off cross-site requests
 * but not off requests from a sibling origin on the same site, and CORS only
 * hides the response of a simple form post, it never stops the write. So a
 * browser write needs an Origin (or, when the browser sent none, a Referer)
 * that is the host the request was sent to, `APP_URL` or an `ALLOWED_ORIGINS`
 * entry. The host comparison ignores the scheme like {@link isSameHostOrigin},
 * because TLS usually ends at a reverse proxy.
 *
 * Reads, requests without the session cookie (bearer tokens, MCP, webhooks)
 * and native clients that send the cookie without any browser header are left
 * to their regular authentication.
 */
export function refusedCookieWriteSource(write: CookieWrite, trustedOrigins: ReadonlySet<string>): string | null {
  const { method, headers, hasSessionCookie } = write;
  if (SAFE_METHODS.has(method) || !hasSessionCookie || !hasBrowserContext(headers)) return null;

  // A supplied Origin is authoritative, even when it is opaque or malformed.
  const { origin, referer } = headers;
  let source = httpOrigin(referer);
  if (origin !== undefined) source = ORIGIN_HEADER.test(origin) ? httpOrigin(origin) : null;

  if (source && (trustedOrigins.has(source.origin) || isSameHostOrigin(source.origin, headers.host))) return null;
  return (source?.origin ?? origin ?? '(none)').slice(0, 200);
}
