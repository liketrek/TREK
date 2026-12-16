import { AppSettings } from '../../../db/entities/AppSettings.entity';
import { Settings } from '../../../db/entities/Settings.entity';
import { AppSettingsRepository } from '../../../db/repositories/AppSettings.repository';
import { SettingsRepository } from '../../../db/repositories/Settings.repository';
import { safeFetchFollow, SsrfBlockedError } from '../../../utils/ssrfGuard';
import { logDebug, logError, logInfo } from '../../audit/audit-log.logger';
import { readAppSetting } from '../../common/app-settings.registry';
import { decrypt_api_key } from '../../common/crypto/apiKeyCrypto';
import { ntfyServerBase } from '../../common/ntfy-server';
import type { NotifEventType } from '../notification-events';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';

/** NS2's three per-user ntfy keys, read together off `SettingsRepository.getForUser`. */
const NTFY_USER_KEYS = new Set(['ntfy_topic', 'ntfy_server', 'ntfy_token']);

export interface NtfyConfig {
  server: string | null;
  topic: string | null;
  token: string | null;
}

/** Priority and tags mapped to each notification event type. */
const NTFY_EVENT_META: Partial<Record<NotifEventType, { priority: 1 | 2 | 3 | 4 | 5; tags: string[] }>> = {
  trip_invite: { priority: 4, tags: ['loudspeaker'] },
  booking_change: { priority: 3, tags: ['calendar'] },
  flight_departed: { priority: 3, tags: ['airplane'] },
  flight_delayed: { priority: 4, tags: ['airplane', 'hourglass'] },
  flight_landed: { priority: 3, tags: ['airplane'] },
  trip_reminder: { priority: 4, tags: ['bell', 'alarm_clock'] },
  vacay_invite: { priority: 4, tags: ['palm_tree'] },
  todo_due: { priority: 4, tags: ['ballot_box_with_check'] },
  vacay_share: { priority: 3, tags: ['palm_tree'] },
  collection_invite: { priority: 3, tags: ['bookmark'] },
  journey_invite: { priority: 3, tags: ['notebook'] },
  journey_comment: { priority: 3, tags: ['speech_balloon'] },
  journey_entry_published: { priority: 2, tags: ['notebook'] },
  photos_shared: { priority: 3, tags: ['camera'] },
  collab_message: { priority: 3, tags: ['speech_balloon'] },
  packing_tagged: { priority: 3, tags: ['luggage'] },
  version_available: { priority: 4, tags: ['package'] },
  replica_failure: { priority: 5, tags: ['warning', 'floppy_disk'] },
  paddle_region_requested: { priority: 3, tags: ['canoe'] },
  synology_session_cleared: { priority: 3, tags: ['warning'] },
  wanderer_source_hint: { priority: 2, tags: ['hiking_boot'] },
  mail_booking_added: { priority: 3, tags: ['envelope'] },
  mail_booking_pending: { priority: 2, tags: ['envelope'] },
  gmail_discovery_complete: { priority: 2, tags: ['envelope'] },
  mail_ingest_paused: { priority: 3, tags: ['pause_button'] },
};
const NTFY_DEFAULT_META = { priority: 3 as const, tags: [] as string[] };

/**
 * Resolve the ntfy POST URL for a per-user send. The topic must come from the
 * user's own config — the admin topic is reserved for admin-scoped sends
 * (see resolveAdminNtfyUrl). Only the server falls back to the admin default.
 * Returns null if the user has no topic.
 */
export function resolveNtfyUrl(adminCfg: NtfyConfig, userCfg: NtfyConfig | null): string | null {
  return ntfyTopicUrl(userCfg?.server || adminCfg.server, userCfg?.topic);
}

function ntfyTopicUrl(server: string | null, topic: string | null | undefined): string | null {
  // A dot segment changes the configured base path instead of naming a topic.
  if (!topic || topic === '.' || topic === '..') return null;
  const base = ntfyServerBase(server);
  return base ? `${base}/${encodeURIComponent(topic)}` : null;
}

/**
 * The stored token to send with a per-user ntfy request, or null.
 *
 * A stored token is a credential for one server and may only travel there.
 * The user's own token belongs to the server saved with it (the admin's when
 * the user left theirs empty), the operator's token to the operator's server.
 * Without this binding the decrypted token went out as `Authorization: Bearer`
 * to whatever host a request or a saved setting named, on the test route and
 * on every ordinary send. The scheme is part of the comparison, so an http://
 * twin of an https:// server never gets a token in the clear. Both sides empty
 * means ntfy.sh against ntfy.sh, which is still a match. Shared by the test
 * route and the live send path so the two cannot drift.
 */
export function resolveNtfyToken(
  adminCfg: NtfyConfig,
  userCfg: NtfyConfig | null,
  serverOverride?: string | null,
): string | null {
  const savedUserServer = userCfg?.server || adminCfg.server;
  const target = ntfyServerBase(serverOverride || savedUserServer);
  if (!target) return null;
  if (userCfg?.token && target === ntfyServerBase(savedUserServer)) return userCfg.token;
  if (adminCfg.token && target === ntfyServerBase(adminCfg.server)) return adminCfg.token;
  return null;
}

/** Resolve the ntfy POST URL for admin-scoped sends. Returns null if no admin topic. */
export function resolveAdminNtfyUrl(adminCfg: NtfyConfig): string | null {
  return ntfyTopicUrl(adminCfg.server, adminCfg.topic);
}

function encodeHeaderValue(value: string): string {
  for (const ch of value) {
    const code = ch.codePointAt(0)!;
    // Control characters go through the same RFC 2047 wrapper as non-ASCII: a
    // trip title with a stray newline in it would otherwise be rejected by
    // undici as an invalid header value and drop the notification silently.
    if (code > 0x7f || code < 0x20 || code === 0x7f) {
      return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
    }
  }
  return value;
}

/** ntfy push: the per-user and admin topic config, and the header-based POST. */
@Injectable()
export class NtfyService {
  constructor(
    @InjectRepository(Settings) private readonly settings: SettingsRepository,
    @InjectRepository(AppSettings) private readonly appSettings: AppSettingsRepository,
  ) {}

  /**
   * NS2. R4's fold ruling: `getForUser` (the existing, shared
   * `SettingsRepository`'s method) followed by a JS filter to the three
   * `ntfy_*` keys — no new batch method on the repository. `rows.length ===
   * 0` gates on the FILTERED (ntfy_*) row count, matching the legacy `IN
   * (...)`-scoped statement's own `rows.length === 0` check exactly (a row
   * present with a NULL value still counts as present — only its absence
   * from the settings table returns null here).
   */
  async getUserNtfyConfig(userId: number): Promise<NtfyConfig | null> {
    const rows = (await this.settings.getForUser(userId)).filter((r) => NTFY_USER_KEYS.has(r.key));
    if (rows.length === 0) return null;
    const map: Record<string, string | null> = {};
    for (const r of rows) map[r.key] = r.value;
    return {
      topic: map['ntfy_topic'] || null,
      server: map['ntfy_server'] || null,
      token: map['ntfy_token'] ? decrypt_api_key(map['ntfy_token']) : null,
    };
  }

  /** NS1 — three of the plan's six identical `app_settings` reads, R4's shared `AppSettingsRepository.getValue(key)`. */
  async getAdminNtfyConfig(): Promise<NtfyConfig> {
    const topic = (await readAppSetting(this.appSettings, 'admin_ntfy_topic')) || null;
    const server = (await readAppSetting(this.appSettings, 'admin_ntfy_server')) || null;
    const rawToken = (await readAppSetting(this.appSettings, 'admin_ntfy_token')) || null;
    return {
      topic,
      server,
      token: rawToken ? decrypt_api_key(rawToken) : null,
    };
  }

  async sendNtfy(
    url: string,
    token: string | null,
    payload: { event: string; title: string; body: string; link?: string },
  ): Promise<boolean> {
    if (!url) return false;

    const meta = NTFY_EVENT_META[payload.event as NotifEventType] ?? NTFY_DEFAULT_META;

    // ntfy header-based API: POST to topic URL, body = plain text message, metadata in headers
    const headers: Record<string, string> = {
      Title: encodeHeaderValue(payload.title),
      Priority: String(meta.priority),
    };
    if (meta.tags.length > 0) headers['Tags'] = meta.tags.join(',');
    if (payload.link) headers['Click'] = encodeHeaderValue(payload.link);
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
      // Every hop re-checked and re-pinned. Checking only the first URL was not
      // enough: Node skips the pinned lookup for an IP-literal host, so a 307 to
      // 127.0.0.1 or 169.254.169.254 connected straight through
      // (GHSA-8mw6-xphx-886m). No dispatcher or redirect here — safeFetchFollow
      // sets both per hop and would overwrite them.
      const res = await safeFetchFollow(url, {
        method: 'POST',
        headers,
        body: payload.body,
        signal: AbortSignal.timeout(10000),
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        logError(`Ntfy HTTP ${res.status}: ${errBody}`);
        return false;
      }

      logInfo(`Ntfy sent event=${payload.event}`);
      logDebug(`Ntfy url=${url} priority=${meta.priority} tags=${meta.tags.join(',')}`);
      return true;
    } catch (err) {
      // The guard used to run before the try, with its own line and its own
      // `return false`. safeFetchFollow throws instead, so the same line and the
      // same result are reproduced here rather than changing what callers see.
      if (err instanceof SsrfBlockedError) {
        logError(`Ntfy blocked by SSRF guard event=${payload.event} url=${url} reason=${err.message}`);
        return false;
      }
      logError(`Ntfy failed event=${payload.event}: ${err instanceof Error ? err.message : err}`);
      return false;
    }
  }

  async testNtfy(cfg: {
    topic: string;
    server?: string | null;
    token?: string | null;
  }): Promise<{ success: boolean; error?: string }> {
    const adminCfg = await this.getAdminNtfyConfig();
    const url = resolveNtfyUrl(adminCfg, { topic: cfg.topic, server: cfg.server ?? null, token: cfg.token ?? null });
    if (!url) return { success: false, error: 'Could not resolve ntfy URL' };
    try {
      const sent = await this.sendNtfy(url, cfg.token ?? null, {
        event: 'test',
        title: 'Test Notification',
        body: 'This is a test notification from TREK. If you received this, your ntfy configuration is working correctly.',
      });
      return sent ? { success: true } : { success: false, error: 'Failed to send ntfy notification' };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
    }
  }
}
