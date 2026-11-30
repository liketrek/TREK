import { readEnv } from '../../app-config';
import { RuntimeEnvService } from '../app-config/runtime-env.service';
import { APP_SETTINGS, type AppSettingDef, type AppSettingKey } from './app-settings.registry';
import { byCodeUnit } from './compare';
import { SetMetadata } from '@nestjs/common';

/** Metadata key `@ManagedForbidden()` writes. */
export const MANAGED_FORBIDDEN = 'trek:managed-forbidden';

/**
 * The one 403 body a managed instance returns, shared by REST and MCP.
 *
 * Deliberately a single constant rather than a per-route message. DEMO_MODE grew
 * two texts for the same condition — 'Uploads are disabled in demo mode. Self-host
 * TREK for full functionality.' on REST and 'Write operations are disabled in demo
 * mode.' on MCP — and now neither can be changed without hunting for the other.
 *
 * It says who owns the setting and stops there. A caller learns that the value is
 * not theirs to change, which is all they can act on; the reason belongs to
 * whoever runs the install, not in an API response.
 */
export const MANAGED_FORBIDDEN_ERROR = {
  error: 'This is configured by the operator of this instance.',
  code: 'MANAGED_FORBIDDEN',
} as const;

/**
 * Marks a route as unavailable while the instance is centrally administered.
 *
 * The reason is mandatory and is for the next reader of the source, not for the
 * client: it records why this particular surface cannot be left to the instance
 * admin. Without it the marks turn into a list nobody can audit, which is how
 * the path lists this codebase has already replaced once went stale.
 *
 * `enforcedInHandler` is for multipart routes. A guard throws before the parser
 * has drained the body and the client gets an ECONNRESET instead of the 403
 * (PROFILE-015), so those handlers call `isManagedBlocked` themselves. They
 * still carry the marker, because the boot gate inventories markers and a route
 * missing from that inventory is exactly what nobody notices.
 */
export const ManagedForbidden = (reason: string, opts?: { enforcedInHandler?: true; allowHostedAssistant?: true }) =>
  SetMetadata(MANAGED_FORBIDDEN, {
    reason,
    enforcedInHandler: opts?.enforcedInHandler === true,
    ...(opts?.allowHostedAssistant ? { allowHostedAssistant: true } : {}),
  });

/**
 * The handler-side flavour of the guard below.
 *
 * Needed because a guard throws before the multipart parser has drained the
 * request body, which leaves the client with an ECONNRESET instead of the 403
 * (PROFILE-015, and the reason `isDemoWriteBlocked` is a function too). Upload
 * routes call this after the interceptor instead of carrying the decorator.
 */
export function isManagedBlocked(env: RuntimeEnvService): boolean {
  return env.isManaged();
}

export function isManagedAssistantBlocked(env: RuntimeEnvService): boolean {
  return env.isManaged() && !env.env().managed.assistant;
}

/**
 * The settings a centrally administered install does not hand to its admin,
 * because the value belongs to whoever operates it.
 *
 * One list rather than a condition repeated at each write path. Several of
 * these are reachable through more than one route — the SMTP block and the
 * WebAuthn pair share a handler with keys the admin does own, and the llm_*
 * family is writable through per-user settings, the instance defaults and the
 * addon config alike — so a route-level refusal would be both too coarse and
 * incomplete.
 *
 * The three users-table columns are in here too. They are not settings keys,
 * but the filter matches on name and they are the same kind of value, so
 * splitting them into a second mechanism would only mean two things to forget.
 *
 * mapbox_access_token is in here for the same reason as the rest, though it is
 * the one that reaches the browser: a managed instance ships with the operator's
 * public pk.* token, injected when the settings are read, and a per-user value
 * saved over it would only break the map for that user.
 *
 * carto_api_key is the same shape, injected on read and public in the browser,
 * and it is the operator's for one more reason: the key is registered to
 * whoever runs the instance, and CARTO's terms hold that account answerable for
 * the tiles it fetches.
 */
export const MANAGED_LOCKED_SETTING_KEYS = [
  // The operator's for the same reason maps_api_key is: Amap bills the account
  // the key belongs to, and on a managed install that account is theirs.
  'amap_api_key',
  'carto_api_key',
  'llm_api_key',
  'llm_base_url',
  'llm_model',
  'llm_multimodal',
  'llm_provider',
  // The booking mail import: whether a plan includes it is the operator's call (never on Start),
  // and so is how mail reaches the install (the TREK Cloud relay) and the address it is sent to.
  'mail_ingest_address_template',
  'mail_ingest_ai_per_user_daily',
  'mail_ingest_enabled',
  'mail_ingest_imap_host',
  'mail_ingest_imap_mailbox',
  'mail_ingest_imap_pass',
  'mail_ingest_imap_port',
  'mail_ingest_imap_tls',
  'mail_ingest_imap_user',
  'mail_ingest_transport',
  'mail_ingest_webhook_secret',
  'mapbox_access_token',
  'maps_api_key',
  // Whether the login page waits or goes straight to the provider is part of the
  // operator's single sign-on, like oidc_login itself (#2925).
  'oidc_auto_redirect',
  'oidc_login',
  'oidc_registration',
  'openweather_api_key',
  // Place search and routing are the operator's on a managed install: the
  // services, their allowance and who answers come with the instance.
  'places_provider',
  'routing_base_url',
  'routing_valhalla_provider',
  // The operator issues a managed install its key through TREK_SERVICES_KEY.
  'service_key',
  'smtp_from',
  'smtp_host',
  'smtp_pass',
  'smtp_port',
  'smtp_skip_tls_verify',
  'smtp_user',
  'unsplash_api_key',
  'valhalla_base_url',
  'webauthn_origins',
  'webauthn_rp_id',
] as const;

/**
 * The locked names that are columns on `users` rather than settings keys, so
 * the assignment test can tell "deliberately outside both source lists" from
 * "somebody removed a key and left the assignment behind".
 */
export const MANAGED_LOCKED_PROFILE_KEYS = [
  'maps_api_key',
  'openweather_api_key',
  'unsplash_api_key',
  'amap_api_key',
] as const;

/**
 * The settings that stay with the instance admin in every mode.
 *
 * Listed explicitly rather than derived as "everything not locked", so that a
 * key added to either source list belongs to neither set until somebody
 * decides. That is what MANAGED-KEYS-001 checks, and it is the only mechanism
 * here that still works a year from now.
 */
export const MANAGED_CUSTOMER_KEYS = [
  'admin_ntfy_server',
  'admin_ntfy_token',
  'admin_ntfy_topic',
  'admin_webhook_url',
  'allow_registration',
  'allowed_file_types',
  'atlas_compare_enabled',
  'blur_booking_codes',
  'dark_mode',
  'default_currency',
  'distance_unit',
  'flight_live_enabled',
  'map_provider',
  'map_tile_url',
  'mapbox_3d_enabled',
  'mapbox_quality_mode',
  'mapbox_style',
  'maplibre_style',
  'notification_channels',
  'notify_trip_reminder',
  'passkey_login',
  'password_login',
  'password_registration',
  'require_mfa',
  'temperature_unit',
  'time_format',
  'week_start',
  'date_format',
] as const;

const LOCKED = new Set<string>(MANAGED_LOCKED_SETTING_KEYS);

/** Whether this single key is the operator's to set. */
export function isManagedLockedKey(key: string): boolean {
  return LOCKED.has(key);
}

/**
 * Splits a write body into what the caller may set and what the operator owns.
 *
 * Reports the blocked names instead of throwing, and that is the whole point:
 * the admin settings tab saves SMTP and the registration toggles in one
 * request, so refusing the request would take the toggles away with the SMTP
 * block. The caller keeps working, the locked values keep their stored value,
 * and the response says which names were skipped.
 */
export function splitManagedKeys<T extends Record<string, unknown>>(
  body: T,
  managed: boolean,
): { allowed: Partial<T>; blocked: string[] } {
  if (!managed) return { allowed: body, blocked: [] };

  const allowed: Partial<T> = {};
  const blocked: string[] = [];
  for (const [key, value] of Object.entries(body)) {
    if (LOCKED.has(key)) blocked.push(key);
    else (allowed as Record<string, unknown>)[key] = value;
  }
  return { allowed, blocked: blocked.sort(byCodeUnit) };
}

/**
 * Admin form switches an environment variable holds once it is set. The
 * variable wins over the stored value anyway (resolveAppSetting), so the form
 * shows the variable's value and a save leaves the stored one alone instead of
 * pretending to change what still applies. SMTP keeps its old behaviour.
 */
const ENV_LOCKED_ADMIN_KEYS: readonly AppSettingKey[] = ['flight_live_enabled'];

/** The value the environment pins a switch to, or null while it is unset. */
function envValue(key: AppSettingKey): string | null {
  return (APP_SETTINGS[key] as AppSettingDef).env?.(readEnv()) || null;
}

/** The env-held switches the write body sends, which the save skips and reports like the operator's keys. */
export function envLockedKeys(body: Record<string, unknown>): string[] {
  return ENV_LOCKED_ADMIN_KEYS.filter((key) => body[key] !== undefined && envValue(key) !== null);
}

/**
 * The admin form's values with every env-held switch set to the value that
 * applies, and `env_override_<key>` beside it so the form can show the switch
 * locked (the shape of `env_override_oidc_only` in the app config).
 */
export function withEnvLocks(values: Record<string, string>): Record<string, string> {
  const out = { ...values };
  for (const key of ENV_LOCKED_ADMIN_KEYS) {
    const value = envValue(key);
    if (value === null) continue;
    out[key] = value;
    out[`env_override_${key}`] = value;
  }
  return out;
}
