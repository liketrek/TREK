import { idSchema } from '../common/primitives.schema';

import { z } from 'zod';

/**
 * The social side of a journey (#1702, #1669): comments under its entries and
 * the readers who follow its share link by email.
 *
 * Comments are plain text everywhere: no markdown, no HTML, the client renders
 * them as text and the server never interprets them. People on the journey
 * comment in the app; a reader without an account only through the share link,
 * and only while its owner allows it (`allow_comments`).
 *
 * Following a link takes an email address and nothing else. The address waits
 * for its confirmation (double opt-in) before it gets anything, and every mail
 * carries the link that removes it again.
 */

/** The longest comment, in characters. */
export const JOURNEY_COMMENT_MAX_LENGTH = 2000;

/** The longest name a reader without an account signs a comment with. */
export const JOURNEY_GUEST_NAME_MAX_LENGTH = 60;

/** A comment's text: trimmed, never empty, at most 2000 characters. */
export const journeyCommentBodySchema = z.string().trim().min(1).max(JOURNEY_COMMENT_MAX_LENGTH);

/**
 * The field a form leaves empty for people and a bot fills in. Bounded so it
 * cannot carry a payload; a request that fills it is answered as if it went
 * through and changes nothing.
 */
const honeypotSchema = z.string().max(200).optional();

// ── Comments in the app ────────────────────────────────────────────────────

/** POST /api/journeys/:id/entries/:entryId/comments */
export const journeyCommentCreateRequestSchema = z.object({ body: journeyCommentBodySchema });
export type JourneyCommentCreateRequest = z.infer<typeof journeyCommentCreateRequestSchema>;

/** PATCH /api/journeys/:id/comments/:commentId: hide a comment from everyone but the journey's editors, or show it again. */
export const journeyCommentHideRequestSchema = z.object({ hidden: z.boolean() });
export type JourneyCommentHideRequest = z.infer<typeof journeyCommentHideRequestSchema>;

/** A comment as the people on the journey see it. */
export const journeyCommentSchema = z.object({
  id: idSchema,
  entry_id: idSchema,
  /** The account that wrote it; null for a reader without one and for an account that was deleted since. */
  user_id: idSchema.nullable(),
  /** The account's name, or the name a reader signed with; null once the account is gone. */
  author_name: z.string().nullable(),
  avatar_url: z.string().nullable(),
  /** Written through the share link by a reader without an account. */
  is_guest: z.boolean(),
  body: z.string(),
  /** Hidden by an editor: only the journey's editors still see it. */
  hidden: z.boolean(),
  /** ISO, UTC. */
  created_at: z.string().nullable(),
  /** The caller wrote it, so the caller may delete it. */
  own: z.boolean(),
});
export type JourneyComment = z.infer<typeof journeyCommentSchema>;

/** GET /api/journeys/:id/comments */
export const journeyCommentsResponseSchema = z.object({
  comments: z.array(journeyCommentSchema),
  /** The caller may hide and delete every comment (an editor of the journey). */
  can_moderate: z.boolean(),
});
export type JourneyCommentsResponse = z.infer<typeof journeyCommentsResponseSchema>;

/** POST /api/journeys/:id/entries/:entryId/comments */
export const journeyCommentCreateResponseSchema = z.object({ comment: journeyCommentSchema });
export type JourneyCommentCreateResponse = z.infer<typeof journeyCommentCreateResponseSchema>;

// ── Comments through the share link ────────────────────────────────────────

/** A comment on the public page: the name and the text, never an account id or an address. */
export const journeyPublicCommentSchema = z.strictObject({
  id: idSchema,
  entry_id: idSchema,
  author_name: z.string().nullable(),
  is_guest: z.boolean(),
  body: z.string(),
  created_at: z.string().nullable(),
});
export type JourneyPublicComment = z.infer<typeof journeyPublicCommentSchema>;

/** GET /api/public/journey/:token/comments */
export const journeyPublicCommentsResponseSchema = z.strictObject({
  comments: z.array(journeyPublicCommentSchema),
});
export type JourneyPublicCommentsResponse = z.infer<typeof journeyPublicCommentsResponseSchema>;

/** POST /api/public/journey/:token/entries/:entryId/comments */
export const journeyPublicCommentCreateRequestSchema = z.object({
  name: z.string().trim().min(1).max(JOURNEY_GUEST_NAME_MAX_LENGTH),
  body: journeyCommentBodySchema,
  website: honeypotSchema,
});
export type JourneyPublicCommentCreateRequest = z.infer<typeof journeyPublicCommentCreateRequestSchema>;

// ── Following a link by email ──────────────────────────────────────────────

/** POST /api/public/journey/:token/subscribe */
export const journeyPublicSubscribeRequestSchema = z.object({
  email: z.string().trim().max(254).pipe(z.email()),
  /** The language the reader reads the page in, for the mails they get. */
  locale: z.string().max(10).optional(),
  website: honeypotSchema,
});
export type JourneyPublicSubscribeRequest = z.infer<typeof journeyPublicSubscribeRequestSchema>;

/** POST /api/public/journey-subscriptions/confirm and /unsubscribe: the token from the mail's link. */
export const journeySubscriptionTokenRequestSchema = z.object({ token: z.string().min(16).max(128) });
export type JourneySubscriptionTokenRequest = z.infer<typeof journeySubscriptionTokenRequestSchema>;

/** POST /api/public/journey-subscriptions/confirm: what the confirmation page shows and links back to. */
export const journeySubscriptionConfirmResponseSchema = z.object({
  /** The journey's title. */
  title: z.string(),
  /** The share token, so the page can open the journey. */
  link: z.string(),
});
export type JourneySubscriptionConfirmResponse = z.infer<typeof journeySubscriptionConfirmResponseSchema>;

/** One address following the link, as its owner sees it. */
export const journeyShareSubscriberSchema = z.object({
  id: idSchema,
  email: z.string(),
  /** The address confirmed; until then it gets nothing. */
  confirmed: z.boolean(),
  created_at: z.string().nullable(),
  confirmed_at: z.string().nullable(),
  last_notified_at: z.string().nullable(),
});
export type JourneyShareSubscriber = z.infer<typeof journeyShareSubscriberSchema>;

/** GET /api/journeys/:id/share-link/subscribers */
export const journeyShareSubscribersResponseSchema = z.object({
  /** Confirmed addresses, the ones that get mail. */
  count: z.number(),
  /** Addresses still waiting for their confirmation. */
  pending: z.number(),
  subscribers: z.array(journeyShareSubscriberSchema),
});
export type JourneyShareSubscribersResponse = z.infer<typeof journeyShareSubscribersResponseSchema>;
