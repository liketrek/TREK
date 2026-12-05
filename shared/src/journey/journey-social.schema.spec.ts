import { journeyPublicResponseSchema } from './journey-public.schema';
import {
  JOURNEY_COMMENT_MAX_LENGTH,
  journeyCommentCreateRequestSchema,
  journeyCommentHideRequestSchema,
  journeyPublicCommentCreateRequestSchema,
  journeyPublicCommentSchema,
  journeyPublicSubscribeRequestSchema,
  journeyShareSubscribersResponseSchema,
  journeySubscriptionTokenRequestSchema,
} from './journey-social.schema';
import { journeyShareLinkRequestSchema } from './journey.schema';

import { describe, expect, it } from 'vitest';

describe('journey comments', () => {
  it('JSOCIAL-001: a comment is trimmed, never empty and at most 2000 characters', () => {
    expect(journeyCommentCreateRequestSchema.parse({ body: '  Lovely!  ' })).toEqual({ body: 'Lovely!' });
    expect(journeyCommentCreateRequestSchema.safeParse({ body: '   ' }).success).toBe(false);
    expect(journeyCommentCreateRequestSchema.safeParse({ body: 'x'.repeat(JOURNEY_COMMENT_MAX_LENGTH) }).success).toBe(
      true,
    );
    expect(
      journeyCommentCreateRequestSchema.safeParse({ body: 'x'.repeat(JOURNEY_COMMENT_MAX_LENGTH + 1) }).success,
    ).toBe(false);
    expect(journeyCommentHideRequestSchema.safeParse({ hidden: 1 }).success).toBe(false);
  });

  it('JSOCIAL-002: a guest signs with a name of at most 60 characters, and the honeypot is bounded', () => {
    const ok = journeyPublicCommentCreateRequestSchema.parse({ name: ' Ana ', body: 'Hi' });
    expect(ok).toEqual({ name: 'Ana', body: 'Hi' });
    expect(journeyPublicCommentCreateRequestSchema.safeParse({ name: '', body: 'Hi' }).success).toBe(false);
    expect(journeyPublicCommentCreateRequestSchema.safeParse({ name: 'x'.repeat(61), body: 'Hi' }).success).toBe(false);
    expect(
      journeyPublicCommentCreateRequestSchema.safeParse({ name: 'A', body: 'Hi', website: 'x'.repeat(201) }).success,
    ).toBe(false);
  });

  it('JSOCIAL-003: a public comment carries no account id or address', () => {
    const comment = { id: 1, entry_id: 2, author_name: 'Ana', is_guest: true, body: 'Hi', created_at: null };
    expect(journeyPublicCommentSchema.safeParse(comment).success).toBe(true);
    expect(journeyPublicCommentSchema.safeParse({ ...comment, user_id: 3 }).success).toBe(false);
  });
});

describe('following a journey link', () => {
  it('JSOCIAL-004: an address is trimmed and checked, the locale and the honeypot are bounded', () => {
    expect(journeyPublicSubscribeRequestSchema.parse({ email: ' ana@example.com ', locale: 'de' })).toEqual({
      email: 'ana@example.com',
      locale: 'de',
    });
    expect(journeyPublicSubscribeRequestSchema.safeParse({ email: 'not-an-address' }).success).toBe(false);
    expect(journeyPublicSubscribeRequestSchema.safeParse({ email: 'a@b.co', locale: 'x'.repeat(11) }).success).toBe(
      false,
    );
  });

  it('JSOCIAL-005: a mail token is between 16 and 128 characters', () => {
    expect(journeySubscriptionTokenRequestSchema.safeParse({ token: 'a'.repeat(16) }).success).toBe(true);
    expect(journeySubscriptionTokenRequestSchema.safeParse({ token: 'short' }).success).toBe(false);
    expect(journeySubscriptionTokenRequestSchema.safeParse({ token: 'a'.repeat(129) }).success).toBe(false);
  });

  it('JSOCIAL-006: the owner list counts confirmed and pending addresses', () => {
    const parsed = journeyShareSubscribersResponseSchema.parse({
      count: 1,
      pending: 0,
      subscribers: [
        {
          id: 1,
          email: 'ana@example.com',
          confirmed: true,
          created_at: '2026-11-30T10:00:00Z',
          confirmed_at: '2026-11-30T10:05:00Z',
          last_notified_at: null,
        },
      ],
    });
    expect(parsed.subscribers[0]?.confirmed).toBe(true);
  });

  it('JSOCIAL-007: the share link takes both switches as booleans only', () => {
    expect(journeyShareLinkRequestSchema.parse({ allow_comments: true, allow_subscriptions: false })).toMatchObject({
      allow_comments: true,
      allow_subscriptions: false,
    });
    expect(journeyShareLinkRequestSchema.safeParse({ allow_comments: 1 }).success).toBe(false);
  });

  it('JSOCIAL-008: the public payload may say what a reader can do, and nothing else there', () => {
    const base = {
      journey: {
        title: 'T',
        subtitle: null,
        cover_image: null,
        status: null,
        show_verdict: 1,
        show_mood: 1,
        show_weather: 1,
      },
      entries: [],
      gallery: [],
      stats: { entries: 0, photos: 0, places: 0 },
      cartoApiKey: '',
      permissions: { share_timeline: true, share_gallery: true, share_map: true, newest_first: false },
    };
    expect(journeyPublicResponseSchema.safeParse(base).success).toBe(true);
    expect(
      journeyPublicResponseSchema.safeParse({ ...base, interaction: { comments: true, subscribe: false } }).success,
    ).toBe(true);
    expect(
      journeyPublicResponseSchema.safeParse({ ...base, interaction: { comments: true, subscribe: false, x: 1 } })
        .success,
    ).toBe(false);
  });
});
