/**
 * `JourneyShareSubscribersRepository` (#1669): an address waits for its
 * confirmation, is due a digest at most once a day after it, goes with its
 * unsubscribe link or its owner's removal, goes with the link, and one that
 * never confirmed is forgotten after a while.
 */
import { JourneyEntries } from '../../../../src/db/entities/JourneyEntries.entity';
import { JourneyShareSubscribers } from '../../../../src/db/entities/JourneyShareSubscribers.entity';
import { JourneyShareTokens } from '../../../../src/db/entities/JourneyShareTokens.entity';
import type { JourneyEntriesRepository } from '../../../../src/db/repositories/JourneyEntries.repository';
import type { JourneyShareSubscribersRepository } from '../../../../src/db/repositories/JourneyShareSubscribers.repository';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { makeJourneyShareLink, makeJourneySubscriber } from '../../../helpers/factories/journey-social';
import { makeJourney, makeJourneyEntry } from '../../../helpers/factories/journeys';
import { countRows, deleteRows, findRow } from '../../../helpers/factories/rows';
import { makeUser } from '../../../helpers/factories/users';
import { resetTestDb } from '../../../helpers/test-db';
import { createTestOrm, type TestOrm } from '../../../helpers/test-orm';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const testDb = createSnapshotTestDb();
let t: TestOrm;
let subscribers: JourneyShareSubscribersRepository;
let entries: JourneyEntriesRepository;

beforeAll(async () => {
  t = await createTestOrm(testDb);
  subscribers = t.repo(JourneyShareSubscribers);
  entries = t.repo(JourneyEntries);
});
beforeEach(() => {
  resetTestDb(testDb);
  t.clear();
});
afterAll(async () => {
  await t.close();
  testDb.close();
});

async function linkOf() {
  const { user } = await makeUser(t);
  const journey = await makeJourney(t, user.id, { title: 'Lisbon' });
  const link = await makeJourneyShareLink(t, journey.id, user.id);
  return { user, journey, link };
}

describe('JourneyShareSubscribersRepository', () => {
  it('JSUB-REPO-001: a new address waits; the confirmation names the link and the journey, and sticks', async () => {
    const { link } = await linkOf();
    const id = await subscribers.insertPending({
      share_token_id: link.id,
      email: 'ana@example.com',
      locale: 'de',
      confirm_token: 'confirm-token-0123456789',
      unsubscribe_token: 'unsubscribe-token-0123456789',
    });
    expect(await subscribers.findOnLink(link.id, 'ana@example.com')).toMatchObject({
      id,
      locale: 'de',
      confirmed_at: null,
    });

    expect(await subscribers.findByConfirmToken('confirm-token-0123456789')).toEqual({
      id,
      confirmed_at: null,
      link_token: link.token,
      journey_title: 'Lisbon',
    });
    await subscribers.markConfirmed(id, '2026-11-30 10:00:00');
    await subscribers.markConfirmed(id, '2026-12-01 10:00:00');
    t.clear();
    expect(await findRow(t, JourneyShareSubscribers, { id })).toMatchObject({ confirmed_at: '2026-11-30 10:00:00' });
    expect(await subscribers.findByConfirmToken('nothing-like-it-0000')).toBeUndefined();
  });

  it('JSUB-REPO-002: only confirmed addresses with pending entries and no recent mail are due', async () => {
    const { journey, link } = await linkOf();
    await makeJourneySubscriber(t, link.id, { pending_digest_entries: '[11]' });
    await makeJourneySubscriber(t, link.id, { confirmed_at: '2026-11-01 08:00:00' });
    const fresh = await makeJourneySubscriber(t, link.id, { confirmed_at: '2026-11-01 08:00:00' });
    await subscribers.setPendingDigest(fresh.id, '[11]');
    const mailedLong = await makeJourneySubscriber(t, link.id, {
      confirmed_at: '2026-11-01 08:00:00',
      last_notified_at: '2026-11-28 08:00:00',
      pending_digest_entries: '[11]',
    });
    await makeJourneySubscriber(t, link.id, {
      confirmed_at: '2026-11-01 08:00:00',
      last_notified_at: '2026-11-30 07:00:00',
      pending_digest_entries: '[11]',
    });
    const other = await linkOf();
    await makeJourneySubscriber(t, other.link.id, { confirmed_at: '2026-11-01 08:00:00' });

    expect(await subscribers.listDueJourneyIds('2026-11-29 12:00:00')).toEqual([journey.id]);
    const due = await subscribers.listDue(link.id, '2026-11-29 12:00:00');
    expect(due.map((s) => s.id)).toEqual([fresh.id, mailedLong.id]);

    await subscribers.markNotified([fresh.id], '2026-11-30 12:00:00');
    await subscribers.markNotified([], '2026-11-30 12:00:00');
    t.clear();
    expect(await findRow(t, JourneyShareSubscribers, { id: fresh.id })).toMatchObject({
      last_notified_at: '2026-11-30 12:00:00',
      pending_digest_entries: null,
    });
    expect((await subscribers.listDue(link.id, '2026-12-02 12:00:00')).map((s) => s.id)).not.toContain(fresh.id);
  });

  it('JSUB-REPO-003: an unsubscribe link and the owner each remove one address, and only on its own link', async () => {
    const { link } = await linkOf();
    const other = await linkOf();
    const a = await makeJourneySubscriber(t, link.id);
    const b = await makeJourneySubscriber(t, link.id);

    expect(await subscribers.deleteByUnsubscribeToken(a.unsubscribe_token)).toBe(1);
    expect(await subscribers.deleteByUnsubscribeToken(a.unsubscribe_token)).toBe(0);
    expect(await subscribers.deleteOnLink(other.link.id, b.id)).toBe(0);
    expect((await subscribers.listForLink(link.id)).map((s) => s.id)).toEqual([b.id]);
    expect(await subscribers.deleteOnLink(link.id, b.id)).toBe(1);
    expect(await subscribers.listForLink(link.id)).toEqual([]);
  });

  it('JSUB-REPO-004: unconfirmed addresses are forgotten after the cutoff; the link takes its addresses along', async () => {
    const { link } = await linkOf();
    await makeJourneySubscriber(t, link.id, { created_at: '2026-11-01 00:00:00' });
    const recent = await makeJourneySubscriber(t, link.id, { created_at: '2026-11-29 00:00:00' });
    const confirmed = await makeJourneySubscriber(t, link.id, {
      created_at: '2026-11-01 00:00:00',
      confirmed_at: '2026-11-01 00:05:00',
    });

    expect(await subscribers.purgeUnconfirmed('2026-11-23 00:00:00')).toBe(1);
    expect((await subscribers.listForLink(link.id)).map((s) => s.id).sort()).toEqual([recent.id, confirmed.id].sort());

    await deleteRows(t, JourneyShareTokens, { id: link.id });
    expect(await countRows(t, JourneyShareSubscribers, {})).toBe(0);
  });
});

describe('JourneyEntriesRepository, the entries a digest speaks of', () => {
  it('JSUB-REPO-005: only published, visible, not yet announced entries, marked once', async () => {
    const { user, journey } = await linkOf();
    const published = await makeJourneyEntry(t, journey.id, user.id, { title: 'Alfama', entry_date: '2026-11-02' });
    const earlier = await makeJourneyEntry(t, journey.id, user.id, { title: 'Belém', entry_date: '2026-11-01' });
    const draft = await makeJourneyEntry(t, journey.id, user.id, { is_draft: 1 });
    await makeJourneyEntry(t, journey.id, user.id, { type: 'skeleton' });
    await makeJourneyEntry(t, journey.id, user.id, { dismissed: 1 });
    await makeJourneyEntry(t, journey.id, user.id, { announced: 1 });

    expect(await entries.listJourneysToAnnounce()).toEqual([journey.id]);
    const due = await entries.listToAnnounce(journey.id);
    expect(due.map((e) => e.id)).toEqual([earlier.id, published.id]);
    expect(due[0]).toMatchObject({ title: 'Belém', entry_date: '2026-11-01', author_id: user.id });

    await entries.markAnnounced(due.map((e) => e.id));
    await entries.markAnnounced([]);
    const other = await linkOf();
    const unrelated = await makeJourneyEntry(t, other.journey.id, other.user.id, { announced: 1 });
    const pending = await entries.listPendingDigestEntries(journey.id, [
      published.id,
      draft.id,
      earlier.id,
      unrelated.id,
    ]);
    expect(pending.map((entry) => entry.id)).toEqual([earlier.id, published.id]);
    expect(await entries.listPendingDigestEntries(journey.id, [])).toEqual([]);
    expect(await entries.listToAnnounce(journey.id)).toEqual([]);
    expect(await entries.listJourneysToAnnounce()).toEqual([]);
  });
});
