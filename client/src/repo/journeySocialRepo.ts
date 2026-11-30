import {
  journeyCommentCreateResponseSchema,
  journeyCommentsResponseSchema,
  journeyPublicCommentsResponseSchema,
  journeyShareSubscribersResponseSchema,
  journeySubscriptionConfirmResponseSchema,
  type JourneyComment,
  type JourneyCommentsResponse,
  type JourneyPublicCommentCreateRequest,
  type JourneyPublicCommentsResponse,
  type JourneyPublicSubscribeRequest,
  type JourneyShareSubscribersResponse,
  type JourneySubscriptionConfirmResponse,
} from '@trek/shared';
import { journeySocialApi } from '../api/journeySocial';
import { requireOnline } from './onlineOnly';

/**
 * The social side of a journey (#1702, #1669), online only on purpose like the
 * journey itself: comments are a conversation, read when the journey is open
 * and written while the server can pass them on, and the share link is a page
 * on the network anyway. Answers are parsed against the shared contract.
 */
export const journeySocialRepo = {
  async comments(journeyId: number, signal?: AbortSignal): Promise<JourneyCommentsResponse> {
    requireOnline();
    return journeyCommentsResponseSchema.parse(await journeySocialApi.comments(journeyId, signal));
  },

  async addComment(journeyId: number, entryId: number, body: string): Promise<JourneyComment> {
    requireOnline();
    return journeyCommentCreateResponseSchema.parse(await journeySocialApi.addComment(journeyId, entryId, body))
      .comment;
  },

  async setCommentHidden(journeyId: number, commentId: number, hidden: boolean): Promise<void> {
    requireOnline();
    await journeySocialApi.setCommentHidden(journeyId, commentId, hidden);
  },

  async deleteComment(journeyId: number, commentId: number): Promise<void> {
    requireOnline();
    await journeySocialApi.deleteComment(journeyId, commentId);
  },

  async subscribers(journeyId: number, signal?: AbortSignal): Promise<JourneyShareSubscribersResponse> {
    requireOnline();
    return journeyShareSubscribersResponseSchema.parse(await journeySocialApi.subscribers(journeyId, signal));
  },

  async removeSubscriber(journeyId: number, subscriberId: number): Promise<void> {
    requireOnline();
    await journeySocialApi.removeSubscriber(journeyId, subscriberId);
  },

  async publicComments(token: string, signal?: AbortSignal): Promise<JourneyPublicCommentsResponse> {
    return journeyPublicCommentsResponseSchema.parse(await journeySocialApi.publicComments(token, signal));
  },

  async recordPublicView(token: string): Promise<void> {
    try {
      await journeySocialApi.recordPublicView(token);
    } catch {
      // The owner’s view count is best effort and does not prevent opening the journey.
    }
  },

  async unlockPublicJourney(token: string, password: string): Promise<void> {
    await journeySocialApi.unlockPublicJourney(token, password);
  },

  async addPublicComment(token: string, entryId: number, body: JourneyPublicCommentCreateRequest): Promise<void> {
    await journeySocialApi.addPublicComment(token, entryId, body);
  },

  async subscribe(token: string, body: JourneyPublicSubscribeRequest): Promise<void> {
    await journeySocialApi.subscribe(token, body);
  },

  async confirmSubscription(mailToken: string): Promise<JourneySubscriptionConfirmResponse> {
    return journeySubscriptionConfirmResponseSchema.parse(await journeySocialApi.confirmSubscription(mailToken));
  },

  async unsubscribe(mailToken: string): Promise<void> {
    await journeySocialApi.unsubscribe(mailToken);
  },
};
