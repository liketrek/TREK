/**
 * The pure half of a protected journey link (#2553) and the store behind its
 * view count: the password hash, the unlock proof and its cookie, the expiry,
 * and who was seen today.
 */
import {
  checkSharePassword,
  hashSharePassword,
  JOURNEY_UNLOCK_COOKIE,
  preventSharePhotoCaching,
  proofUnlocks,
  shareLinkExpired,
  unlockCookieOptions,
  unlockProof,
  unlockProofOf,
  viewerOf,
  viewKey,
} from '../../../../src/nest/journey/journey-share-access';
import { InMemoryJourneyShareViewStore } from '../../../../src/nest/journey/journey-share-views.store';

import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

const BASE = { cookies: {}, headers: { 'user-agent': 'Firefox' }, ip: '203.0.113.9', secure: false };
const req = (over: Record<string, unknown> = {}) => ({ ...BASE, ...over }) as unknown as Request;

describe('the share password', () => {
  it('JSHAREACC-001: hashes with bcrypt at the account cost and checks against the hash', async () => {
    const hash = await hashSharePassword('open sesame');
    expect(hash).toMatch(/^\$2[aby]\$12\$/);
    expect(await checkSharePassword('open sesame', hash)).toBe(true);
    expect(await checkSharePassword('open sesame!', hash)).toBe(false);
  });

  it('checks the entire password when it has more than 72 UTF-8 bytes', async () => {
    const prefix = '旅'.repeat(24);
    const hash = await hashSharePassword(`${prefix}a`);
    expect(await checkSharePassword(`${prefix}a`, hash)).toBe(true);
    expect(await checkSharePassword(`${prefix}b`, hash)).toBe(false);
  });
});

describe('the unlock proof', () => {
  it('JSHAREACC-002: is tied to the token and the password version', () => {
    const proof = unlockProof('tok', 1);
    expect(proof).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(unlockProof('tok', 1)).toBe(proof);
    expect(unlockProof('tok', 2)).not.toBe(proof);
    expect(unlockProof('other', 1)).not.toBe(proof);
  });

  it('JSHAREACC-003: unlocks only with the exact proof', () => {
    const proof = unlockProof('tok', 3);
    expect(proofUnlocks('tok', 3, proof)).toBe(true);
    expect(proofUnlocks('tok', 4, proof)).toBe(false);
    expect(proofUnlocks('tok', 3, `${proof}x`)).toBe(false);
    expect(proofUnlocks('tok', 3, '')).toBe(false);
    expect(proofUnlocks('tok', 3, undefined)).toBe(false);
  });

  it('JSHAREACC-004: is read from the link cookie only when it is a string', () => {
    expect(unlockProofOf(req({ cookies: { [JOURNEY_UNLOCK_COOKIE]: 'p' } }))).toBe('p');
    expect(unlockProofOf(req({ cookies: { [JOURNEY_UNLOCK_COOKIE]: ['p'] } }))).toBeUndefined();
    expect(unlockProofOf(req({ cookies: undefined }))).toBeUndefined();
  });
});

describe('the unlock cookie', () => {
  const now = new Date('2026-11-30T12:00:00Z');

  it('JSHAREACC-005: is scoped to the link, http-only, and Secure only over HTTPS', () => {
    expect(unlockCookieOptions('tok', req(), null, now)).toEqual({
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/api/public/journey/tok',
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });
    expect(unlockCookieOptions('tok', req({ secure: true }), null, now).secure).toBe(true);
  });

  it('JSHAREACC-006: lives no longer than the link', () => {
    expect(unlockCookieOptions('tok', req(), '2026-11-30 13:00:00', now).maxAge).toBe(60 * 60 * 1000);
    expect(unlockCookieOptions('tok', req(), '2099-01-01 00:00:00', now).maxAge).toBe(30 * 24 * 60 * 60 * 1000);
    expect(unlockCookieOptions('tok', req(), '2020-01-01 00:00:00', now).maxAge).toBe(0);
  });
});

describe('the expiry', () => {
  const now = new Date('2026-11-30T12:00:00Z');

  it('JSHAREACC-007: a link without one never runs out, one with one runs out at it', () => {
    expect(shareLinkExpired(null, now)).toBe(false);
    expect(shareLinkExpired(undefined, now)).toBe(false);
    expect(shareLinkExpired('2026-11-30 12:00:01', now)).toBe(false);
    expect(shareLinkExpired('2026-11-30 12:00:00', now)).toBe(true);
    expect(shareLinkExpired('2026-11-29 00:00:00', now)).toBe(true);
    // Text that reads as no date never locks a link away.
    expect(shareLinkExpired('garbage', now)).toBe(false);
  });
});

describe('the reader behind a view', () => {
  it('JSHAREACC-008: is their address and browser, hashed per link', () => {
    expect(viewerOf(req())).toBe('203.0.113.9|Firefox');
    expect(viewerOf(req({ headers: {}, ip: undefined }))).toBe('|');
    const key = viewKey(1, viewerOf(req()));
    expect(key).not.toContain('203.0.113.9');
    expect(viewKey(1, viewerOf(req()))).toBe(key);
    expect(viewKey(2, viewerOf(req()))).not.toBe(key);
  });
});

describe('InMemoryJourneyShareViewStore', () => {
  it('JSHAREACC-009: sees a reader once a UTC day', async () => {
    const store = new InMemoryJourneyShareViewStore();
    const morning = new Date('2026-11-30T08:00:00Z');
    expect(await store.firstToday('a', morning)).toBe(true);
    expect(await store.firstToday('a', new Date('2026-11-30T23:59:59Z'))).toBe(false);
    expect(await store.firstToday('b', morning)).toBe(true);
    expect(await store.firstToday('a', new Date('2026-12-01T00:00:00Z'))).toBe(true);
    // The new day dropped yesterday's readers.
    expect(store.size()).toBe(1);
  });

  it('JSHAREACC-010: starts the day over past its cap instead of growing without end', async () => {
    const store = new InMemoryJourneyShareViewStore(2);
    const day = new Date('2026-11-30T08:00:00Z');
    await store.firstToday('a', day);
    await store.firstToday('b', day);
    expect(await store.firstToday('c', day)).toBe(true);
    expect(store.size()).toBe(1);
    expect(await store.firstToday('a', day)).toBe(true);
  });
});

describe('public Journey photo caching', () => {
  it('JSHAREACC-011: sets the cache policy even when the stream sends none', () => {
    const setHeader = vi.fn();
    preventSharePhotoCaching({ setHeader } as unknown as Response);
    expect(setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
  });

  it('JSHAREACC-012: rewrites every Cache-Control the response is given afterwards, and only that header', () => {
    const headers: Record<string, unknown> = {};
    const res = {
      setHeader(name: string, value: unknown) {
        headers[name] = value;
        return res;
      },
    } as unknown as Response;
    preventSharePhotoCaching(res);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('cache-control', 'public, max-age=3600');
    res.setHeader('Content-Type', 'image/public');
    expect(headers).toEqual({
      'Cache-Control': 'private, no-store',
      'cache-control': 'private, no-store',
      'Content-Type': 'image/public',
    });
  });
});
