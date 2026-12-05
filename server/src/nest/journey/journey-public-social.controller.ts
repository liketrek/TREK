import { ADDON_IDS } from '../../addons';
import { AddonGuard } from '../addons/addon.guard';
import { RequireAddon } from '../addons/require-addon.decorator';
import { Public } from '../auth-core/public.decorator';
import { RateLimitService } from '../common/rate-limit.service';
import { ResponseContract } from '../common/response-contract';
import { rowId } from '../common/row-id.pipe';
import { JourneyCommentsService } from './journey-comments.service';
import { JOURNEY_SHARE_CACHE_CONTROL, unlockProofOf } from './journey-share-access';
import {
  JourneyPublicCommentCreateDto,
  JourneyPublicSubscribeDto,
  JourneySubscriptionTokenDto,
} from './journey-social.dto';
import { JourneySubscriptionsService } from './journey-subscriptions.service';
import { Body, Controller, Get, Header, HttpCode, HttpException, Param, Post, Req, UseGuards } from '@nestjs/common';
import {
  journeyPublicCommentsResponseSchema,
  journeySubscriptionConfirmResponseSchema,
  successResponseSchema,
} from '@trek/shared';

import type { Request } from 'express';

/** Comments one address may leave on one link per window. */
const COMMENT_MAX = 10;
const COMMENT_WINDOW_MS = 10 * 60 * 1000;
/** Follow requests one address may send for one link per window (each one may send a mail). */
const SUBSCRIBE_MAX = 5;
const SUBSCRIBE_WINDOW_MS = 60 * 60 * 1000;
/** Mail-link tokens one address may try per window. */
const TOKEN_MAX = 30;
const TOKEN_WINDOW_MS = 15 * 60 * 1000;

const TOO_MANY = { error: 'Too many attempts. Please try again later.' };

/**
 * What a reader without an account may do on a shared journey besides
 * reading (#1702, #1669): read and leave comments, and follow the link by
 * email. Every route goes through the link's gate first (404 unknown, 410
 * expired, 401 locked), like the reads beside it, and only works while the
 * owner allows it.
 *
 * Bots are held off three ways: a limit per address and link on every write,
 * a field the page leaves empty (`website`) that a request filling it in is
 * answered as if it went through, and the length limits of the contract.
 */
@Public('share-token validated: a reader of the shared journey has no account')
@UseGuards(AddonGuard)
@RequireAddon(ADDON_IDS.JOURNEY, 'Journey')
@Controller('api/public/journey')
export class JourneyPublicSocialController {
  constructor(
    private readonly comments: JourneyCommentsService,
    private readonly subscriptions: JourneySubscriptionsService,
    private readonly rl: RateLimitService,
  ) {}

  @Get(':token/comments')
  @Header('Cache-Control', JOURNEY_SHARE_CACHE_CONTROL)
  @ResponseContract(journeyPublicCommentsResponseSchema)
  listComments(@Param('token') token: string, @Req() req: Request) {
    return this.comments.listPublic(token, unlockProofOf(req));
  }

  @Post(':token/entries/:entryId/comments')
  @HttpCode(200)
  @ResponseContract(successResponseSchema)
  async addComment(
    @Param('token') token: string,
    @Param('entryId', rowId('Not found')) entryId: number,
    @Body() body: JourneyPublicCommentCreateDto,
    @Req() req: Request,
  ) {
    await this.limit('journey_comment', `${req.ip || 'unknown'}|${token}`, COMMENT_MAX, COMMENT_WINDOW_MS);
    if (!body.website) {
      await this.comments.addPublic(token, unlockProofOf(req), entryId, body.name, body.body);
    }
    return { success: true as const };
  }

  @Post(':token/subscribe')
  @HttpCode(200)
  @ResponseContract(successResponseSchema)
  async subscribe(@Param('token') token: string, @Body() body: JourneyPublicSubscribeDto, @Req() req: Request) {
    await this.limit('journey_subscribe', `${req.ip || 'unknown'}|${token}`, SUBSCRIBE_MAX, SUBSCRIBE_WINDOW_MS);
    if (!body.website) {
      await this.subscriptions.subscribe(token, unlockProofOf(req), body.email, body.locale);
    }
    return { success: true as const };
  }

  private async limit(bucket: string, key: string, max: number, windowMs: number): Promise<void> {
    if (!(await this.rl.check(bucket, key, max, windowMs, Date.now()))) throw new HttpException(TOO_MANY, 429);
  }
}

/**
 * The two links in a follower's mails (#1669). They open pages of the app,
 * which post the token here, so a mail scanner fetching a link changes
 * nothing. Confirming answers the journey to show; unsubscribing answers the
 * same for a token that is already gone.
 */
@Public('mail-token validated: the follower of a shared journey has no account')
@UseGuards(AddonGuard)
@RequireAddon(ADDON_IDS.JOURNEY, 'Journey')
@Controller('api/public/journey-subscriptions')
export class JourneySubscriptionLinksController {
  constructor(
    private readonly subscriptions: JourneySubscriptionsService,
    private readonly rl: RateLimitService,
  ) {}

  @Post('confirm')
  @HttpCode(200)
  @ResponseContract(journeySubscriptionConfirmResponseSchema)
  async confirm(@Body() body: JourneySubscriptionTokenDto, @Req() req: Request) {
    await this.limit(req);
    return this.subscriptions.confirm(body.token);
  }

  @Post('unsubscribe')
  @HttpCode(200)
  @ResponseContract(successResponseSchema)
  async unsubscribe(@Body() body: JourneySubscriptionTokenDto, @Req() req: Request) {
    await this.limit(req);
    await this.subscriptions.unsubscribe(body.token);
    return { success: true as const };
  }

  private async limit(req: Request): Promise<void> {
    const allowed = await this.rl.check(
      'journey_follow_link',
      req.ip || 'unknown',
      TOKEN_MAX,
      TOKEN_WINDOW_MS,
      Date.now(),
    );
    if (!allowed) throw new HttpException(TOO_MANY, 429);
  }
}
