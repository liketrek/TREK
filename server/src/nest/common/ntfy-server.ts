import { ADMIN_SETTING_MASK } from './app-settings.registry';
import { stripTrailingSlashes } from '@trek/shared';

/**
 * The canonical base URL of an ntfy server: its origin plus the path without
 * trailing slashes, with ntfy.sh for an empty value. Null for anything that is
 * not a plain http(s) URL (credentials, a query or a fragment included), so
 * such a value never publishes and never matches a stored credential.
 */
export function ntfyServerBase(server: string | null | undefined): string | null {
  const url = URL.parse(server?.trim() || 'https://ntfy.sh');
  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:')) return null;
  if (url.username || url.password || url.search || url.hash) return null;
  return url.origin + stripTrailingSlashes(url.pathname);
}

/**
 * Whether saving `next` as an ntfy server setting points the stored token at
 * another server than `previous` did. An empty setting is its own value here
 * (a user's empty server follows the admin's, not ntfy.sh), and a value that
 * does not parse only equals itself.
 */
export function ntfyServerSettingChanges(previous: unknown, next: unknown): boolean {
  const canonical = (value: unknown): string => {
    const text = typeof value === 'string' ? value.trim() : '';
    return text === '' ? '' : (ntfyServerBase(text) ?? text);
  };
  return canonical(previous) !== canonical(next);
}

/**
 * The admin settings form's values with the stored admin ntfy token cleared
 * when the form moves `admin_ntfy_server` to another server without bringing
 * a new token: the operator's token was given for the old server and is not
 * sent anywhere else. The same rule holds for a user's own token.
 */
export function withAdminNtfyTokenBound(
  values: Record<string, unknown>,
  storedServer: string | null,
): Record<string, unknown> {
  const { admin_ntfy_server: server, admin_ntfy_token: token } = values;
  if (server === undefined || (token !== undefined && String(token) !== ADMIN_SETTING_MASK)) return values;
  return ntfyServerSettingChanges(storedServer, String(server)) ? { ...values, admin_ntfy_token: '' } : values;
}
