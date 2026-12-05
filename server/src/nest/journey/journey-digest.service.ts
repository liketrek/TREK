import { ADDON_IDS } from '../../addons';
import { JourneyEntries } from '../../db/entities/JourneyEntries.entity';
import { JourneyShareSubscribers } from '../../db/entities/JourneyShareSubscribers.entity';
import { JourneyShareTokens } from '../../db/entities/JourneyShareTokens.entity';
import { Journeys } from '../../db/entities/Journeys.entity';
import type { JourneyEntriesRepository, JourneyEntryToAnnounce } from '../../db/repositories/JourneyEntries.repository';
import type { JourneyShareSubscribersRepository } from '../../db/repositories/JourneyShareSubscribers.repository';
import type { JourneyShareTokensRepository } from '../../db/repositories/JourneyShareTokens.repository';
import type { JourneysRepository } from '../../db/repositories/Journeys.repository';
import { dbNow } from '../../db/types';
import { forEachInOrder } from '../../utils/for-each-in-order';
import { AddonsService } from '../addons/addons.service';
import { logError } from '../audit/audit-log.logger';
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

/**
 * The daily digest of what was published in a journey (#1669).
 *
 * An entry counts once it is something a reader of the share link would see
 * (published, not a skeleton, not a dismissed suggestion) and the digest has
 * not spoken of it yet (`journey_entries.announced`). Once a day, for every
 * journey holding such entries:
 *
 * - everyone on the journey hears about them in the app and on the channels
 *   they chose (`journey_entry_published`, their notification settings apply),
 *   unless every one of them is their own;
 * - every confirmed follower of its share link gets one mail naming them, when
 *   the link allows following, still works, shows its timeline or its map,
 *   and the instance can send mail; each at most once a day, in the language
 *   they chose, with the link that stops the mails (a link behind a password
 *   only says that there is something new, without naming the entries);
 * - and the entries are marked as told, so no digest names one twice, also
 *   when it goes back to a draft and comes out again.
 *
 * Every run also forgets the addresses that never confirmed within a week.
 */
@Injectable()
export class JourneyDigestService {
  constructor(
    private readonly addons: AddonsService,
    private readonly notifications: NotificationsService,
    private readonly mailer: MailerService,
    @InjectRepository(JourneyEntries) private readonly entriesRepo: JourneyEntriesRepository,
    @InjectRepository(Journeys) private readonly journeysRepo: JourneysRepository,
    @InjectRepository(JourneyShareTokens) private readonly linksRepo: JourneyShareTokensRepository,
    @InjectRepository(JourneyShareSubscribers) private readonly subscribersRepo: JourneyShareSubscribersRepository,
  ) {}

  /**
   * One run: every journey with something new, one after the other, so one
   * that fails is logged and the others still go out.
   *
   * @txIndependent each journey is announced on its own, with mail sent between the writes.
   */
  async run(now: Date = new Date()): Promise<JourneyDigestResult> {
    const result: JourneyDigestResult = { journeys: 0, notified: 0, mailed: 0, purged: 0 };
    if (!(await this.addons.isAddonEnabled(ADDON_IDS.JOURNEY))) return result;
    const forgetBefore = dbNow(new Date(now.getTime() - UNCONFIRMED_KEEP_MS));
    result.purged = await this.subscribersRepo.purgeUnconfirmed(forgetBefore);
    const canMail = await this.mailer.isSmtpConfigured();
    const journeyIds = await this.entriesRepo.listJourneysToAnnounce();
    await forEachInOrder(journeyIds, async (journeyId) => {
      try {
        const done = await this.announce(journeyId, now, canMail);
        result.journeys += 1;
        result.notified += done.notified;
        result.mailed += done.mailed;
      } catch (err) {
        logError(`[journey-digest] journey ${journeyId}: ${message(err)}`);
      }
    });
    return result;
  }

  /** @txIndependent the notifications and mails go out between the reads and the final mark. */
  private async announce(journeyId: number, now: Date, canMail: boolean) {
    const entries = await this.entriesRepo.listToAnnounce(journeyId);
    const journey = await this.journeysRepo.findById(journeyId);
    if (entries.length === 0 || !journey) return { notified: 0, mailed: 0 };
    const notified = await this.notifyPeople(journeyId, journey.title, entries);
    const mailed = canMail ? await this.mailFollowers(journeyId, journey.title, entries, now) : 0;
    await this.entriesRepo.markAnnounced(entries.map((e) => e.id));
    return { notified, mailed };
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

  /**
   * The confirmed followers of the journey's link that are due, one mail
   * each, stamped once they went out.
   */
  private async mailFollowers(
    journeyId: number,
    title: string,
    entries: JourneyEntryToAnnounce[],
    now: Date,
  ): Promise<number> {
    const link = await this.linksRepo.findByJourneyId(journeyId);
    if (!link || !link.allow_subscriptions || shareLinkExpired(link.expires_at, now)) return 0;
    if (!link.share_timeline && !link.share_map) return 0;
    const due = await this.subscribersRepo.listDue(link.id, dbNow(new Date(now.getTime() - DIGEST_MIN_GAP_MS)));
    // A link behind a password names no entry in a mail: a follower keeps the
    // mails after the owner changed the password, and a mail is no place for
    // what the password guards. They only hear that there is something new.
    const named = link.password_hash ? [] : entries;
    const mailed: number[] = [];
    await forEachInOrder(due, async (follower) => {
      const mail = digestMail(follower.locale, title, named, {
        link: link.token,
        unsubscribe: follower.unsubscribe_token,
      });
      if (await this.mailer.sendStandaloneEmail(follower.email, mail, unsubscribeUrl(follower.unsubscribe_token))) {
        mailed.push(follower.id);
      }
    });
    await this.subscribersRepo.markNotified(mailed, dbNow(now));
    return mailed.length;
  }
}
