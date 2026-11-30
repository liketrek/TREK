import { ADDON_IDS } from '../../addons';
import {
  McpController,
  Tool,
  TOOL_ANNOTATIONS_DELETE,
  TOOL_ANNOTATIONS_READONLY,
  TOOL_ANNOTATIONS_WRITE,
  ok,
  type McpContext,
} from '../../nest-mcp';
import { addonGate } from '../addons/addon-gate';
import { AddonsService } from '../addons/addons.service';
import { JourneyCommentsService } from './journey-comments.service';
import { JourneySubscriptionsService } from './journey-subscriptions.service';
import { idSchema, journeyCommentCreateRequestSchema, journeyCommentHideRequestSchema } from '@trek/shared';

const journeyAddonOn = addonGate(ADDON_IDS.JOURNEY);

/**
 * The comments under a journey's entries and the addresses following its
 * share link (#1702, #1669), over the same services and checks as
 * `JourneySocialController`: the comments for everyone on the journey (writing
 * for everyone on it, hiding
 * for its editors, deleting for the author or an editor), the followers for
 * the journey's owner only, under the share scope like the link itself.
 */
@McpController()
export class JourneySocialMcp {
  constructor(
    private readonly comments: JourneyCommentsService,
    private readonly subscriptions: JourneySubscriptionsService,
    readonly addons: AddonsService,
  ) {}

  @Tool({
    name: 'list_journey_comments',
    description:
      'List the comments under the entries of a journey, oldest first: who wrote them (an account, or a reader of the share link who signed with a name), the entry they are under and their text. Hidden comments are listed only for an editor of the journey, marked hidden. can_moderate says whether the caller may hide and delete every comment.',
    inputSchema: { journeyId: idSchema },
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: journeyAddonOn,
    access: { group: 'journey', mode: 'read' },
  })
  async listJourneyComments({ journeyId }: { journeyId: number }, ctx: McpContext) {
    return ok(await this.comments.list(journeyId, ctx.userId));
  }

  @Tool({
    name: 'add_journey_comment',
    description:
      'Comment under an entry of a journey the caller is on, as plain text (at most 2000 characters, no markdown). The comment shows to everyone on the journey and, while the share link allows comments, to every reader of the link. Answers with the new comment.',
    inputSchema: {
      journeyId: idSchema,
      entryId: idSchema,
      body: journeyCommentCreateRequestSchema.shape.body,
    },
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: journeyAddonOn,
    access: { group: 'journey', mode: 'write' },
  })
  async addJourneyComment(
    { journeyId, entryId, body }: { journeyId: number; entryId: number; body: string },
    ctx: McpContext,
  ) {
    return ok({ comment: await this.comments.add(journeyId, entryId, ctx.userId, body) });
  }

  @Tool({
    name: 'set_journey_comment_hidden',
    description:
      'Hide a comment of a journey from everyone but its editors (hidden: true), or show it again (hidden: false). Editors of the journey only.',
    inputSchema: {
      journeyId: idSchema,
      commentId: idSchema,
      hidden: journeyCommentHideRequestSchema.shape.hidden,
    },
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: journeyAddonOn,
    access: { group: 'journey', mode: 'write' },
  })
  async setJourneyCommentHidden(
    { journeyId, commentId, hidden }: { journeyId: number; commentId: number; hidden: boolean },
    ctx: McpContext,
  ) {
    await this.comments.setHidden(journeyId, commentId, ctx.userId, hidden);
    return ok({ success: true });
  }

  @Tool({
    name: 'delete_journey_comment',
    description: 'Delete a comment of a journey. Its author, or an editor of the journey.',
    inputSchema: { journeyId: idSchema, commentId: idSchema },
    annotations: TOOL_ANNOTATIONS_DELETE,
    when: journeyAddonOn,
    access: { group: 'journey', mode: 'write' },
  })
  async deleteJourneyComment({ journeyId, commentId }: { journeyId: number; commentId: number }, ctx: McpContext) {
    await this.comments.remove(journeyId, commentId, ctx.userId);
    return ok({ success: true });
  }

  @Tool({
    name: 'list_journey_subscribers',
    description:
      "List the email addresses following a journey's public share link. Owner only. count is the confirmed addresses (the ones that get the daily mail), pending the ones still waiting for their confirmation.",
    inputSchema: { journeyId: idSchema },
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: journeyAddonOn,
    access: { group: 'journey', mode: 'share' },
  })
  async listJourneySubscribers({ journeyId }: { journeyId: number }, ctx: McpContext) {
    return ok(await this.subscriptions.listForOwner(journeyId, ctx.userId));
  }

  @Tool({
    name: 'remove_journey_subscriber',
    description: "Remove one email address from the followers of a journey's public share link. Owner only.",
    inputSchema: { journeyId: idSchema, subscriberId: idSchema },
    annotations: TOOL_ANNOTATIONS_DELETE,
    when: journeyAddonOn,
    access: { group: 'journey', mode: 'share' },
  })
  async removeJourneySubscriber(
    { journeyId, subscriberId }: { journeyId: number; subscriberId: number },
    ctx: McpContext,
  ) {
    await this.subscriptions.removeForOwner(journeyId, ctx.userId, subscriberId);
    return ok({ success: true });
  }
}
