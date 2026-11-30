import { getAppUrl } from '../../app-config';
import type { StandaloneMail } from '../notifications/mailer/mailer.service';
import { JOURNEY_SUBSCRIPTION_I18N } from '@trek/shared/i18n/externalNotifications';

/**
 * The pure half of following a journey's share link by email (#1669): the
 * links a mail carries and the two mails themselves, in the reader's language.
 * The links open pages of the app, which call the API; nothing in a mail
 * changes anything by being fetched (a mail scanner opening a link confirms
 * nothing).
 */

/** The longest list of entries one digest names; the rest is behind its button. */
export const DIGEST_MAX_ENTRIES = 10;

/** An entry as a digest names it. */
interface DigestEntry {
  title: string | null;
  entry_date: string;
  location_name: string | null;
}

function stringsFor(lang: string) {
  return JOURNEY_SUBSCRIPTION_I18N[lang] ?? JOURNEY_SUBSCRIPTION_I18N.en;
}

function withJourney(text: string, journey: string): string {
  return text.replaceAll('{journey}', journey);
}

/** The page that confirms an address. */
export function confirmUrl(confirmToken: string): string {
  return `${getAppUrl()}/public/journey-follow/confirm?token=${encodeURIComponent(confirmToken)}`;
}

/** The page that stops the mails to an address. */
export function unsubscribeUrl(unsubscribeToken: string): string {
  return `${getAppUrl()}/public/journey-follow/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`;
}

/** The shared journey itself. */
export function publicJourneyUrl(linkToken: string): string {
  return `${getAppUrl()}/public/journey/${encodeURIComponent(linkToken)}`;
}

/** The mail that asks to confirm an address before anything else is sent to it. */
export function confirmationMail(
  lang: string,
  journey: string,
  tokens: { confirm: string; unsubscribe: string },
): StandaloneMail {
  const s = stringsFor(lang);
  return {
    subject: withJourney(s.confirmSubject, journey),
    body: withJourney(s.confirmBody, journey),
    lang,
    cta: { label: s.confirmCta, href: confirmUrl(tokens.confirm) },
    footer: { text: s.footer, linkLabel: s.unsubscribe, href: unsubscribeUrl(tokens.unsubscribe) },
  };
}

/** One line of a digest: the entry's title (or its date), then its date and place. */
export function digestLine(entry: DigestEntry): string {
  const title = entry.title?.trim() || entry.entry_date;
  const where = entry.location_name?.trim();
  const detail = [entry.title?.trim() ? entry.entry_date : null, where || null].filter(Boolean).join(', ');
  return detail ? `• ${title} (${detail})` : `• ${title}`;
}

/** The intro without the colon that leads into a list, for a digest that names no entry. */
function withoutTrailingColon(text: string): string {
  const trimmed = text.trimEnd();
  return trimmed.endsWith(':') || trimmed.endsWith('：') ? trimmed.slice(0, -1).trimEnd() : trimmed;
}

/**
 * The daily mail naming what was published on the link since the last one.
 * Given no entries (a link behind a password), it only says there is something new.
 */
export function digestMail(
  lang: string,
  journey: string,
  entries: DigestEntry[],
  tokens: { link: string; unsubscribe: string },
): StandaloneMail {
  const s = stringsFor(lang);
  const shown = entries.slice(0, DIGEST_MAX_ENTRIES).map(digestLine);
  const more = entries.length > DIGEST_MAX_ENTRIES ? ['…'] : [];
  const intro = withJourney(s.digestIntro, journey);
  return {
    subject: withJourney(s.digestSubject, journey),
    body: shown.length > 0 ? [intro, '', ...shown, ...more].join('\n') : withoutTrailingColon(intro),
    lang,
    cta: { label: s.digestCta, href: publicJourneyUrl(tokens.link) },
    footer: { text: s.footer, linkLabel: s.unsubscribe, href: unsubscribeUrl(tokens.unsubscribe) },
  };
}
