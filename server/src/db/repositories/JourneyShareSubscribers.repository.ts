import type { JourneyShareSubscribers } from '../entities/JourneyShareSubscribers.entity';
import type { DB } from '../kysely/db';
import { TrekRepository } from './_shared/trek-repository';

type SubscribersDB = Pick<DB, 'journey_share_subscribers' | 'journey_share_tokens' | 'journeys'>;

/** An address following a share link, as its owner sees it and the digest reads it. */
interface JourneyShareSubscriberRow {
  id: number;
  share_token_id: number;
  email: string;
  locale: string;
  confirm_token: string;
  confirmed_at: string | null;
  unsubscribe_token: string;
  last_notified_at: string | null;
  pending_digest_entries: string | null;
  created_at: string | null;
}

/** The address a confirmation link names, with the link and the journey it follows. */
interface JourneySubscriptionTarget {
  id: number;
  confirmed_at: string | null;
  link_token: string;
  journey_title: string;
}

/** A new address, waiting for its confirmation. */
interface JourneyShareSubscriberWrite {
  share_token_id: number;
  email: string;
  locale: string;
  confirm_token: string;
  unsubscribe_token: string;
}

/**
 * `journey_share_subscribers`: the addresses that follow a journey's share
 * link by email (#1669). They are other people's data: the link's owner sees
 * and removes them, and they go with the link (CASCADE), so with the journey
 * and with the account that made the link. An address gets nothing before it
 * confirmed (`confirmed_at`), and one that never does is purged after a while.
 */
export class JourneyShareSubscribersRepository extends TrekRepository<JourneyShareSubscribers> {
  private db() {
    return this.kysely<SubscribersDB>();
  }

  /** The address on one link, or undefined. `email` is compared as stored (the service lowers it). */
  async findOnLink(shareTokenId: number, email: string): Promise<JourneyShareSubscriberRow | undefined> {
    return await this.db()
      .selectFrom('journey_share_subscribers')
      .selectAll()
      .where('share_token_id', '=', shareTokenId)
      .where('email', '=', email)
      .executeTakeFirst();
  }

  /** A new address on a link; answers its id. */
  async insertPending(data: JourneyShareSubscriberWrite): Promise<number> {
    const row = await this.db()
      .insertInto('journey_share_subscribers')
      .values(data)
      .returning('id')
      .executeTakeFirstOrThrow();
    return row.id;
  }

  /** The address a confirmation link names, with its link's token and its journey's title. */
  async findByConfirmToken(confirmToken: string): Promise<JourneySubscriptionTarget | undefined> {
    return await this.db()
      .selectFrom('journey_share_subscribers as s')
      .innerJoin('journey_share_tokens as t', 't.id', 's.share_token_id')
      .innerJoin('journeys as j', 'j.id', 't.journey_id')
      .select(['s.id', 's.confirmed_at', 't.token as link_token', 'j.title as journey_title'])
      .where('s.confirm_token', '=', confirmToken)
      .executeTakeFirst();
  }

  /** The address confirmed at `confirmedAt`; a second click leaves the first time standing. */
  async markConfirmed(id: number, confirmedAt: string): Promise<void> {
    await this.db()
      .updateTable('journey_share_subscribers')
      .set({ confirmed_at: confirmedAt })
      .where('id', '=', id)
      .where('confirmed_at', 'is', null)
      .execute();
  }

  /** Removes the address an unsubscribe link names; answers how many went (0 or 1). */
  async deleteByUnsubscribeToken(unsubscribeToken: string): Promise<number> {
    return await this.nativeDelete({ unsubscribe_token: unsubscribeToken });
  }

  /** Every address on a link, newest first. */
  async listForLink(shareTokenId: number): Promise<JourneyShareSubscriberRow[]> {
    return await this.db()
      .selectFrom('journey_share_subscribers')
      .selectAll()
      .where('share_token_id', '=', shareTokenId)
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc')
      .execute();
  }

  /** Removes one address from a link; answers how many went (0 or 1). */
  async deleteOnLink(shareTokenId: number, id: number): Promise<number> {
    return await this.nativeDelete({ id, shareToken: shareTokenId });
  }

  /** Keeps the entry ids an address still has to hear about. */
  async setPendingDigest(id: number, entryIds: string | null): Promise<void> {
    await this.db()
      .updateTable('journey_share_subscribers')
      .set({ pending_digest_entries: entryIds })
      .where('id', '=', id)
      .execute();
  }

  /** Journeys that have mail waiting for at least one recipient due a digest. */
  async listDueJourneyIds(cutoffAt: string): Promise<number[]> {
    const rows = await this.db()
      .selectFrom('journey_share_subscribers as s')
      .innerJoin('journey_share_tokens as t', 't.id', 's.share_token_id')
      .select('t.journey_id')
      .distinct()
      .where('s.confirmed_at', 'is not', null)
      .where('s.pending_digest_entries', 'is not', null)
      .where((eb) => eb.or([eb('s.last_notified_at', 'is', null), eb('s.last_notified_at', '<', cutoffAt)]))
      .orderBy('t.journey_id', 'asc')
      .execute();
    return rows.map((row) => row.journey_id);
  }

  /** Confirmed followers of a link who still have mail and are due a digest. */
  async listDue(shareTokenId: number, cutoffAt: string): Promise<JourneyShareSubscriberRow[]> {
    return await this.db()
      .selectFrom('journey_share_subscribers')
      .selectAll()
      .where('share_token_id', '=', shareTokenId)
      .where('confirmed_at', 'is not', null)
      .where('pending_digest_entries', 'is not', null)
      .where((eb) => eb.or([eb('last_notified_at', 'is', null), eb('last_notified_at', '<', cutoffAt)]))
      .orderBy('id', 'asc')
      .execute();
  }

  /** The digest went out to these addresses at `notifiedAt`. */
  async markNotified(ids: number[], notifiedAt: string): Promise<void> {
    if (ids.length === 0) return;
    await this.db()
      .updateTable('journey_share_subscribers')
      .set({ last_notified_at: notifiedAt, pending_digest_entries: null })
      .where('id', 'in', ids)
      .execute();
  }

  /** Forgets the addresses that never confirmed since `cutoffAt`; answers how many went. */
  async purgeUnconfirmed(cutoffAt: string): Promise<number> {
    const result = await this.db()
      .deleteFrom('journey_share_subscribers')
      .where('confirmed_at', 'is', null)
      .where('created_at', '<', cutoffAt)
      .executeTakeFirst();
    return Number(result.numDeletedRows);
  }
}
