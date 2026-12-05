import {
  journeyCommentCreateRequestSchema,
  journeyCommentHideRequestSchema,
  journeyPublicCommentCreateRequestSchema,
  journeyPublicSubscribeRequestSchema,
  journeySubscriptionTokenRequestSchema,
} from '@trek/shared';

import { createZodDto } from 'nestjs-zod';

/**
 * The bodies of the journey's social routes (#1702, #1669): comments in the
 * app and through the share link, following a link by email, and the token a
 * follower's mail link carries. All new routes, so the pipe answers every
 * bad body with its own 400; there is nothing older to keep answering.
 */
export class JourneyCommentCreateDto extends createZodDto(journeyCommentCreateRequestSchema) {}
export class JourneyCommentHideDto extends createZodDto(journeyCommentHideRequestSchema) {}
export class JourneyPublicCommentCreateDto extends createZodDto(journeyPublicCommentCreateRequestSchema) {}
export class JourneyPublicSubscribeDto extends createZodDto(journeyPublicSubscribeRequestSchema) {}
export class JourneySubscriptionTokenDto extends createZodDto(journeySubscriptionTokenRequestSchema) {}
