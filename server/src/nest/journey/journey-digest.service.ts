import { ADDON_IDS } from '../../addons';
import { JourneyEntries } from '../../db/entities/JourneyEntries.entity';
import { JourneyShareSubscribers } from '../../db/entities/JourneyShareSubscribers.entity';
import { JourneyShareTokens } from '../../db/entities/JourneyShareTokens.entity';
import { Journeys } from '../../db/entities/Journeys.entity';
import { JOURNEY_PENDING_DIGEST_ENTRIES } from '../../db/json-columns';
import type { JourneyEntriesRepository, JourneyEntryToAnnounce } from '../../db/repositories/JourneyEntries.repository';
import type { JourneyShareSubscribersRepository } from '../../db/repositories/JourneyShareSubscribers.repository';
import type { JourneyShareTokensRepository } from '../../db/repositories/JourneyShareTokens.repository';
import type { JourneysRepository } from '../../db/repositories/Journeys.repository';
import { dbNow } from '../../db/types';
import { forEachInOrder } from '../../utils/for-each-in-order';
import { decodeJson, encodeJson } from '../../utils/json-column';
import { AddonsService } from '../addons/addons.service';
import { logError } from '../audit/audit-log.logger';
import { UnitOfWork } from '../database/unit-of-work';
import { MailerService } from '../notifications/mailer/mailer.service';
import { NotificationsService } from '../notifications/notifications.service';
import { shareLinkExpired } from './journey-share-access';
import { digestMail, unsubscribeUrl } from './journey-subscription-mail';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';

/** A follower gets at most one digest in this long, whenever the job happens to run. */
const DIGEST_MIN_GAP_MS = 20 * 60 * 60 * 1000;

/** How long an address may wait for its confirmation before it is forgotten. */
const UNCONFIRMED_KEEP_MS = 7 * 24 * 60 * 60 * 1000;

function entryBatches(ids: number[]): number[][] {
  const size = 500;
  return Array.from({ length: Math.ceil(ids.length / size) }, (_, index) =>
    ids.slice(index * size, (index + 1) * size),
  );
}

/** What one run of the digest did. */
export interface JourneyDigestResult {
  journeys: number;
  notified: number;
  mailed: number;
  purged: number;
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Queues mail per confirmed follower as new entries are announced to the journey. */
@Injectable()
export class JourneyDigestService {
  constructor(
    private readonly addons: AddonsService,
    private readonly notifications: NotificationsService,
    private readonly mailer: MailerService,
    private readonly uow: UnitOfWork,
    @InjectRepository(JourneyEntries) private readonly entriesRepo: JourneyEntriesRepository,
    @InjectRepository(Journeys) private readonly journeysRepo: JourneysRepository,
    @InjectRepository(JourneyShareTokens) private readonly linksRepo: JourneyShareTokensRepository,
    @InjectRepository(JourneyShareSubscribers) private readonly subscribersRepo: JourneyShareSubscribersRepository,
  ) {}

  /** @txIndependent Pending mail and in-app announcements are recorded before sending. */
  async run(now: Date = new Date()): Promise<JourneyDigestResult> {
    const result: JourneyDigestResult = { journeys: 0, notified: 0, mailed: 0, purged: 0 };
    if (!(await this.addons.isAddonEnabled(ADDON_IDS.JOURNEY))) return result;
    result.purged = await this.subscribersRepo.purgeUnconfirmed(dbNow(new Date(now.getTime() - UNCONFIRMED_KEEP_MS)));
    const journeyIds = await this.entriesRepo.listJourneysToAnnounce();
    await forEachInOrder(journeyIds, async (journeyId) => {
      try {
        result.notified += await this.announce(journeyId, now);
        result.journeys += 1;
      } catch (err) {
        logError(`[journey-digest] journey ${journeyId}: ${message(err)}`);
      }
    });
    if (await this.mailer.isSmtpConfigured()) {
      result.mailed = await this.sendPending(now);
    }
    return result;
  }

  private async announce(journeyId: number, now: Date): Promise<number> {
    const batch = await this.uow.transactional(async () => {
      const entries = await this.entriesRepo.listToAnnounce(journeyId);
      const journey = await this.journeysRepo.findById(journeyId);
      if (entries.length === 0 || !journey) return null;
      const ids = entries.map((entry) => entry.id);
      await this.queueForFollowers(journeyId, ids, now);
      await forEachInOrder(entryBatches(ids), (chunk) => this.entriesRepo.markAnnounced(chunk));
      return { title: journey.title, entries };
    });
    return batch ? this.notifyPeople(journeyId, batch.title, batch.entries) : 0;
  }

  private async queueForFollowers(journeyId: number, ids: number[], now: Date): Promise<void> {
    const link = await this.deliveryLink(journeyId, now);
    if (!link) return;
    const followers = await this.subscribersRepo.listForLink(link.id);
    await forEachInOrder(followers, async (follower) => {
      if (follower.confirmed_at === null) return;
      const kept = decodeJson(JOURNEY_PENDING_DIGEST_ENTRIES, follower.pending_digest_entries, String(follower.id));
      await this.subscribersRepo.setPendingDigest(
        follower.id,
        encodeJson(JOURNEY_PENDING_DIGEST_ENTRIES, [...kept, ...ids]),
      );
    });
  }

  private async deliveryLink(journeyId: number, now: Date) {
    const link = await this.linksRepo.findByJourneyId(journeyId);
    if (
      !link?.allow_subscriptions ||
      shareLinkExpired(link.expires_at, now) ||
      (!link.share_timeline && !link.share_map)
    ) {
      return null;
    }
    return link;
  }

  /** Everyone on the journey, unless every new entry is their own. */
  private async notifyPeople(journeyId: number, title: string, entries: JourneyEntryToAnnounce[]): Promise<number> {
    let notified = 0;
    const recipients = await this.journeysRepo.listRecipientUserIds(journeyId);
    await forEachInOrder(recipients, async (userId) => {
      if (!entries.some((e) => e.author_id !== userId)) return;
      try {
        await this.notifications.send({
          event: 'journey_entry_published',
          actorId: null,
          scope: 'user',
          targetId: userId,
          params: { journey: title, journeyId: String(journeyId) },
        });
        notified += 1;
      } catch (err) {
        logError(`[journey-digest] notifying user ${userId}: ${message(err)}`);
      }
    });
    return notified;
  }

  private async sendPending(now: Date): Promise<number> {
    const cutoff = dbNow(new Date(now.getTime() - DIGEST_MIN_GAP_MS));
    const journeyIds = await this.subscribersRepo.listDueJourneyIds(cutoff);
    let mailed = 0;
    await forEachInOrder(journeyIds, async (journeyId) => {
      try {
        mailed += await this.mailFollowers(journeyId, cutoff, now);
      } catch (err) {
        logError(`[journey-digest] sending journey ${journeyId}: ${message(err)}`);
      }
    });
    return mailed;
  }

  /** @txIndependent SMTP and its acknowledgement are independent for each address. */
  private async mailFollowers(journeyId: number, cutoff: string, now: Date): Promise<number> {
    const link = await this.deliveryLink(journeyId, now);
    const journey = await this.journeysRepo.findById(journeyId);
    if (!link || !journey) return 0;
    const followers = await this.subscribersRepo.listDue(link.id, cutoff);
    const entriesByBatch = new Map<string, JourneyEntryToAnnounce[]>();
    let mailed = 0;
    await forEachInOrder(followers, async (follower) => {
      const pending = follower.pending_digest_entries;
      if (pending === null) return;
      let entries = entriesByBatch.get(pending);
      if (!entries) {
        entries = await this.pendingEntries(journeyId, pending);
        entriesByBatch.set(pending, entries);
      }
      if (entries.length === 0) {
        await this.subscribersRepo.setPendingDigest(follower.id, null);
        return;
      }

      // A retry also respects a password the owner added after the original announcement.
      const named = link.password_hash ? [] : entries;
      const mail = digestMail(follower.locale, journey.title, named, {
        link: link.token,
        unsubscribe: follower.unsubscribe_token,
      });
      if (await this.mailer.sendStandaloneEmail(follower.email, mail, unsubscribeUrl(follower.unsubscribe_token))) {
        await this.subscribersRepo.markNotified([follower.id], dbNow(now));
        mailed += 1;
      }
    });
    return mailed;
  }

  private async pendingEntries(journeyId: number, pending: string): Promise<JourneyEntryToAnnounce[]> {
    const ids = decodeJson(JOURNEY_PENDING_DIGEST_ENTRIES, pending, `journey ${journeyId}`);
    const entries: JourneyEntryToAnnounce[] = [];
    await forEachInOrder(entryBatches(ids), async (chunk) => {
      entries.push(...(await this.entriesRepo.listPendingDigestEntries(journeyId, chunk)));
    });
    return entries.sort((a, b) => a.entry_date.localeCompare(b.entry_date));
  }
}
