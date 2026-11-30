import { JWT_SECRET } from '../../config';
import { parseDbTimestamp } from '../../db/types';

import bcrypt from 'bcryptjs';
import type { CookieOptions, Request, Response } from 'express';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * The pure half of a protected journey link (#2553): hashing and checking its
 * password, the proof a reader's browser keeps once it typed the right one,
 * the cookie that proof travels in, and whether the link ran out.
 *
 * Why a cookie: the shared page loads its photos through plain `<img>` tags,
 * which send no header of their own, so the proof has to ride along by itself.
 * It is scoped to the link's own API path, so it reaches the journey's routes
 * and its photo proxy and nothing else, and one browser can hold the proofs of
 * several links side by side.
 */

/** The unlock cookie. One name for every link; its path tells them apart. */
export const JOURNEY_UNLOCK_COOKIE = 'trek_journey_unlock';

/** The same bcrypt cost the account passwords take (auth.helpers.ts BCRYPT_COST). */
const SHARE_PASSWORD_BCRYPT_COST = 12;

/** How long a browser stays unlocked unless the link runs out first: 30 days. */
const UNLOCK_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/** The password's hash for the link row. Async, so a hash never blocks the event loop. */
export function hashSharePassword(password: string): Promise<string> {
  return bcrypt.hash(password, SHARE_PASSWORD_BCRYPT_COST);
}

/** Whether `password` is the one the link was given. */
export function checkSharePassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/**
 * What a browser that typed the right password holds: an HMAC over the token
 * and the link's password version, keyed with the server's session secret. It
 * carries nothing a reader could turn back into the password, it is useless for
 * any other link, and changing or removing the password (which raises the
 * version) invalidates it. Rotating the session secret does too, which only
 * means typing the password once more.
 */
export function unlockProof(token: string, passwordVersion: number): string {
  return createHmac('sha256', JWT_SECRET).update(`journey-unlock:${token}:${passwordVersion}`).digest('base64url');
}

/** Whether `proof` unlocks the link, compared in constant time. */
export function proofUnlocks(token: string, passwordVersion: number, proof: string | undefined): boolean {
  if (!proof) return false;
  const expected = Buffer.from(unlockProof(token, passwordVersion));
  const given = Buffer.from(proof);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Whether the link's expiry (stored DATETIME text) has passed at `now`. A link without one never runs out. */
export function shareLinkExpired(expiresAt: string | null | undefined, now: Date = new Date()): boolean {
  const at = parseDbTimestamp(expiresAt);
  return at !== null && at.getTime() <= now.getTime();
}

/** The proof the request's browser sends for this link, if any. */
export function unlockProofOf(req: Request): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const value = cookies?.[JOURNEY_UNLOCK_COOKIE];
  return typeof value === 'string' ? value : undefined;
}

/**
 * The cookie options for a link's proof: only this link's API path, never
 * readable from script, and kept no longer than the link lives.
 *
 * `Secure` follows the request alone. `req.secure` is true for HTTPS, and
 * behind a reverse proxy for an `X-Forwarded-Proto: https` the trust-proxy
 * setting lets through. A self-hoster reaching TREK over plain HTTP on the LAN
 * gets a cookie the browser keeps, instead of one it drops and a password
 * prompt that never goes away.
 */
export function unlockCookieOptions(
  token: string,
  req: Request,
  expiresAt: string | null,
  now: Date = new Date(),
): CookieOptions {
  const until = parseDbTimestamp(expiresAt);
  const maxAge = until ? Math.max(0, Math.min(UNLOCK_MAX_AGE_MS, until.getTime() - now.getTime())) : UNLOCK_MAX_AGE_MS;
  return {
    httpOnly: true,
    secure: req.secure === true,
    sameSite: 'lax',
    path: `/api/public/journey/${encodeURIComponent(token)}`,
    maxAge,
  };
}

/** A `Cache-Control` value with `public` turned into `private`; anything else stays as it is. */
export function privateCacheControl(value: number | string | readonly string[]): number | string | string[] {
  const toPrivate = (v: string) => v.replace(/\bpublic\b/gi, 'private');
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return toPrivate(value);
  return value.map(toPrivate);
}

/**
 * Keeps a protected link's photo out of shared caches. The photo proxies of
 * the memories domain answer `public, max-age=…`, which is right for an open
 * link, but a proxy or CDN between TREK and the reader would then hand a
 * protected link's photo to somebody who never typed the password. Every
 * `Cache-Control` the response is given from here on is made `private`, so
 * only the reader's own browser keeps it.
 */
export function keepCachesPrivate(res: Response): void {
  const setHeader = res.setHeader.bind(res);
  res.setHeader = ((name: string, value: number | string | readonly string[]) => {
    const isCacheControl = name.toLowerCase() === 'cache-control';
    return setHeader(name, isCacheControl ? privateCacheControl(value) : value);
  }) as Response['setHeader'];
}

/** Who is asking, as far as the view count needs to tell readers apart: their address and browser. */
export function viewerOf(req: Request): string {
  const agent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
  return `${req.ip ?? ''}|${agent}`;
}

/** A reader of one link as the view store keeps them: hashed, so nothing held in memory names them. */
export function viewKey(linkId: number, viewer: string): string {
  return createHash('sha256').update(`${linkId}|${viewer}`).digest('base64url');
}
