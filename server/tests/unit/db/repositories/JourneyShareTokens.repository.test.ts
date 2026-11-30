/**
 * `JourneyShareTokensRepository`, the protection of a public journey link
 * (#2553): a new link is open and never expires unless told otherwise, the
 * password and the expiry are written as the service resolved them and read
 * back with the flags, and a view is counted in one statement.
 */
import { JourneyShareTokens } from '../../../../src/db/entities/JourneyShareTokens.entity';
import type { JourneyShareTokensRepository } from '../../../../src/db/repositories/JourneyShareTokens.repository';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { makeJourney } from '../../../helpers/factories/journeys';
import { findRow } from '../../../helpers/factories/rows';
import { makeUser } from '../../../helpers/factories/users';
import { resetTestDb } from '../../../helpers/test-db';
import { createTestOrm, type TestOrm } from '../../../helpers/test-orm';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const testDb = createSnapshotTestDb();
let t: TestOrm;
let links: JourneyShareTokensRepository;

const FLAGS = {
  share_timeline: 1,
  share_gallery: 1,
  share_map: 0,
  newest_first: 0,
  share_plan: 0,
  share_recordings: 0,
  allow_comments: 0,
  allow_subscriptions: 0,
};

beforeAll(async () => {
  t = await createTestOrm(testDb);
  links = t.repo(JourneyShareTokens);
});
beforeEach(() => {
  resetTestDb(testDb);
  t.clear();
});
afterAll(async () => {
  await t.close();
  testDb.close();
});

async function journeyOf() {
  const { user } = await makeUser(t);
  const journey = await makeJourney(t, user.id);
  return { user, journey };
}

describe('JourneyShareTokensRepository protection', () => {
  it('JSHARE-REPO-001: a link inserted without protection is open, never expires and has no views', async () => {
    const { user, journey } = await journeyOf();
    await links.insertLink(journey.id, 'tok-open', user.id, FLAGS);

    expect(await links.findByToken('tok-open')).toMatchObject({
      password_hash: null,
      password_version: 0,
      expires_at: null,
      view_count: 0,
      last_viewed_at: null,
    });
    expect(await links.findFlagsByJourneyId(journey.id)).toMatchObject({
      token: 'tok-open',
      password_hash: null,
      password_version: 0,
      expires_at: null,
    });
  });

  it('JSHARE-REPO-002: inserts and updates the password and the expiry as given, leaving the flags alone', async () => {
    const { user, journey } = await journeyOf();
    await links.insertLink(journey.id, 'tok-locked', user.id, FLAGS, {
      password_hash: '$2b$12$hash',
      password_version: 1,
      expires_at: '2099-01-01 00:00:00',
    });
    expect(await links.findFlagsByJourneyId(journey.id)).toMatchObject({
      share_map: 0,
      password_hash: '$2b$12$hash',
      password_version: 1,
      expires_at: '2099-01-01 00:00:00',
    });

    await links.updateProtection(journey.id, { password_hash: null, password_version: 2, expires_at: null });
    const row = await findRow(t, JourneyShareTokens, { token: 'tok-locked' });
    expect(row).toMatchObject({ password_hash: null, password_version: 2, expires_at: null, share_timeline: 1 });
  });

  it('JSHARE-REPO-003: a view adds one and stamps the time; another link is left alone', async () => {
    const { user, journey } = await journeyOf();
    const other = await journeyOf();
    await links.insertLink(journey.id, 'tok-a', user.id, FLAGS);
    await links.insertLink(other.journey.id, 'tok-b', other.user.id, FLAGS);
    const a = await links.findByToken('tok-a');
    if (!a) throw new Error('no link');

    await links.recordView(a.id);
    await links.recordView(a.id);

    t.clear();
    const after = await links.findByToken('tok-a');
    expect(after?.view_count).toBe(2);
    expect(after?.last_viewed_at).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    expect(await links.findByToken('tok-b')).toMatchObject({ view_count: 0, last_viewed_at: null });
  });

  it('JSHARE-REPO-004: comments and followers are off on a new link, and the flag writes switch them (#1702, #1669)', async () => {
    const { user, journey } = await journeyOf();
    await links.insertLink(journey.id, 'tok-social', user.id, FLAGS);
    expect(await links.findFlagsByJourneyId(journey.id)).toMatchObject({ allow_comments: 0, allow_subscriptions: 0 });

    await links.updateFlags(journey.id, { ...FLAGS, allow_comments: 1, allow_subscriptions: 1 });
    t.clear();
    expect(await links.findByToken('tok-social')).toMatchObject({ allow_comments: 1, allow_subscriptions: 1 });
    expect(await links.findFlagsByJourneyId(journey.id)).toMatchObject({ allow_comments: 1, allow_subscriptions: 1 });
  });
});
