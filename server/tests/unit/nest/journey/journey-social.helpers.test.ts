/**
 * The pure halves of the journey's social side (#1702, #1669): how a stored
 * comment reads in the app and on the share link, and the two mails a
 * follower of a link gets, in their language and with the links they carry.
 */
import type { JourneyCommentRow } from '../../../../src/db/repositories/JourneyEntryComments.repository';
import {
  entryLabel,
  isPublicEntry,
  toJourneyComment,
  toPublicComment,
} from '../../../../src/nest/journey/journey-comments.helpers';
import {
  confirmationMail,
  DIGEST_MAX_ENTRIES,
  digestLine,
  digestMail,
} from '../../../../src/nest/journey/journey-subscription-mail';
import { subscriberLocale } from '../../../../src/nest/journey/journey-subscriptions.service';
import { buildStandaloneEmailHtml } from '../../../../src/nest/notifications/mailer/email-html';

import { describe, expect, it } from 'vitest';

const row = (over: Partial<JourneyCommentRow> = {}): JourneyCommentRow => ({
  id: 1,
  entry_id: 2,
  journey_id: 3,
  user_id: 4,
  guest_name: null,
  body: 'Hi',
  hidden: 0,
  created_at: '2026-11-30 10:00:00',
  username: 'ana',
  avatar: 'a.png',
  ...over,
});

describe('a comment as it reads', () => {
  it('JSOCIAL-HELP-001: in the app, with its author, its picture and whose it is', () => {
    expect(toJourneyComment(row(), 4)).toEqual({
      id: 1,
      entry_id: 2,
      user_id: 4,
      author_name: 'ana',
      avatar_url: '/uploads/avatars/a.png',
      is_guest: false,
      body: 'Hi',
      hidden: false,
      created_at: '2026-11-30T10:00:00Z',
      own: true,
    });
    expect(toJourneyComment(row({ hidden: 1 }), 9)).toMatchObject({ own: false, hidden: true });
  });

  it('JSOCIAL-HELP-002: a guest signs with a name; a deleted account is nobody', () => {
    expect(toJourneyComment(row({ user_id: null, guest_name: 'Bo', username: null, avatar: null }), 4)).toMatchObject({
      author_name: 'Bo',
      is_guest: true,
      own: false,
      avatar_url: null,
    });
    expect(toJourneyComment(row({ user_id: null, username: null, avatar: null }), 4)).toMatchObject({
      author_name: null,
      is_guest: false,
    });
  });

  it('JSOCIAL-HELP-003: on the share link, the name and the text only', () => {
    expect(toPublicComment(row())).toEqual({
      id: 1,
      entry_id: 2,
      author_name: 'ana',
      is_guest: false,
      body: 'Hi',
      created_at: '2026-11-30T10:00:00Z',
    });
  });

  it('JSOCIAL-HELP-004: an entry a reader sees, and how a notification names it', () => {
    expect(isPublicEntry({ type: 'entry', is_draft: 0, dismissed: 0 })).toBe(true);
    expect(isPublicEntry({ type: 'skeleton', is_draft: 0, dismissed: 0 })).toBe(false);
    expect(isPublicEntry({ type: 'entry', is_draft: 1, dismissed: 0 })).toBe(false);
    expect(isPublicEntry({ type: 'entry', is_draft: 0, dismissed: 1 })).toBe(false);
    expect(entryLabel({ title: ' Alfama ', entry_date: '2026-11-01' })).toBe('Alfama');
    expect(entryLabel({ title: '', entry_date: '2026-11-01' })).toBe('2026-11-01');
  });
});

describe('the mails of a follower', () => {
  it('JSOCIAL-HELP-010: the confirmation names the journey and carries both links, in the reader language', () => {
    const mail = confirmationMail('de', 'Azoren', { confirm: 'c-token', unsubscribe: 'u-token' });
    expect(mail.subject).toBe('Bestätige dein Abo für "Azoren"');
    expect(mail.body).toContain('"Azoren"');
    expect(mail.cta.href).toMatch(/\/public\/journey-follow\/confirm\?token=c-token$/);
    expect(mail.footer.href).toMatch(/\/public\/journey-follow\/unsubscribe\?token=u-token$/);
    expect(confirmationMail('xx', 'A', { confirm: 'c', unsubscribe: 'u' }).cta.label).toBe('Confirm subscription');
  });

  it('JSOCIAL-HELP-011: the digest lists at most ten entries and opens the shared journey', () => {
    const entries = Array.from({ length: 12 }, (_, i) => ({
      title: `Stop ${i}`,
      entry_date: '2026-11-01',
      location_name: i === 0 ? 'Ponta Delgada' : null,
    }));
    const mail = digestMail('en', 'Azores', entries, { link: 'tok/en', unsubscribe: 'u' });
    expect(mail.subject).toBe('New in "Azores"');
    expect(mail.body.split('\n').filter((l) => l.startsWith('•'))).toHaveLength(DIGEST_MAX_ENTRIES);
    expect(mail.body).toContain('• Stop 0 (2026-11-01, Ponta Delgada)');
    expect(mail.body.endsWith('…')).toBe(true);
    expect(mail.cta.href).toMatch(/\/public\/journey\/tok%2Fen$/);
    expect(digestLine({ title: null, entry_date: '2026-11-02', location_name: null })).toBe('• 2026-11-02');
    expect(digestLine({ title: null, entry_date: '2026-11-02', location_name: 'Furnas' })).toBe(
      '• 2026-11-02 (Furnas)',
    );
  });

  it('JSOCIAL-HELP-014: a digest without entries only says there is something new, without a dangling colon', () => {
    const en = digestMail('en', 'Azores', [], { link: 'tok', unsubscribe: 'u' });
    expect(en.body).toBe('There is something new to read in "Azores"');
    expect(en.cta.href).toMatch(/\/public\/journey\/tok$/);
    expect(digestMail('ja', 'Azores', [], { link: 'tok', unsubscribe: 'u' }).body).not.toMatch(/[:：]$/);
  });

  it('JSOCIAL-HELP-012: a follower language is one the app ships, else English', () => {
    expect(subscriberLocale('fr')).toBe('fr');
    expect(subscriberLocale('klingon')).toBe('en');
    expect(subscriberLocale(undefined)).toBe('en');
  });

  it('JSOCIAL-HELP-013: the HTML escapes what it is given and shows the footer link instead of the settings', () => {
    const html = buildStandaloneEmailHtml({
      subject: 'New in "<b>"',
      body: '<script>x</script>',
      lang: 'en',
      cta: { label: 'Read', href: 'https://trek.example/public/journey/a"b' },
      footer: { text: 'You follow this journey.', linkLabel: 'Unsubscribe', href: 'https://trek.example/u?token=1&x' },
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('a&quot;b');
    expect(html).toContain('token=1&amp;x');
    expect(html).toContain('Unsubscribe');
    expect(html).not.toContain('settings?tab=notifications');
  });
});
