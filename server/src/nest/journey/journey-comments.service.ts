import { JourneyEntries } from '../../db/entities/JourneyEntries.entity';
import { JourneyEntryComments } from '../../db/entities/JourneyEntryComments.entity';
import { Journeys } from '../../db/entities/Journeys.entity';
import type { JourneyEntriesRepository } from '../../db/repositories/JourneyEntries.repository';
import type { JourneyEntryCommentsRepository } from '../../db/repositories/JourneyEntryComments.repository';
import type { JourneysRepository } from '../../db/repositories/Journeys.repository';
import type { JourneyEntry } from '../../types';
import { UserLookupService } from '../auth-core/user-lookup.service';
import { DomainError } from '../common/domain-error';
import { NotificationsService } from '../notifications/notifications.service';
import { entryLabel, isPublicEntry, toJourneyComment, toPublicComment } from './journey-comments.helpers';
import { JourneyDomainService } from './journey-domain.service';
import { JourneyShareService } from './journey-share.service';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';
import type { JourneyComment, JourneyCommentsResponse, JourneyPublicCommentsResponse } from '@trek/shared';

type CommentChange = 'added' | 'hidden' | 'shown' | 'deleted';

/** Who a new comment comes from: an account on the journey, or a reader of the link signing with a name. */
type CommentAuthor = { kind: 'user'; userId: number } | { kind: 'guest'; name: string };

/**
 * Comments under a journey's entries (#1702).
 *
 * Everyone on the journey reads and writes them (`canAccessJourney`); a
 * comment is deleted by whoever wrote it or by an editor, and only an editor
 * hides one, which takes it out of sight of everyone but the editors. A
 * reader without an account comments through the share link while its owner
 * allows it (`allow_comments`), signing with a name; such a comment shows to
 * everyone with the link at once, and the editors hide or delete it like any
 * other. Every change pings the journey's people (`journey:entry:commented`),
 * content-free, since who sees a hidden comment depends on who reads. The
 * journey's owner hears about a new comment from somebody else
 * (`journey_comment`).
 *
 * Text only: a comment is stored and sent as typed, and every surface shows it
 * as text, never as markdown or HTML.
 */
@Injectable()
export class JourneyCommentsService {
  constructor(
    private readonly journey: JourneyDomainService,
    private readonly share: JourneyShareService,
    private readonly notifications: NotificationsService,
    private readonly users: UserLookupService,
    @InjectRepository(JourneyEntryComments) private readonly commentsRepo: JourneyEntryCommentsRepository,
    @InjectRepository(JourneyEntries) private readonly entriesRepo: JourneyEntriesRepository,
    @InjectRepository(Journeys) private readonly journeysRepo: JourneysRepository,
  ) {}

  /** The journey's comments as `userId` may see them: the hidden ones only for an editor. */
  async list(journeyId: number, userId: number): Promise<JourneyCommentsResponse> {
    await this.requireAccess(journeyId, userId);
    const canModerate = await this.journey.canEdit(journeyId, userId);
    const rows = await this.commentsRepo.listForJourney(journeyId, canModerate);
    return { comments: rows.map((row) => toJourneyComment(row, userId)), can_moderate: canModerate };
  }

  /** `userId` comments under an entry of a journey they are on. */
  async add(journeyId: number, entryId: number, userId: number, body: string, sid?: string): Promise<JourneyComment> {
    const journey = await this.requireAccess(journeyId, userId);
    const entry = await this.entriesRepo.findById(entryId);
    if (!entry || entry.journey_id !== journeyId || entry.type === 'skeleton') {
      throw new DomainError(404, 'Entry not found');
    }
    const id = await this.commentsRepo.insertComment({
      entry_id: entryId,
      journey_id: journeyId,
      user_id: userId,
      guest_name: null,
      body,
    });
    await this.announce(journeyId, entryId, id, 'added', sid);
    await this.notifyOwner(journey.user_id, journey.title, entry, { kind: 'user', userId }).catch(() => {});
    const row = await this.commentsRepo.findWithAuthor(id);
    if (!row) throw new DomainError(404, 'Comment not found');
    return toJourneyComment(row, userId);
  }

  /** An editor hides a comment from everyone but the editors, or shows it again. */
  async setHidden(journeyId: number, commentId: number, userId: number, hidden: boolean, sid?: string): Promise<void> {
    await this.requireAccess(journeyId, userId);
    const comment = await this.requireComment(journeyId, commentId);
    if (!(await this.journey.canEdit(journeyId, userId))) throw new DomainError(403, 'Not allowed');
    if ((comment.hidden === 1) === hidden) return;
    await this.commentsRepo.setHidden(commentId, hidden);
    await this.announce(journeyId, comment.entry_id, commentId, hidden ? 'hidden' : 'shown', sid);
  }

  /** Its author or an editor deletes a comment. */
  async remove(journeyId: number, commentId: number, userId: number, sid?: string): Promise<void> {
    await this.requireAccess(journeyId, userId);
    const comment = await this.requireComment(journeyId, commentId);
    const own = comment.user_id !== null && comment.user_id === userId;
    if (!own && !(await this.journey.canEdit(journeyId, userId))) throw new DomainError(403, 'Not allowed');
    await this.commentsRepo.deleteById(commentId);
    await this.announce(journeyId, comment.entry_id, commentId, 'deleted', sid);
  }

  /**
   * The comments a share link shows: none while the link does not allow
   * comments or does not share the timeline they sit under. `proof` is the
   * unlock cookie a protected link asks for, as for every public route.
   */
  async listPublic(token: string, proof: string | undefined): Promise<JourneyPublicCommentsResponse> {
    const link = await this.share.assertPublicAccess(token, proof);
    if (!link.allow_comments || !link.share_timeline) return { comments: [] };
    const rows = await this.commentsRepo.listPublicForJourney(link.journey_id);
    return { comments: rows.map(toPublicComment) };
  }

  /**
   * A reader of the share link comments under an entry it shows, signing with
   * a name. Refused while the link does not allow comments (403) and for an
   * entry the link does not show (404).
   */
  async addPublic(
    token: string,
    proof: string | undefined,
    entryId: number,
    name: string,
    body: string,
  ): Promise<void> {
    const link = await this.share.assertPublicAccess(token, proof);
    if (!link.allow_comments || !link.share_timeline) {
      throw new DomainError(403, 'Comments are closed on this link');
    }
    const entry = await this.entriesRepo.findById(entryId);
    if (!entry || entry.journey_id !== link.journey_id || !isPublicEntry(entry)) {
      throw new DomainError(404, 'Not found');
    }
    const id = await this.commentsRepo.insertComment({
      entry_id: entryId,
      journey_id: link.journey_id,
      user_id: null,
      guest_name: name,
      body,
    });
    await this.announce(link.journey_id, entryId, id, 'added');
    const journey = await this.journeysRepo.findById(link.journey_id);
    if (journey) await this.notifyOwner(journey.user_id, journey.title, entry, { kind: 'guest', name }).catch(() => {});
  }

  private async requireAccess(journeyId: number, userId: number) {
    const journey = await this.journey.canAccessJourney(journeyId, userId);
    if (!journey) throw new DomainError(404, 'Journey not found');
    return journey;
  }

  private async requireComment(journeyId: number, commentId: number) {
    const comment = await this.commentsRepo.findRef(commentId);
    if (!comment || comment.journey_id !== journeyId) throw new DomainError(404, 'Comment not found');
    return comment;
  }

  private announce(journeyId: number, entryId: number, commentId: number, change: CommentChange, sid?: string) {
    return this.journey.broadcastJourneyEvent(
      journeyId,
      'journey:entry:commented',
      { entryId, commentId, change },
      sid,
    );
  }

  /**
   * Tells the journey's owner about a new comment, unless they wrote it.
   * Fire and forget like the invites: a notification that fails never undoes
   * the comment.
   *
   * @txStandalone a notification, independent of the write it reports.
   */
  private async notifyOwner(ownerId: number, title: string, entry: JourneyEntry, author: CommentAuthor) {
    if (author.kind === 'user' && author.userId === ownerId) return;
    const actorId = author.kind === 'user' ? author.userId : null;
    const actor =
      author.kind === 'user' ? ((await this.users.usernameAndEmail(author.userId))?.username ?? '') : author.name;
    this.notifications
      .send({
        event: 'journey_comment',
        actorId,
        scope: 'user',
        targetId: ownerId,
        params: { actor, journey: title, journeyId: String(entry.journey_id), entry: entryLabel(entry) },
      })
      .catch(() => {});
  }
}
