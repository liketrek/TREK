import { getAppUrl } from '../../../app-config';
import type { NotifEventType } from '../notification-events';
import { EMAIL_LOGO_CID } from './email-logo';
import { EMAIL_I18N as I18N, EVENT_TEXTS } from '@trek/shared/i18n/externalNotifications';
import type { EventText, PasswordResetStrings } from '@trek/shared/i18n/externalNotifications';

/**
 * Pure rendering for outgoing mail: the shell, the CTA and the password-reset
 * body. No database, no transport, no DI - which is why it stays a plain module
 * and not a provider. `getAppUrl()` is the canonical app URL from app-config,
 * never a request header.
 *
 * The header logo is not in the HTML itself: the shell points at it by cid:, so
 * every mail carrying this HTML has to attach `emailLogoAttachment()`.
 */

function escapeHtml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// Localized title/body for an event.
export function getEventText(lang: string, event: NotifEventType, params: Record<string, string>): EventText {
  const texts = EVENT_TEXTS[lang] || EVENT_TEXTS.en;
  const fn = texts[event] ?? EVENT_TEXTS.en[event];
  if (!fn) return { title: event, body: '' };
  return fn(params);
}

export function buildEmailHtml(
  subject: string,
  body: string,
  lang: string,
  navigateTarget?: string,
  rawBody = false,
  manageTarget = '/settings?tab=notifications',
): string {
  const s = I18N[lang] || I18N.en;
  const appUrl = getAppUrl();
  const ctaHref = navigateTarget ? `${appUrl}${navigateTarget}` : appUrl || '';
  return renderShell({
    subject,
    bodyHtml: rawBody ? body : escapeHtml(body),
    cta: appUrl ? { href: ctaHref, label: s.openTrek } : null,
    footer: { text: s.footer, linkLabel: s.manage, href: `${appUrl}${manageTarget}` },
    madeWith: s.madeWith,
  });
}

/** A mail to somebody without an account: its own button, and a footer that says why it came and how to stop it. */
export interface StandaloneMail {
  subject: string;
  /** Plain text; escaped here, line breaks kept. */
  body: string;
  lang: string;
  cta: { label: string; href: string };
  footer: { text: string; linkLabel: string; href: string };
}

/**
 * The HTML of a mail to an address without an account (a reader following a
 * journey's share link, #1669): the same shell as every TREK mail, with the
 * button and the footer link it is given instead of the account settings.
 */
export function buildStandaloneEmailHtml(mail: StandaloneMail): string {
  const s = I18N[mail.lang] || I18N.en;
  return renderShell({
    subject: mail.subject,
    bodyHtml: escapeHtml(mail.body),
    cta: mail.cta,
    footer: mail.footer,
    madeWith: s.madeWith,
  });
}

interface MailShell {
  subject: string;
  /** Already safe HTML. */
  bodyHtml: string;
  cta: { href: string; label: string } | null;
  footer: { text: string; linkLabel: string; href: string };
  madeWith: string;
}

function renderShell(shell: MailShell): string {
  const safeSubject = escapeHtml(shell.subject);
  const manageHref = escapeHtml(shell.footer.href);

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin: 0; padding: 0; background-color: #f3f4f6; font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f3f4f6; padding: 40px 20px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 480px; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.06);">
        <!-- Header -->
        <tr><td style="background: linear-gradient(135deg, #000000 0%, #1a1a2e 100%); padding: 32px 32px 28px; text-align: center;">
          <img src="cid:${EMAIL_LOGO_CID}" alt="TREK" width="48" height="48" style="border-radius: 14px; margin-bottom: 14px; display: block; margin-left: auto; margin-right: auto;" />
          <div style="color: #ffffff; font-size: 24px; font-weight: 700; letter-spacing: -0.5px;">TREK</div>
          <div style="color: rgba(255,255,255,0.4); font-size: 10px; font-weight: 500; letter-spacing: 2px; text-transform: uppercase; margin-top: 4px;">Travel Resource &amp; Exploration Kit</div>
        </td></tr>
        <!-- Content -->
        <tr><td style="padding: 32px 32px 16px;">
          <h1 style="margin: 0 0 8px; font-size: 18px; font-weight: 700; color: #111827; line-height: 1.3;">${safeSubject}</h1>
          <div style="width: 32px; height: 3px; background: #111827; border-radius: 2px; margin-bottom: 20px;"></div>
          <p style="margin: 0; font-size: 14px; color: #4b5563; line-height: 1.7; white-space: pre-wrap;">${shell.bodyHtml}</p>
        </td></tr>
        <!-- CTA -->
        ${
          shell.cta
            ? `<tr><td style="padding: 8px 32px 32px; text-align: center;">
          <a href="${escapeHtml(shell.cta.href)}" style="display: inline-block; padding: 12px 28px; background: #111827; color: #ffffff; font-size: 13px; font-weight: 600; text-decoration: none; border-radius: 10px; letter-spacing: 0.2px;">${escapeHtml(shell.cta.label)}</a>
        </td></tr>`
            : ''
        }
        <!-- Footer -->
        <tr><td style="padding: 20px 32px; background: #f9fafb; border-top: 1px solid #f3f4f6; text-align: center;">
          <p style="margin: 0 0 8px; font-size: 11px; color: #9ca3af; line-height: 1.5;">${escapeHtml(shell.footer.text)}<br><a href="${manageHref}" style="color: #9ca3af; text-decoration: underline;">${escapeHtml(shell.footer.linkLabel)}</a></p>
          <p style="margin: 0; font-size: 10px; color: #d1d5db;">${escapeHtml(shell.madeWith)} <span style="color: #ef4444;">&hearts;</span> by Maurice &middot; <a href="https://github.com/liketrek/TREK" style="color: #9ca3af; text-decoration: none;">GitHub</a></p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export function buildPasswordResetHtml(
  subject: string,
  strings: PasswordResetStrings,
  recipient: string,
  resetUrl: string,
  lang: string,
): string {
  const safeGreeting = escapeHtml(`${strings.greeting}, ${recipient}`);
  const safeBody = escapeHtml(strings.body);
  const safeExpiry = escapeHtml(strings.expiry);
  const safeIgnore = escapeHtml(strings.ignore);
  const safeCta = escapeHtml(strings.ctaIntro);
  const block = `
    <p style="margin:0 0 16px 0; font-size:16px;">${safeGreeting},</p>
    <p style="margin:0 0 20px 0; font-size:15px; line-height:1.6;">${safeBody}</p>
    <p style="margin:28px 0;">
      <a href="${resetUrl}" style="display:inline-block;padding:14px 28px;background:#111827;color:#fff;text-decoration:none;border-radius:10px;font-weight:600;font-size:15px;">${safeCta}</a>
    </p>
    <p style="margin:0 0 10px 0; font-size:13px; color:#6B7280;">${safeExpiry}</p>
    <p style="margin:0; font-size:13px; color:#6B7280;">${safeIgnore}</p>
  `;
  return buildEmailHtml(subject, block, lang, undefined, true);
}
