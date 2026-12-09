import type { AppSettingsRepository } from '../../../src/db/repositories/AppSettings.repository';
import {
  WebauthnConfigService,
  originWithinRpScope,
  passkeyVerificationOrigins,
} from '../../../src/nest/auth-core/webauthn-config.service';
import { Logger } from '@nestjs/common';

import { assert, describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

/**
 * webauthn-config.service.test.ts
 *
 * The RP-ID / allowed-origin resolver is the single highest-risk piece of the
 * passkey feature: a wrong RP ID permanently bricks every enrolled credential.
 * These tests pin the security-relevant rules — config wins over APP_URL, bare
 * IPs are rejected, localhost dev uses the browser (Vite) origin, and the
 * resolver NEVER reads request headers.
 */

// The real getAppUrl() NEVER returns an empty string — with nothing configured
// it falls back to `http://localhost:{PORT}` (app-url.ts). The mock default
// mirrors that; a '' default here once hid the #2147 phantom-config bug.
const { settingsStore, appUrlRef } = vi.hoisted(() => ({
  settingsStore: new Map<string, string>(),
  appUrlRef: { value: 'http://localhost:3001' },
}));

vi.mock('../../../src/app-config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../src/app-config')>();
  return { ...actual, getAppUrl: () => appUrlRef.value };
});

// Injected instead of vi.mocking src/db/database (Plan 3b Task 1: the service
// now takes an AppSettingsRepository, not DatabaseService): the service reads
// exactly one method (`getValue`), so a fake repository over the same real
// Map keeps the suite free of a schema and states the only contact the
// resolver has, unchanged from the DatabaseService-stub version.
const appSettings = {
  getValue: async (key: string) => settingsStore.get(key) ?? null,
} as unknown as AppSettingsRepository;

const svc = new WebauthnConfigService(appSettings);

beforeEach(() => {
  settingsStore.clear();
  appUrlRef.value = 'http://localhost:3001';
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('WebauthnConfigService.resolve', () => {
  it('WAC-001: derives the RP ID and single origin from a real APP_URL domain', async () => {
    appUrlRef.value = 'https://trek.example.org';
    const cfg = await svc.resolve();
    expect(cfg).not.toBeNull();
    expect(cfg!.rpID).toBe('trek.example.org');
    expect(cfg!.origins).toEqual(['https://trek.example.org']);
    expect(cfg!.explicitOrigins).toBe(false); // derived, not operator-supplied
    expect(await svc.isConfigured()).toBe(true);
  });

  it('WAC-002: returns null for a bare-IP host (IPs are not valid RP IDs)', async () => {
    appUrlRef.value = 'http://192.168.1.50:3001';
    expect(await svc.resolve()).toBeNull();
    expect(await svc.isConfigured()).toBe(false);
  });

  it('WAC-003: nothing configured resolves to the localhost dev fallback (#2147)', async () => {
    // getAppUrl() never yields '' — an unconfigured instance lands on
    // http://localhost:{PORT}, so resolve() returns the localhost dev config.
    // The remote-origin guard for that phantom config lives in PasskeyService.
    const cfg = await svc.resolve();
    expect(cfg!.rpID).toBe('localhost');
    expect(cfg!.explicitOrigins).toBe(false);
    expect(await svc.isConfigured()).toBe(true);
  });

  it('WAC-004: localhost dev uses the browser (Vite :5173) origin, not just the API port', async () => {
    appUrlRef.value = 'http://localhost:3001';
    const cfg = await svc.resolve();
    expect(cfg!.rpID).toBe('localhost');
    expect(cfg!.origins).toContain('http://localhost:5173');
    expect(cfg!.origins).toContain('http://localhost:3001');
  });

  it('WAC-005: an explicit webauthn_rp_id app-setting overrides APP_URL', async () => {
    appUrlRef.value = 'https://internal.example.org';
    settingsStore.set('webauthn_rp_id', 'public.example.org');
    settingsStore.set('webauthn_origins', 'https://public.example.org');
    const cfg = await svc.resolve();
    expect(cfg!.rpID).toBe('public.example.org');
    expect(cfg!.origins).toEqual(['https://public.example.org']);
    expect(cfg!.explicitOrigins).toBe(true);
  });

  it('WAC-006: webauthn_origins is parsed as a comma-separated, trimmed list', async () => {
    settingsStore.set('webauthn_rp_id', 'example.org');
    settingsStore.set('webauthn_origins', 'https://a.example.org , https://b.example.org/');
    const cfg = await svc.resolve();
    expect(cfg!.origins).toEqual(['https://a.example.org', 'https://b.example.org']);
  });

  it('WAC-007: the WEBAUTHN_RP_ID env var takes priority', async () => {
    vi.stubEnv('WEBAUTHN_RP_ID', 'env.example.org');
    vi.stubEnv('WEBAUTHN_ORIGINS', 'https://env.example.org');
    appUrlRef.value = 'https://ignored.example.org';
    const cfg = await svc.resolve();
    expect(cfg!.rpID).toBe('env.example.org');
    expect(cfg!.origins).toEqual(['https://env.example.org']);
  });

  it('WAC-008: a configured RP ID with no origins falls back to the APP_URL origin', async () => {
    appUrlRef.value = 'https://trek.example.org';
    settingsStore.set('webauthn_rp_id', 'trek.example.org');
    const cfg = await svc.resolve();
    expect(cfg!.origins).toEqual(['https://trek.example.org']);
    expect(cfg!.explicitOrigins).toBe(false); // the origin list itself is still derived
  });

  it('WAC-009: an operator flipping the RP ID at runtime takes effect on the next resolve', async () => {
    appUrlRef.value = 'https://trek.example.org';
    expect((await svc.resolve())!.rpID).toBe('trek.example.org');

    settingsStore.set('webauthn_rp_id', 'moved.example.org');

    expect((await svc.resolve())!.rpID).toBe('moved.example.org');
  });

  it('WAC-010: the WEBAUTHN_ORIGINS env var also marks the origin list explicit', async () => {
    vi.stubEnv('WEBAUTHN_RP_ID', 'env.example.org');
    vi.stubEnv('WEBAUTHN_ORIGINS', 'https://env.example.org');
    expect((await svc.resolve())!.explicitOrigins).toBe(true);
  });

  // The verifier refuses an expected origin with a path, a trailing slash or an
  // uppercase host, and an RP ID that is not lower case. Each is reduced to the
  // form the browser reports, so a value that worked before keeps working.
  it('WAC-014: configured origins are reduced to scheme, host and port, deduplicated', async () => {
    settingsStore.set('webauthn_rp_id', 'example.org');
    settingsStore.set(
      'webauthn_origins',
      'https://A.Example.org/trek/, https://a.example.org, https://b.example.org:8443/x//, http://localhost:5173/',
    );
    expect(await svc.resolve()).toMatchObject({
      origins: ['https://a.example.org', 'https://b.example.org:8443', 'http://localhost:5173'],
      explicitOrigins: true,
    });
  });

  it('WAC-015: the RP ID is lower-cased, from the setting and from the env var', async () => {
    settingsStore.set('webauthn_rp_id', ' Trek.Example.ORG ');
    expect(await svc.resolve()).toMatchObject({ rpID: 'trek.example.org' });

    vi.stubEnv('WEBAUTHN_RP_ID', 'ENV.example.org');
    expect(await svc.resolve()).toMatchObject({ rpID: 'env.example.org' });
  });

  it('WAC-016: an APP_URL with a path, a trailing slash or an uppercase host derives its origin', async () => {
    appUrlRef.value = 'https://Trek.Example.org/app/';
    expect(await svc.resolve()).toMatchObject({
      rpID: 'trek.example.org',
      origins: ['https://trek.example.org'],
      explicitOrigins: false,
    });
  });

  it('WAC-017: an origin that does not parse is dropped and named in a warning; other schemes are kept', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    settingsStore.set('webauthn_rp_id', 'example.org');
    settingsStore.set('webauthn_origins', 'example.org, https://example.org, android:apk-key-hash:abc123');
    expect(await svc.resolve()).toMatchObject({ origins: ['https://example.org', 'android:apk-key-hash:abc123'] });
    expect(warn).toHaveBeenCalledWith('Ignoring passkey origins that are not valid URLs: example.org');
    warn.mockRestore();
  });

  it('WAC-018: an explicit list with no parseable origin leaves passkeys unconfigured instead of falling back', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    appUrlRef.value = 'https://trek.example.org';
    settingsStore.set('webauthn_origins', 'trek.example.org');
    expect(await svc.resolve()).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe('passkeyVerificationOrigins', () => {
  it('WAC-019: keeps the application origin when the relying party ID is shared', async () => {
    appUrlRef.value = 'https://trek.example.org';
    settingsStore.set('webauthn_rp_id', 'example.org');
    const config = await svc.resolve();
    assert(config);

    expect(passkeyVerificationOrigins(config, 'https://example.org')).toEqual(['https://trek.example.org']);
    expect(passkeyVerificationOrigins(config, 'https://trek.example.org')).toEqual(['https://trek.example.org']);
  });

  it('WAC-020: tolerates a proxy scheme and port on the configured RP host', async () => {
    appUrlRef.value = 'http://trek.example.org:3001';
    const config = await svc.resolve();
    assert(config);

    expect(passkeyVerificationOrigins(config, 'https://trek.example.org:8443')).toEqual([
      'http://trek.example.org:3001',
      'https://trek.example.org:8443',
    ]);
    expect(passkeyVerificationOrigins(config, 'https://other.trek.example.org')).toEqual(config.origins);
    expect(passkeyVerificationOrigins(config, 'https://unrelated.example.net')).toEqual(config.origins);
    expect(passkeyVerificationOrigins(config, null)).toEqual(config.origins);
  });

  it('WAC-021: applies an explicit list exactly, including its ports', async () => {
    settingsStore.set('webauthn_rp_id', 'example.org');
    settingsStore.set('webauthn_origins', 'https://example.org, https://trek.example.org');
    const config = await svc.resolve();
    assert(config);

    expect(passkeyVerificationOrigins(config, 'https://example.org:8443')).toEqual([
      'https://example.org',
      'https://trek.example.org',
    ]);
  });
});

// The scope rule mirrors what the browser enforces for a ceremony: https-only
// (http for loopback dev), hostname equal to the RP ID or a subdomain of it.
// Anything laxer would weaken origin binding, so each edge is pinned.
describe('originWithinRpScope', () => {
  it('WAC-011: accepts the RP domain and its subdomains over https', () => {
    expect(originWithinRpScope('https://trek.example.org', 'trek.example.org')).toBe(true);
    expect(originWithinRpScope('https://app.trek.example.org', 'trek.example.org')).toBe(true);
    expect(originWithinRpScope('https://trek.example.org:8443', 'trek.example.org')).toBe(true);
  });

  it('WAC-012: rejects http on a non-localhost host, but allows loopback dev', () => {
    expect(originWithinRpScope('http://trek.example.org', 'trek.example.org')).toBe(false);
    expect(originWithinRpScope('http://localhost:5173', 'localhost')).toBe(true);
    expect(originWithinRpScope('http://127.0.0.1:3001', '127.0.0.1')).toBe(true);
  });

  it('WAC-013: rejects foreign hosts, suffix tricks and garbage', () => {
    expect(originWithinRpScope('https://evil.example.net', 'trek.example.org')).toBe(false);
    // "eviltrek.example.org" is NOT a subdomain of "trek.example.org".
    expect(originWithinRpScope('https://eviltrek.example.org', 'trek.example.org')).toBe(false);
    expect(originWithinRpScope('https://trip.example.org', 'localhost')).toBe(false);
    expect(originWithinRpScope('null', 'trek.example.org')).toBe(false);
    expect(originWithinRpScope('ftp://trek.example.org', 'trek.example.org')).toBe(false);
  });
});
