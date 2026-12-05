import { ADDON_IDS } from '../../addons';
import type { User } from '../../types';
import { AddonGuard } from '../addons/addon.guard';
import { RequireAddon } from '../addons/require-addon.decorator';
import { CurrentUser } from '../auth-core/current-user.decorator';
import { JwtAuthGuard } from '../auth-core/jwt-auth.guard';
import { ResponseContract } from '../common/response-contract';
import { rowId } from '../common/row-id.pipe';
import { JourneyCommentsService } from './journey-comments.service';
import { JourneyCommentCreateDto, JourneyCommentHideDto } from './journey-social.dto';
import { JourneySubscriptionsService } from './journey-subscriptions.service';
import { Body, Controller, Delete, Get, Headers, Param, Patch, Post, UseGuards } from '@nestjs/common';
import {
  journeyCommentCreateResponseSchema,
  journeyCommentsResponseSchema,
  journeyShareSubscribersResponseSchema,
  successResponseSchema,
} from '@trek/shared';

/**
 * The social side of a journey for the people on it (#1702, #1669): the
 * comments under its entries, and the addresses that follow its share link
 * (owner only). The services hold every check: a journey the caller is not on
 * is a 404, a comment that is not theirs to hide or delete a 403. A change to
 * a comment pings the journey's other tabs; the asking one leaves itself out
 * through `X-Socket-Id`.
 */
@Controller('api/journeys')
@UseGuards(AddonGuard, JwtAuthGuard)
@RequireAddon(ADDON_IDS.JOURNEY, 'Journey')
export class JourneySocialController {
  constructor(
    private readonly comments: JourneyCommentsService,
    private readonly subscriptions: JourneySubscriptionsService,
  ) {}

  @Get(':id/comments')
  @ResponseContract(journeyCommentsResponseSchema)
  listComments(@CurrentUser() user: User, @Param('id', rowId('Journey not found')) id: number) {
    return this.comments.list(id, user.id);
  }

  @Post(':id/entries/:entryId/comments')
  @ResponseContract(journeyCommentCreateResponseSchema)
  async addComment(
    @CurrentUser() user: User,
    @Param('id', rowId('Journey not found')) id: number,
    @Param('entryId', rowId('Entry not found')) entryId: number,
    @Body() body: JourneyCommentCreateDto,
    @Headers('x-socket-id') socketId?: string,
  ) {
    return { comment: await this.comments.add(id, entryId, user.id, body.body, socketId) };
  }

  @Patch(':id/comments/:commentId')
  @ResponseContract(successResponseSchema)
  async hideComment(
    @CurrentUser() user: User,
    @Param('id', rowId('Journey not found')) id: number,
    @Param('commentId', rowId('Comment not found')) commentId: number,
    @Body() body: JourneyCommentHideDto,
    @Headers('x-socket-id') socketId?: string,
  ) {
    await this.comments.setHidden(id, commentId, user.id, body.hidden, socketId);
    return { success: true as const };
  }

  @Delete(':id/comments/:commentId')
  @ResponseContract(successResponseSchema)
  async deleteComment(
    @CurrentUser() user: User,
    @Param('id', rowId('Journey not found')) id: number,
    @Param('commentId', rowId('Comment not found')) commentId: number,
    @Headers('x-socket-id') socketId?: string,
  ) {
    await this.comments.remove(id, commentId, user.id, socketId);
    return { success: true as const };
  }

  @Get(':id/share-link/subscribers')
  @ResponseContract(journeyShareSubscribersResponseSchema)
  listSubscribers(@CurrentUser() user: User, @Param('id', rowId('Not allowed', 403)) id: number) {
    return this.subscriptions.listForOwner(id, user.id);
  }

  @Delete(':id/share-link/subscribers/:subscriberId')
  @ResponseContract(successResponseSchema)
  async removeSubscriber(
    @CurrentUser() user: User,
    @Param('id', rowId('Not allowed', 403)) id: number,
    @Param('subscriberId', rowId('Subscriber not found')) subscriberId: number,
  ) {
    await this.subscriptions.removeForOwner(id, user.id, subscriberId);
    return { success: true as const };
  }
}
