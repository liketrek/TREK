import type {
  JourneyCommentCreateResponse,
  JourneyCommentsResponse,
  JourneyPublicCommentCreateRequest,
  JourneyPublicCommentsResponse,
  JourneyPublicSubscribeRequest,
  JourneyShareSubscribersResponse,
  JourneySubscriptionConfirmResponse,
} from '@trek/shared';
import apiClient from './client';

const pub = (token: string) => `/public/journey/${encodeURIComponent(token)}`;

/**
 * The social side of a journey (#1702, #1669): its comments for the people on
 * it, the followers of its share link for its owner, and what a reader of the
 * link may do besides reading (comment, follow by email, confirm and stop
 * following from the mail's links).
 */
export const journeySocialApi = {
  comments: (journeyId: number, signal?: AbortSignal): Promise<JourneyCommentsResponse> =>
    apiClient.get(`/journeys/${journeyId}/comments`, { signal }).then((r) => r.data),
  addComment: (journeyId: number, entryId: number, body: string): Promise<JourneyCommentCreateResponse> =>
    apiClient.post(`/journeys/${journeyId}/entries/${entryId}/comments`, { body }).then((r) => r.data),
  setCommentHidden: (journeyId: number, commentId: number, hidden: boolean): Promise<{ success: true }> =>
    apiClient.patch(`/journeys/${journeyId}/comments/${commentId}`, { hidden }).then((r) => r.data),
  deleteComment: (journeyId: number, commentId: number): Promise<{ success: true }> =>
    apiClient.delete(`/journeys/${journeyId}/comments/${commentId}`).then((r) => r.data),

  subscribers: (journeyId: number, signal?: AbortSignal): Promise<JourneyShareSubscribersResponse> =>
    apiClient.get(`/journeys/${journeyId}/share-link/subscribers`, { signal }).then((r) => r.data),
  removeSubscriber: (journeyId: number, subscriberId: number): Promise<{ success: true }> =>
    apiClient.delete(`/journeys/${journeyId}/share-link/subscribers/${subscriberId}`).then((r) => r.data),

  publicComments: (token: string, signal?: AbortSignal): Promise<JourneyPublicCommentsResponse> =>
    apiClient.get(`${pub(token)}/comments`, { signal }).then((r) => r.data),
  recordPublicView: (token: string): Promise<{ success: true }> =>
    apiClient.post(`${pub(token)}/view`).then((r) => r.data),
  unlockPublicJourney: (token: string, password: string): Promise<{ success: true }> =>
    apiClient.post(`${pub(token)}/unlock`, { password }).then((r) => r.data),
  addPublicComment: (
    token: string,
    entryId: number,
    body: JourneyPublicCommentCreateRequest
  ): Promise<{ success: true }> =>
    apiClient.post(`${pub(token)}/entries/${entryId}/comments`, body).then((r) => r.data),
  subscribe: (token: string, body: JourneyPublicSubscribeRequest): Promise<{ success: true }> =>
    apiClient.post(`${pub(token)}/subscribe`, body).then((r) => r.data),
  confirmSubscription: (mailToken: string): Promise<JourneySubscriptionConfirmResponse> =>
    apiClient.post('/public/journey-subscriptions/confirm', { token: mailToken }).then((r) => r.data),
  unsubscribe: (mailToken: string): Promise<{ success: true }> =>
    apiClient.post('/public/journey-subscriptions/unsubscribe', { token: mailToken }).then((r) => r.data),
};
