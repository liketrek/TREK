import { JourneyShareSubscribers } from '../../db/entities/JourneyShareSubscribers.entity';
import { JourneyShareTokens } from '../../db/entities/JourneyShareTokens.entity';
import { Journeys } from '../../db/entities/Journeys.entity';
import type { JourneyShareSubscribersRepository } from '../../db/repositories/JourneyShareSubscribers.repository';
import type { JourneyShareTokensRepository } from '../../db/repositories/JourneyShareTokens.repository';
import type { JourneysRepository } from '../../db/repositories/Journeys.repository';
import { dbNow, utcSuffix } from '../../db/types';
import { logWarn } from '../audit/audit-log.logger';
import { DomainError } from '../common/domain-error';
import { RateLimitService } from '../common/rate-limit.service';
import { UnitOfWork } from '../database/unit-of-work';
import { MailerService } from '../notifications/mailer/mailer.service';
import { JourneyDomainService } from './journey-domain.service';
import { JourneyShareService } from './journey-share.service';
import { confirmationMail } from './journey-subscription-mail';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';
import {
  SUPPORTED_LANGUAGE_CODES,
  type JourneyShareSubscribersResponse,
  type JourneySubscriptionConfirmResponse,
} from '@trek/shared';

import crypto from 'node:crypto';

/** A fresh secret for a mail link: 32 characters of base64url, never guessed. */
function mailToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}

/** Confirmation mails one address may get for one link a day: the first and two more for a reader who asks again. */
const CONFIRM_MAILS_MAX = 3;
const CONFIRM_MAILS_WINDOW_MS = 24 * 60 * 60 * 1000;
const CONFIRM_MAILS_BUCKET = 'journey_follow_mail';

/** The language of a follower's mails: one the app ships, else English. */
export function subscriberLocale(locale: string | undefined): string {
  return locale && SUPPORTED_LANGUAGE_CODES.includes(locale) ? locale : 'en';
}

/**
 * Following a journey's share link by email, without an account (#1669).
 *
 * A reader leaves an address on the shared page while its owner allows it
 * (`allow_subscriptions`) and the instance can send mail. The address gets one
 * mail asking to confirm it, and nothing else until it is confirmed (double
 * opt-in); asking again for an address that waits sends that mail again, a
 * few times a day at most, and for one that already follows does nothing, so
 * the answer never tells a stranger whether an address follows a link. Every
 * mail carries the link that removes the address, and the owner sees and
 * removes the addresses too.
 * The daily digest (`JourneyDigestJob`) is what writes to the confirmed ones.
 *
 * The addresses are the reader's data on this instance only: they go with the
 * link, so with the journey and with the account that made the link.
 */
@Injectable()
export class JourneySubscriptionsService {
  constructor(
    private readonly journey: JourneyDomainService,
    private readonly share: JourneyShareService,
    private readonly mailer: MailerService,
    private readonly uow: UnitOfWork,
    private readonly rl: RateLimitService,
    @InjectRepository(JourneyShareSubscribers) private readonly subscribersRepo: JourneyShareSubscribersRepository,
    @InjectRepository(JourneyShareTokens) private readonly linksRepo: JourneyShareTokensRepository,
    @InjectRepository(Journeys) private readonly journeysRepo: JourneysRepository,
  ) {}

  /**
   * A reader asks to follow the link with `email`. Refused while the link does
   * not allow it or the instance cannot send mail (403); a protected or expired
   * link refuses as every public route does.
   */
  async subscribe(token: string, proof: string | undefined, email: string, locale?: string): Promise<void> {
    const link = await this.share.assertPublicAccess(token, proof);
    if (!link.allow_subscriptions) throw new DomainError(403, 'Following is closed on this link');
    if (!(await this.mailer.isSmtpConfigured())) throw new DomainError(403, 'This instance cannot send email');

    const address = email.trim().toLowerCase();
    // The read and the insert in one transaction: two requests for one address
    // at once find the row the first one wrote instead of breaking its UNIQUE.
    const pending = await this.uow.transactional(async () => {
      const existing = await this.subscribersRepo.findOnLink(link.id, address);
      if (existing?.confirmed_at) return null;
      if (existing) {
        return { confirm: existing.confirm_token, unsubscribe: existing.unsubscribe_token, lang: existing.locale };
      }
      const created = { confirm: mailToken(), unsubscribe: mailToken(), lang: subscriberLocale(locale) };
      await this.subscribersRepo.insertPending({
        share_token_id: link.id,
        email: address,
        locale: created.lang,
        confirm_token: created.confirm,
        unsubscribe_token: created.unsubscribe,
      });
      return created;
    });
    if (!pending) return;
    const now = Date.now();
    const mayMail = await this.rl.check(
      CONFIRM_MAILS_BUCKET,
      `${link.id}|${address}`,
      CONFIRM_MAILS_MAX,
      CONFIRM_MAILS_WINDOW_MS,
      now,
    );
    if (!mayMail) return;
    const journey = await this.journeysRepo.findById(link.journey_id);
    const sent = await this.mailer.sendStandaloneEmail(
      address,
      confirmationMail(pending.lang, journey?.title ?? '', pending),
    );
    if (!sent) logWarn(`[journey-follow] the confirmation for link ${link.id} could not be sent`);
  }

  /** The address the mail's link names is confirmed; answers the journey to show and link back to. */
  async confirm(confirmToken: string): Promise<JourneySubscriptionConfirmResponse> {
    const target = await this.subscribersRepo.findByConfirmToken(confirmToken);
    if (!target) throw new DomainError(404, 'Not found');
    if (!target.confirmed_at) await this.subscribersRepo.markConfirmed(target.id, dbNow());
    return { title: target.journey_title, link: target.link_token };
  }

  /** The address the mail's link names stops following. An unknown token is already gone: nothing to refuse. */
  async unsubscribe(unsubscribeToken: string): Promise<void> {
    await this.subscribersRepo.deleteByUnsubscribeToken(unsubscribeToken);
  }

  /** The addresses following the journey's link, for its owner only. */
  async listForOwner(journeyId: number, userId: number): Promise<JourneyShareSubscribersResponse> {
    const linkId = await this.ownedLinkId(journeyId, userId);
    if (linkId === null) return { count: 0, pending: 0, subscribers: [] };
    const rows = await this.subscribersRepo.listForLink(linkId);
    const subscribers = rows.map((row) => ({
      id: row.id,
      email: row.email,
      confirmed: row.confirmed_at !== null,
      created_at: utcSuffix(row.created_at),
      confirmed_at: utcSuffix(row.confirmed_at),
      last_notified_at: utcSuffix(row.last_notified_at),
    }));
    const count = subscribers.filter((s) => s.confirmed).length;
    return { count, pending: subscribers.length - count, subscribers };
  }

  /** The owner removes one address from the journey's link. */
  async removeForOwner(journeyId: number, userId: number, subscriberId: number): Promise<void> {
    const linkId = await this.ownedLinkId(journeyId, userId);
    if (linkId === null || (await this.subscribersRepo.deleteOnLink(linkId, subscriberId)) === 0) {
      throw new DomainError(404, 'Subscriber not found');
    }
  }

  /** The id of the journey's link, null while it has none; refuses everyone but the owner (403). */
  private async ownedLinkId(journeyId: number, userId: number): Promise<number | null> {
    if (!(await this.journey.isOwner(journeyId, userId))) throw new DomainError(403, 'Not allowed');
    const link = await this.linksRepo.findByJourneyId(journeyId);
    return link ? link.id : null;
  }
}
