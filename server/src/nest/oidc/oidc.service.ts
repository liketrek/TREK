import { readEnv, getAppUrl } from '../../app-config';
import { AppSettings } from '../../db/entities/AppSettings.entity';
import { InviteTokens } from '../../db/entities/InviteTokens.entity';
import { Users } from '../../db/entities/Users.entity';
import type { AppSettingsRepository } from '../../db/repositories/AppSettings.repository';
import type { InviteTokensRepository, InviteTokenRow } from '../../db/repositories/InviteTokens.repository';
import type { UsersRepository, UserRow } from '../../db/repositories/Users.repository';
import { User } from '../../types';
import { safeFetchAdminConfigured } from '../../utils/ssrfGuard';
import { logError, logWarn } from '../audit/audit-log.logger';
import { AuthService } from '../auth/auth.service';
import { readAppSetting, resolveAppSetting, type AppSettingKey } from '../common/app-settings.registry';
import { setAuthCookie, RememberOption } from '../common/cookie';
import { decrypt_api_key, maybe_encrypt_api_key } from '../common/crypto/apiKeyCrypto';
import { UnitOfWork } from '../database/unit-of-work';
import type { SessionClient } from '../sessions/sessions.service';
import { TripMembershipService } from '../trip-membership/trip-membership.service';
import { InMemoryOidcFlowStore, OidcFlowStore, type OidcPendingState } from './oidc-flow.store';
import { sameMailbox } from './oidc-mailbox';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable, OnModuleDestroy } from '@nestjs/common';

import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import type { webcrypto } from 'crypto';
import type { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface OidcDiscoveryDoc {
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint: string;
  jwks_uri?: string;
  issuer?: string;
  _issuer?: string;
}

export interface OidcTokenResponse {
  access_token?: string;
  id_token?: string;
  token_type?: string;
}

export interface OidcUserInfo {
  sub: string;
  email?: string;
  // Standard OIDC claim. Some IdPs send it as the string "true"/"false".
  email_verified?: boolean | string;
  name?: string;
  preferred_username?: string;
  // Standard OIDC profile claim: URL of the user's profile picture.
  picture?: string;
  groups?: string[];
  roles?: string[];
  [key: string]: unknown;
}

export interface OidcConfig {
  issuer: string;
  clientId: string;
  clientSecret: string;
  displayName: string;
  discoveryUrl: string | null;
}

export interface OidcRoleResolution {
  role: 'admin' | 'user';
  /**
   * The mapping is configured but the claim it names is not in the payload, so
   * there is no verdict to act on — which is not the same as a verdict of
   * "not an admin".
   */
  claimMissing: boolean;
  claimKey: string;
  /** Claim NAMES only — the values can carry personal data and must not be logged. */
  seenKeys: string[];
}

/** What findOrCreateUser hands back so the controller can audit it with the client IP. */
export interface OidcRoleChange {
  from: 'admin' | 'user';
  to: 'admin' | 'user';
  claim: string;
}

// ---------------------------------------------------------------------------
// Constants / TTLs
// ---------------------------------------------------------------------------

/** 1 minute — the auth-code lifetime AND the controller's binding-cookie maxAge. */
export const OIDC_AUTH_CODE_TTL_MS = 60000;
const AUTH_CODE_TTL = OIDC_AUTH_CODE_TTL_MS;
const AUTH_CODE_CLEANUP = 30000; // 30 seconds
/** 5 minutes — the server-side pending-state TTL AND the controller's state-cookie maxAge. */
export const OIDC_STATE_TTL_MS = 5 * 60 * 1000;
const STATE_TTL = OIDC_STATE_TTL_MS;
const STATE_CLEANUP = 60 * 1000; // 1 minute
const DISCOVERY_TTL = 60 * 60 * 1000; // 1 hour

const FETCH_TIMEOUT_MS = 10_000;
// Discovery docs, token responses, userinfo payloads and JWKS sets are all a
// few KB; anything near this cap is not the endpoint we think it is.
const MAX_RESPONSE_BYTES = 1024 * 1024;

// 5 minute JWKS cache — short enough to pick up key rotation within a
// reasonable window, long enough that normal login flow doesn't fetch
// JWKS on every callback.
const JWKS_TTL_MS = 5 * 60 * 1000;
type JwksEntry = { keys: Array<Record<string, unknown>>; fetchedAt: number };

// ---------------------------------------------------------------------------
// Module-private pure helpers
// ---------------------------------------------------------------------------

function base64url(buf: Buffer): string {
  return buf.toString('base64url');
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

/** Constant-time compare of a presented binding secret against its stored hash. */
function bindingMatches(expectedHash: string, presented: string): boolean {
  const expected = Buffer.from(expectedHash, 'hex');
  const actual = crypto.createHash('sha256').update(presented, 'utf8').digest();
  // Both are sha256 digests, so the lengths always agree; the guard is there
  // because timingSafeEqual throws rather than returning false on a mismatch.
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

function isDiscoveryDoc(v: unknown): v is OidcDiscoveryDoc {
  if (!isRecord(v)) return false;
  if (
    typeof v.authorization_endpoint !== 'string' ||
    typeof v.token_endpoint !== 'string' ||
    typeof v.userinfo_endpoint !== 'string'
  )
    return false;
  if (v.issuer !== undefined && typeof v.issuer !== 'string') return false;
  if (v.jwks_uri !== undefined && typeof v.jwks_uri !== 'string') return false;
  return true;
}

// Same content-length pattern as transit.service.ts — structural param (the
// express Response import shadows the fetch Response type here) and the
// optional chain keeps header-less test stubs flowing through.
function assertResponseSize(res: { headers?: { get(name: string): string | null } }): void {
  const length = Number(res.headers?.get('content-length') ?? 0);
  if (length > MAX_RESPONSE_BYTES) throw new Error('OIDC response too large');
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (input.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

/**
 * The issuer a provider-signed token must name: the discovery document's
 * (trailing slashes trimmed), which with a custom discovery URL may differ from
 * the configured one, else the configured issuer. The login callback and the
 * back-channel logout both read it from here, so both accept the same issuer.
 * The lookbehind pins the trim to the start of the slash run, as in
 * getOidcConfig: this runs over an issuer read out of a fetched document.
 */
export function expectedOidcIssuer(doc: OidcDiscoveryDoc, config: Pick<OidcConfig, 'issuer'>): string {
  return (doc.issuer ?? '').replace(/(?<!\/)\/+$/, '') || config.issuer;
}

// Sanitize the OIDC `picture` claim before we store it as the avatar. Only https
// URLs are usable: the app's CSP allows https image sources but not http, and we
// render the value directly. Non-strings, non-https and oversized values (e.g. a
// large data: URI) are ignored so a user payload never carries junk. #1399
function safeOidcPicture(picture: unknown): string | null {
  if (typeof picture !== 'string') return null;
  const url = picture.trim();
  if (!url || url.length > 1024) return null;
  return /^https:\/\//i.test(url) ? url : null;
}

/**
 * `UsersRepository`'s full-row shape (`UserRow` — `role: string`, several
 * `T | null` columns) vs. the client-payload contract type `User` (`role:
 * 'admin' | 'user'`, those same columns `T | undefined`). Same mapping as
 * `auth.service.ts`/`passkey.service.ts`'s own file-local `toClientUser`
 * (Plan 3b Task 5 review, F5 precedent) — kept as a third, file-local copy
 * rather than exported/shared, matching that precedent's own reasoning.
 */
function toClientUser(row: UserRow): User {
  return {
    ...row,
    role: row.role === 'admin' ? 'admin' : 'user',
    mfa_enabled: row.mfa_enabled ?? undefined,
    must_change_password: row.must_change_password ?? undefined,
    created_at: row.created_at ?? undefined,
    updated_at: row.updated_at ?? undefined,
  };
}

/**
 * DI-native OIDC service — the legacy services/oidcService.ts folded in whole
 * (pure relocation): PKCE state, discovery, the strict id_token/JWKS
 * verification, user provisioning and the auth-code hand-off, with the
 * resolveAuthToggles bridge import replaced by the injected AuthService.
 *
 * Plan 3b Task 6: the raw SQL the service used to run directly against the
 * DB handle (O1–O18 in the plan's inventory) is now
 * `UsersRepository`/`InviteTokensRepository`/`AppSettingsRepository`
 * calls (`OidcModule`'s `forFeature([Users, InviteTokens, AppSettings])`),
 * same statements, same order, same transaction scope
 * (`.superpowers/sdd/2026-09-22-orm-phase3b/task-6-report.md`) — no
 * `DatabaseService` left in this file.
 *
 * The legacy module-level state (pending-state / auth-code maps and their two
 * sweep intervals, the discovery cache, the JWKS cache) lives on the instance:
 * nothing outside the container consumes this domain, so no bridge needs to
 * share it. The sweepers start in the constructor (legacy started them at
 * import) and are cleared in onModuleDestroy. They are pure in-process
 * `setInterval`s over in-memory `Map`s — never DB-touching, so Task 6 left
 * them untouched (verified: no `this.db`/repository reference anywhere in
 * either sweeper's closure).
 *
 * Post-migration fixes on top of the relocated legacy behavior (exchange-rates
 * precedent): every outbound fetch carries an AbortSignal timeout and a
 * content-length cap, responses are boundary-validated instead of `as`-cast
 * (getUserInfo now also refuses non-ok responses), the discovery cache is
 * keyed by URL instead of a single slot, findOrCreateUser guards the email
 * claim and re-selects the inserted user row, and the uuid/bcryptjs lazy
 * requires became top-level imports. Kept on purpose: frontendUrl's
 * case-sensitive nodeEnv compare, consumeAuthCode burning expired codes
 * before the expiry check, and the invite_exhausted reference sentinel.
 */
@Injectable()
export class OidcService implements OnModuleDestroy {
  // The pending login states and the one-time login codes live in the injected
  // OidcFlowStore (oidc-flow.store.ts): in memory today, swappable for a store
  // shared between processes.

  // Discovery document cache (1 h TTL), keyed by discovery URL so two
  // configured issuers no longer thrash a single slot.
  private readonly discoveryCache = new Map<string, { doc: OidcDiscoveryDoc; fetchedAt: number }>();

  private readonly jwksCache = new Map<string, JwksEntry>();

  // Claim names already reported as missing, so the warning is a diagnosis and
  // not a line on every login.
  private readonly warnedMissingAdminClaims = new Set<string>();

  private readonly stateSweeper: NodeJS.Timeout;
  private readonly codeSweeper: NodeJS.Timeout;

  constructor(
    private readonly auth: AuthService,
    private readonly membership: TripMembershipService,
    private readonly uow: UnitOfWork,
    @InjectRepository(Users) private readonly usersRepo: UsersRepository,
    @InjectRepository(InviteTokens) private readonly inviteTokens: InviteTokensRepository,
    @InjectRepository(AppSettings) private readonly appSettings: AppSettingsRepository,
    private readonly flows: OidcFlowStore = new InMemoryOidcFlowStore(),
  ) {
    const sweepFailed = (err: unknown) =>
      logError(`OIDC flow sweep failed: ${err instanceof Error ? err.message : String(err)}`);
    this.stateSweeper = setInterval(() => {
      this.flows.sweepStates(Date.now(), STATE_TTL).catch(sweepFailed);
    }, STATE_CLEANUP);
    this.codeSweeper = setInterval(() => {
      this.flows.sweepCodes(Date.now(), AUTH_CODE_TTL).catch(sweepFailed);
    }, AUTH_CODE_CLEANUP);
  }

  onModuleDestroy(): void {
    clearInterval(this.stateSweeper);
    clearInterval(this.codeSweeper);
  }

  async oidcLoginEnabled(): Promise<boolean> {
    return (await this.auth.resolveAuthToggles()).oidc_login;
  }

  getAppUrl() {
    return getAppUrl();
  }

  setAuthCookie(res: Response, token: string, req: Request, remember?: RememberOption) {
    setAuthCookie(res, token, req, remember);
  }

  // Creates the login state and a matching PKCE pair. The verifier stays server
  // side (in the flow store); the S256 challenge goes to the provider so PKCE-
  // required setups (e.g. Pocket ID with PKCE = required) work.
  async createState(
    redirectUri: string,
    inviteToken?: string,
    remember?: boolean,
  ): Promise<{ state: string; codeChallenge: string }> {
    const state = crypto.randomBytes(32).toString('hex');
    const codeVerifier = base64url(crypto.randomBytes(32));
    const codeChallenge = base64url(crypto.createHash('sha256').update(codeVerifier).digest());
    await this.flows.putState(state, { createdAt: Date.now(), redirectUri, inviteToken, codeVerifier, remember });
    return { state, codeChallenge };
  }

  consumeState(state: string): Promise<OidcPendingState | null> {
    return this.flows.takeState(state);
  }

  /**
   * Mint a one-time login code plus the secret that redeems it.
   *
   * The caller puts `code` in the redirect URL and `binding` in an httpOnly
   * cookie, so redeeming the code takes both halves and only the browser that
   * completed the provider handshake has both.
   */
  async createAuthCode(token: string, remember?: boolean): Promise<{ code: string; binding: string }> {
    const authCode: string = uuidv4();
    const binding = crypto.randomBytes(32).toString('base64url');
    await this.flows.putCode(authCode, { token, created: Date.now(), remember, bindingHash: sha256Hex(binding) });
    return { code: authCode, binding };
  }

  async consumeAuthCode(
    code: string,
    binding?: string,
  ): Promise<{ token: string; remember?: boolean } | { error: string }> {
    // Single use, burnt on every outcome: a code seen by someone else must not
    // survive their attempt for a second guess, and the browser that owns it can
    // simply log in again.
    const entry = await this.flows.takeCode(code);
    if (!entry) return { error: 'Invalid or expired code' };
    if (Date.now() - entry.created > AUTH_CODE_TTL) return { error: 'Code expired' };
    // Same wording as the unknown-code case on purpose — whoever presents a code
    // without its binding learns nothing about whether the code was real.
    if (!binding || !bindingMatches(entry.bindingHash, binding)) return { error: 'Invalid or expired code' };
    return { token: entry.token, remember: entry.remember };
  }

  // -------------------------------------------------------------------------
  // OIDC configuration (env + DB)
  // -------------------------------------------------------------------------

  async getOidcConfig(): Promise<OidcConfig | null> {
    // Environment first, then the setting (the register's rule), for every value.
    // Unlike isOidcConfigured this also wants the client secret: it builds the
    // config the provider is called with. The secret is stored encrypted.
    const resolve = (key: AppSettingKey) => resolveAppSetting(this.appSettings, key);
    const issuer = await resolve('oidc_issuer');
    const clientId = await resolve('oidc_client_id');
    const clientSecret =
      readEnv().oidc.clientSecret || decrypt_api_key(await readAppSetting(this.appSettings, 'oidc_client_secret'));
    const displayName = (await resolve('oidc_display_name')) || 'SSO';
    const discoveryUrl = (await resolve('oidc_discovery_url')) || null;

    if (!issuer || !clientId || !clientSecret) return null;
    // The lookbehind pins the trailing-slash strip (here and below) to the start of
    // the run — without it an issuer of nothing but slashes retries from every one.
    return { issuer: issuer.replace(/(?<!\/)\/+$/, ''), clientId, clientSecret, displayName, discoveryUrl };
  }

  // -------------------------------------------------------------------------
  // Discovery document (cached, 1 h TTL)
  // -------------------------------------------------------------------------

  async discover(issuer: string, discoveryUrl?: string | null): Promise<OidcDiscoveryDoc> {
    const url = discoveryUrl || `${issuer}/.well-known/openid-configuration`;
    const cached = this.discoveryCache.get(url);
    if (cached && Date.now() - cached.fetchedAt < DISCOVERY_TTL) {
      return cached.doc;
    }
    const res = await safeFetchAdminConfigured(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) throw new Error('Failed to fetch OIDC discovery document');
    assertResponseSize(res);
    const parsed: unknown = await res.json();
    if (!isDiscoveryDoc(parsed)) throw new Error('Invalid OIDC discovery document');
    const doc = parsed;
    // Validate that the discovery doc's issuer matches the operator-configured one.
    // When no custom discoveryUrl is set, a mismatch signals a MITM or misconfiguration
    // and we reject. When the operator explicitly overrides the discovery URL (e.g.
    // Authentik realm paths), the discovery doc's issuer is the canonical value —
    // trust it and warn rather than blocking login.
    const docIssuer = doc.issuer?.replace(/(?<!\/)\/+$/, '') ?? '';
    if (docIssuer && docIssuer !== issuer) {
      if (discoveryUrl) {
        console.warn(
          `[OIDC] Discovery doc issuer "${doc.issuer}" differs from configured OIDC_ISSUER "${issuer}". ` +
            `Using discovery doc issuer for id_token verification (custom OIDC_DISCOVERY_URL is set).`,
        );
      } else {
        throw new Error(`OIDC discovery issuer mismatch: expected "${issuer}", got "${doc.issuer}"`);
      }
    }
    doc._issuer = url;
    this.discoveryCache.set(url, { doc, fetchedAt: Date.now() });
    return doc;
  }

  // -------------------------------------------------------------------------
  // Role resolution via OIDC claims
  // -------------------------------------------------------------------------

  resolveOidcRole(userInfo: OidcUserInfo, isFirstUser: boolean): 'admin' | 'user' {
    if (isFirstUser) return 'admin';
    const adminValue = readEnv().oidc.adminValue;
    if (!adminValue) return 'user';
    const claimKey = readEnv().oidc.adminClaim;
    const claimData = userInfo[claimKey];
    if (Array.isArray(claimData)) {
      return claimData.some((v) => String(v) === adminValue) ? 'admin' : 'user';
    }
    if (typeof claimData === 'string') {
      return claimData === adminValue ? 'admin' : 'user';
    }
    return 'user';
  }

  // Same mapping, plus the third outcome its callers need: an IdP that never sent
  // the configured claim — because the scope carrying it was never requested, or
  // because the name is a typo — says nothing about this user, and must not cost
  // them a role they already have. #2364
  resolveOidcRoleDetailed(userInfo: OidcUserInfo, isFirstUser: boolean): OidcRoleResolution {
    const claimKey = readEnv().oidc.adminClaim;
    const claimMissing =
      !isFirstUser && !!readEnv().oidc.adminValue && !Object.prototype.hasOwnProperty.call(userInfo, claimKey);
    return {
      role: this.resolveOidcRole(userInfo, isFirstUser),
      claimMissing,
      claimKey,
      seenKeys: Object.keys(userInfo),
    };
  }

  // Once per claim name per process for the ordinary case: an operator who has not
  // noticed after the first login will not notice after the thousandth, and this
  // runs on a path that is hit on every single SSO login.
  //
  // A user who is stored as an admin is the exception and is never deduped. Okta
  // sends a filtered `groups` claim only when the filter matches something and
  // Entra ID drops `groups` for a user in no group at all, so on those providers
  // taking somebody out of the admin group makes the claim vanish rather than
  // arrive empty — which is exactly the login where keeping the role quiet would
  // hide a revocation that never happened. #2364
  private warnMissingAdminClaim(
    resolution: OidcRoleResolution,
    user: { id: number; username: string; role: 'admin' | 'user' } | null,
  ): void {
    const received = `Claims received: ${resolution.seenKeys.join(', ')}.`;
    const scopeHint =
      `A provider only sends a claim when one of the requested scopes carries it — add that scope to OIDC_SCOPE ` +
      `(Authentik's "entitlements", for one, rides a scope of its own).`;
    if (user?.role === 'admin') {
      console.warn(
        `[OIDC] User ${user.id} (${user.username}) is stored as an admin and the configured OIDC_ADMIN_CLAIM ` +
          `"${resolution.claimKey}" was not in their userinfo response, so the admin role is kept. Providers that omit a ` +
          `claim instead of sending it empty (Okta filtered groups, Entra ID) cannot take admin away this way — remove it ` +
          `in TREK's admin panel. ${received} ${scopeHint}`,
      );
      return;
    }
    if (this.warnedMissingAdminClaims.has(resolution.claimKey)) return;
    this.warnedMissingAdminClaims.add(resolution.claimKey);
    const consequence =
      user === null
        ? 'during registration, so the new account keeps its default role'
        : `for user ${user.id}, so their stored role is left unchanged`;
    console.warn(
      `[OIDC] The configured OIDC_ADMIN_CLAIM "${resolution.claimKey}" was not in the userinfo response ${consequence}. ` +
        `${received} ${scopeHint}`,
    );
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  frontendUrl(path: string): string {
    // Case-sensitive on purpose (legacy parity).
    const base = readEnv().app.nodeEnv === 'production' ? '' : 'http://localhost:5173';
    return base + path;
  }

  /**
   * The same session token a password login gets, through the one issuer: it
   * embeds the current password_version (so a password change or reset ends an
   * SSO session too), takes the "remember me" lifetime and claim, and records
   * the session so it can be listed and revoked.
   */
  async generateToken(user: { id: number }, remember?: boolean, client?: SessionClient): Promise<string> {
    return this.auth.generateToken({ id: user.id }, remember, client);
  }

  // -------------------------------------------------------------------------
  // Token exchange with OIDC provider
  // -------------------------------------------------------------------------

  async exchangeCodeForToken(
    doc: OidcDiscoveryDoc,
    code: string,
    redirectUri: string,
    clientId: string,
    clientSecret: string,
    codeVerifier?: string,
  ): Promise<OidcTokenResponse & { _ok: boolean; _status: number }> {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      client_secret: clientSecret,
    });
    if (codeVerifier) body.set('code_verifier', codeVerifier);
    // maxRedirects 0: following one would hand client_secret to a second host,
    // and the platform default of 'follow' does exactly that today.
    const tokenRes = await safeFetchAdminConfigured(
      doc.token_endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      },
      0,
    );
    assertResponseSize(tokenRes);
    // Error responses are still parsed on purpose — callers branch on _ok/_status.
    const parsed: unknown = await tokenRes.json();
    const tokenData: OidcTokenResponse = isRecord(parsed)
      ? { access_token: str(parsed.access_token), id_token: str(parsed.id_token), token_type: str(parsed.token_type) }
      : {};
    return { ...tokenData, _ok: tokenRes.ok, _status: tokenRes.status };
  }

  // -------------------------------------------------------------------------
  // Fetch userinfo from OIDC provider
  // -------------------------------------------------------------------------

  async getUserInfo(userinfoEndpoint: string, accessToken: string): Promise<OidcUserInfo> {
    const res = await safeFetchAdminConfigured(userinfoEndpoint, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Userinfo fetch failed: HTTP ${res.status}`);
    assertResponseSize(res);
    const parsed: unknown = await res.json();
    if (!isRecord(parsed) || typeof parsed.sub !== 'string') throw new Error('Invalid userinfo response');
    return parsed as OidcUserInfo;
  }

  // -------------------------------------------------------------------------
  // id_token verification (signature + iss + aud + exp)
  // -------------------------------------------------------------------------

  private async fetchJwks(jwksUri: string): Promise<Array<Record<string, unknown>>> {
    const cached = this.jwksCache.get(jwksUri);
    if (cached && Date.now() - cached.fetchedAt < JWKS_TTL_MS) return cached.keys;
    const res = await safeFetchAdminConfigured(jwksUri, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`JWKS fetch failed: HTTP ${res.status}`);
    assertResponseSize(res);
    const json: unknown = await res.json();
    const keys = isRecord(json) && Array.isArray(json.keys) ? json.keys.filter(isRecord) : [];
    this.jwksCache.set(jwksUri, { keys, fetchedAt: Date.now() });
    return keys;
  }

  /**
   * Verify an OIDC id_token end-to-end: signature against the provider's
   * JWKS, issuer match, audience match, and exp/nbf. Does NOT verify a
   * nonce — the server doesn't currently send one in the auth request;
   * when that's added, pass the expected nonce here and check `claims.nonce`.
   *
   * Returning the claims lets callers cross-check `sub` / `email` against
   * the userinfo response. A mismatch would mean the provider's userinfo
   * endpoint is speaking for a different subject than the id_token — a
   * classic IdP-side compromise signal worth refusing login over.
   */
  async verifyIdToken(
    idToken: string,
    doc: OidcDiscoveryDoc,
    clientId: string,
    expectedIssuer: string,
  ): Promise<{ ok: true; claims: Record<string, unknown> } | { ok: false; error: string }> {
    const verified = await this.verifyProviderJwt(idToken, doc, clientId, expectedIssuer);
    return verified.ok ? { ok: true, claims: verified.claims } : verified;
  }

  /**
   * The verification every JWT the provider signs goes through: the id_token
   * at login and the logout token of a back-channel logout. The signature is
   * checked against the provider's JWKS with the algorithm the header names,
   * which must be one of the asymmetric ones (never `none`, never an HMAC the
   * client secret could forge), then the audience, `exp` and `nbf`, then the
   * issuer. Answers the header too, so a caller can check its `typ`.
   *
   * `clockToleranceSec` widens the `exp`/`nbf` checks for a token that travels
   * between two hosts' clocks; the login leaves it at zero, as it always was.
   */
  async verifyProviderJwt(
    token: string,
    doc: OidcDiscoveryDoc,
    clientId: string,
    expectedIssuer: string,
    clockToleranceSec = 0,
  ): Promise<
    | { ok: true; claims: Record<string, unknown>; header: { kid?: string; alg?: string; typ?: unknown } }
    | { ok: false; error: string }
  > {
    if (!doc.jwks_uri) return { ok: false, error: 'no_jwks_uri' };
    const parts = token.split('.');
    if (parts.length !== 3) return { ok: false, error: 'malformed_token' };

    let header: { kid?: string; alg?: string; typ?: unknown };
    try {
      header = JSON.parse(base64UrlDecode(parts[0]!).toString('utf8'));
    } catch {
      return { ok: false, error: 'bad_header' };
    }
    if (!isRecord(header)) return { ok: false, error: 'bad_header' };

    const alg = header.alg;
    if (!alg || !/^(RS256|RS384|RS512|ES256|ES384|ES512|PS256|PS384|PS512)$/.test(alg)) {
      return { ok: false, error: 'unsupported_alg' };
    }

    let keys: Array<Record<string, unknown>>;
    try {
      keys = await this.fetchJwks(doc.jwks_uri);
    } catch {
      return { ok: false, error: 'jwks_fetch_failed' };
    }

    // When the token carries a `kid`, refuse to fall back to any other
    // key in the JWKS — a mismatch means the token was signed with a key
    // the provider no longer publishes, and we should reject rather than
    // mask the failure by trying another key.
    const jwk = header.kid ? keys.find((k) => k['kid'] === header.kid) : keys[0];
    if (!jwk) return { ok: false, error: 'no_matching_key' };

    let publicKey;
    try {
      // Node 16+ understands JWK directly; no PEM conversion library needed —
      // JsonWebKey carries an unknown-valued index signature, so the record
      // narrows without an any-cast.
      publicKey = crypto.createPublicKey({ key: jwk as webcrypto.JsonWebKey, format: 'jwk' });
    } catch {
      return { ok: false, error: 'key_import_failed' };
    }

    let claims: Record<string, unknown>;
    try {
      const verified = jwt.verify(token, publicKey, {
        algorithms: [alg as jwt.Algorithm],
        audience: clientId,
        ...(clockToleranceSec > 0 ? { clockTolerance: clockToleranceSec } : {}),
      });
      claims = typeof verified === 'string' ? {} : (verified as Record<string, unknown>);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'verify_failed';
      return { ok: false, error: `signature_or_claim_mismatch: ${msg}` };
    }

    // Normalize trailing slash before issuer comparison — some IdPs (e.g. Authentik)
    // include a trailing slash in the id_token iss claim.
    const tokenIssuer = typeof claims['iss'] === 'string' ? claims['iss'].replace(/(?<!\/)\/+$/, '') : '';
    if (tokenIssuer !== expectedIssuer) {
      return { ok: false, error: `signature_or_claim_mismatch: jwt issuer invalid. expected: ${expectedIssuer}` };
    }

    return { ok: true, claims, header };
  }

  // -------------------------------------------------------------------------
  // Find or create user by OIDC sub / email
  // -------------------------------------------------------------------------

  /**
   * The claim a new account's username comes from (#1677). OIDC_USERNAME_CLAIM
   * names one, typically `preferred_username` for providers whose `name` is the
   * full "Jane Doe"; when it is unset, or the provider leaves that claim empty,
   * the old order applies. Only read when an account is created: a username the
   * user has changed since is never overwritten on a later login.
   */
  private usernameSource(userInfo: OidcUserInfo): string | undefined {
    const claimKey = readEnv().oidc.usernameClaim;
    const claimed = claimKey ? userInfo[claimKey] : undefined;
    if (typeof claimed === 'string' && claimed.trim()) return claimed.trim();
    return userInfo.name || userInfo.preferred_username;
  }

  /**
   * A login by an account that already exists: link the OIDC identity when the
   * verified email matched it, follow the role claim, keep the OIDC avatar current.
   * Runs inside findOrCreateUser's transaction.
   */
  private async refreshLinkedUser(
    user: UserRow,
    sub: string,
    config: OidcConfig,
    userInfo: OidcUserInfo,
    picture: string | null,
  ): Promise<{ user: User; roleChange?: OidcRoleChange } | { error: string }> {
    // A row that does not carry this sub and issuer was found by its email
    // address alone. Linking requires a verified mailbox matching the row and
    // an address the account did not set itself. Check verification first so the
    // result does not tell an unverified login whether the account exists.
    if (user.oidc_sub !== sub || user.oidc_issuer !== config.issuer) {
      const emailVerified = userInfo.email_verified === true || userInfo.email_verified === 'true';
      if (!emailVerified) {
        return { error: 'email_not_verified' };
      }
      if (!(await this.mailboxMatches(user, userInfo.email?.trim() ?? ''))) {
        logWarn(
          `[OIDC] Refused to link a sign-in to user ${user.id} by email: the claimed mailbox does not match the stored mailbox.`,
        );
        return { error: 'email_link_blocked' };
      }
      if (user.email_self_asserted) {
        logWarn(
          `[OIDC] Refused to link a sign-in to user ${user.id} by email: the account set that address itself. An admin can confirm it by changing the email in the admin panel.`,
        );
        return { error: 'email_link_blocked' };
      }
      // The same provider with another subject is another person at that
      // provider, never this account under a new name.
      if (user.oidc_sub && user.oidc_issuer === config.issuer) {
        logWarn(
          `[OIDC] Refused to link a sign-in to user ${user.id} by email: it is linked to another subject of this provider. If the provider changed the subject of the same person, an admin can remove the SSO link of this user in the admin panel.`,
        );
        return { error: 'email_link_blocked' };
      }
      // Without an oidc_sub this is the account's first SSO sign-in. With one from
      // another issuer, the admin pointed the instance at a different IdP: leaving
      // the old sub and issuer on the row would keep the account pinned to a
      // provider that no longer exists (#2110).
      await this.usersRepo.linkOidcIdentity(user.id, sub, config.issuer);
      user = { ...user, oidc_sub: sub, oidc_issuer: config.issuer };
    }
    // Update role based on OIDC claims on every login (if claim mapping is configured)
    let roleChange: OidcRoleChange | undefined;
    if (readEnv().oidc.adminValue) {
      const resolution = this.resolveOidcRoleDetailed(userInfo, false);
      const newRole = resolution.role;
      if (resolution.claimMissing) {
        this.warnMissingAdminClaim(resolution, {
          id: user.id,
          username: user.username,
          role: user.role === 'admin' ? 'admin' : 'user',
        });
      } else if (user.role !== newRole) {
        // Never let the claim-based downgrade strip the last admin. The bootstrap
        // admin (first SSO user) usually doesn't carry the admin claim, so a forced
        // re-login — e.g. after a JWT-secret rotation — would otherwise demote it and
        // lock an OIDC-only instance out for good. #1274
        const demotingLastAdmin =
          user.role === 'admin' && newRole !== 'admin' && (await this.usersRepo.countAdmins()) <= 1;
        if (demotingLastAdmin) {
          console.warn(
            `[OIDC] Kept admin role for user ${user.id}: their OIDC claims map to '${newRole}', but they are the only admin — demoting would lock the instance out.`,
          );
        } else {
          await this.usersRepo.setRole(user.id, newRole);
          roleChange = { from: user.role === 'admin' ? 'admin' : 'user', to: newRole, claim: resolution.claimKey };
          user = { ...user, role: newRole };
        }
      }
    }
    // Keep the avatar in sync with the OIDC picture, but never clobber a custom
    // upload: only touch it when empty or when the current value is itself an OIDC
    // picture URL, so the picture refreshes on each login without overriding an
    // uploaded one. #1399
    //
    // "In sync" includes the provider having no picture for this user any more. That
    // is what a provider switch looks like from here, and the old value points at a
    // host this instance no longer talks to, so it renders as a broken image forever
    // (#2110). An uploaded avatar is a bare filename and stays untouched either way.
    const avatarIsOidc = !!user.avatar && /^https:\/\//i.test(user.avatar);
    if (picture ? picture !== user.avatar && (!user.avatar || avatarIsOidc) : avatarIsOidc) {
      await this.usersRepo.setAvatarRaw(user.id, picture);
      user = { ...user, avatar: picture };
    }
    return { user: toClientUser(user), roleChange };
  }

  /**
   * The local part must match exactly, unless the folded address names this
   * account alone: addresses stored before mailbox checks were lowercased, and
   * providers differ in the case they send.
   */
  private async mailboxMatches(user: UserRow, claimed: string): Promise<boolean> {
    if (sameMailbox(user.email, claimed)) return true;
    return sameMailbox(user.email, claimed, true) && (await this.usersRepo.findIdByEmailCI(claimed, user.id)) === null;
  }

  /** @txIndependent An existing-account refresh returns before registration. A lookup with no account writes nothing. */
  async findOrCreateUser(
    userInfo: OidcUserInfo,
    config: OidcConfig,
    inviteToken?: string,
  ): Promise<{ user: User; roleChange?: OidcRoleChange; created?: true } | { error: string }> {
    // Defense-in-depth for direct callers — the controller redirects on a
    // missing email before it ever calls this; the same code flows through its
    // `oidc_error=' + result.error` pass-through if reached here.
    if (!userInfo.email) return { error: 'no_email' };
    const email = userInfo.email.trim();
    const name = this.usernameSource(userInfo) || email.toLowerCase().split('@')[0];
    const sub = userInfo.sub;
    const picture = safeOidcPicture(userInfo.picture);

    const linked = await this.uow.transactional(async () => {
      // The folded lookup finds candidates and blocks duplicate registration.
      // Only a matching mailbox can authorize a new identity link.
      const user =
        (await this.usersRepo.findByOidcIdentity(sub, config.issuer)) ?? (await this.usersRepo.findByEmailCI(email));
      return user ? this.refreshLinkedUser(user, sub, config, userInfo, picture) : null;
    });
    if (linked) return linked;

    // --- New user registration ---
    const userCount = await this.usersRepo.countNonGuest();
    const isFirstUser = userCount === 0;

    let validInvite: InviteTokenRow | null = null;
    if (inviteToken) {
      validInvite = await this.inviteTokens.findByToken(inviteToken);
      if (validInvite) {
        if (validInvite.max_uses > 0 && validInvite.used_count >= validInvite.max_uses) validInvite = null;
        if (validInvite?.expires_at && new Date(validInvite.expires_at) < new Date()) validInvite = null;
      }
    }

    if (!isFirstUser && !validInvite) {
      const { oidc_registration } = await this.auth.resolveAuthToggles();
      if (!oidc_registration) {
        return { error: 'registration_disabled' };
      }
    }

    // Same three outcomes as above; a missing claim here means the account is
    // created with the role it would have had without any mapping at all.
    const resolution = this.resolveOidcRoleDetailed(userInfo, isFirstUser);
    if (resolution.claimMissing) this.warnMissingAdminClaim(resolution, null);
    const role = resolution.role;
    const randomPass = crypto.randomBytes(32).toString('hex');
    const hash = bcrypt.hashSync(randomPass, 10);

    // Username: sanitize and avoid collisions. Keep dots — they are valid in
    // usernames (see the ^[a-zA-Z0-9_.-]+$ validation in authService) and common
    // in OIDC name claims like "first.last".
    let username = name.replace(/[^a-zA-Z0-9_.-]/g, '').substring(0, 30) || 'user';
    const existingId = await this.usersRepo.findIdByUsernameCIAny(username);
    if (existingId !== null) username = `${username}_${Date.now() % 10000}`;

    // Atomic registration: if an invite was presented, the increment IS
    // the capacity check — UPDATE matches zero rows the moment another
    // concurrent callback wins the last slot, and the transaction aborts
    // the user INSERT. Without this, two parallel OIDC callbacks could
    // both pass the earlier SELECT-based check and each create a user.
    const inviteRaceError = new Error('invite_exhausted');
    // The first account becomes the admin. The count above decided that outside any
    // transaction, so it is read again in the one that inserts: two first sign-ins at
    // once would otherwise both become admin. The one that lost starts over and is
    // then an ordinary registration.
    const firstUserRaceError = new Error('first_user_taken');
    try {
      const insertedId = await this.uow.transactional(async () => {
        if (isFirstUser && (await this.usersRepo.countNonGuest()) > 0) throw firstUserRaceError;
        if (validInvite) {
          const updated = await this.inviteTokens.incrementUsedCount(validInvite.token);
          if (!updated) throw inviteRaceError;
        }
        const created = await this.usersRepo.insertUser({
          username,
          email,
          password_hash: hash,
          role,
          first_seen_version: readEnv().app.appVersion || '0.0.0',
          oidc_sub: sub,
          oidc_issuer: config.issuer,
          avatar: picture,
        });
        // Trip-bound invite (#1402): auto-add the new SSO user to the trip inside the
        // same atomic step as the invite consume. Idempotent + owner-safe.
        if (validInvite?.trip_id) {
          await this.membership.joinTripAsMember(
            Number(validInvite.trip_id),
            Number(created.id),
            validInvite.created_by ?? null,
          );
        }
        return created.id;
      });
      // Re-select so the returned User carries the real row (password_version,
      // is_guest, created_at, …) instead of a hand-built partial — same shape
      // the existing-user branch returns. A separate read after the transaction
      // resolves (not `insertUser`'s own internal read-back), mirroring the
      // legacy INSERT-then-reselect structure exactly.
      const created = await this.usersRepo.findById(insertedId);
      if (!created) throw new Error('findOrCreateUser: read-back after insert found no row');
      // The one branch that makes an account. The caller writes the registration row
      // off this, so it has to be set here and nowhere else.
      return { user: toClientUser(created), created: true };
    } catch (err) {
      if (err === firstUserRaceError) return this.findOrCreateUser(userInfo, config, inviteToken);
      if (err === inviteRaceError) {
        console.warn(
          `[OIDC] Invite token ${inviteToken?.slice(0, 8)}... exhausted — concurrent callback won the last slot`,
        );
        return { error: 'registration_disabled' };
      }
      throw err;
    }
  }

  // -------------------------------------------------------------------------
  // Update last_login timestamp
  // -------------------------------------------------------------------------

  async touchLastLogin(userId: number): Promise<void> {
    await this.usersRepo.touchLastLogin(userId);
  }

  // ── OIDC settings ──────────────────────────────────────────────────────────
  // Moved here from AdminService, which held the SQL for a domain that already had a
  // module of its own. The lockout guard below is the reason this cannot be a plain
  // settings write: removing the SSO config while password login is off would lock
  // every user out of the instance.

  async getOidcSettings() {
    const get = async (key: AppSettingKey) => (await readAppSetting(this.appSettings, key)) || '';
    const secret = decrypt_api_key(await get('oidc_client_secret'));
    return {
      issuer: await get('oidc_issuer'),
      client_id: await get('oidc_client_id'),
      client_secret_set: !!secret,
      display_name: await get('oidc_display_name'),
      oidc_only: (await get('oidc_only')) === 'true',
      discovery_url: await get('oidc_discovery_url'),
    };
  }

  async updateOidcSettings(data: {
    issuer?: string;
    client_id?: string;
    client_secret?: string;
    display_name?: string;
    discovery_url?: string;
  }): Promise<{ error?: string; status?: number; success?: boolean }> {
    const set = (key: string, val: string) => this.appSettings.setValue(key, val || '');
    // All five writes are one SSO config — a partial apply would leave the
    // instance with an issuer but no client id (or vice versa).
    const saved = await this.uow.transactional(async () => {
      // Lockout prevention: can't remove OIDC config when password login is disabled.
      // Read in the transaction that writes, so a concurrent save that switches
      // password login off cannot slip between the check and the removal.
      if ((data.issuer === '' || data.client_id === '') && !(await this.auth.resolveAuthToggles()).password_login) {
        return false;
      }
      await set('oidc_issuer', data.issuer ?? '');
      await set('oidc_client_id', data.client_id ?? '');
      if (data.client_secret !== undefined)
        await set('oidc_client_secret', maybe_encrypt_api_key(data.client_secret) ?? '');
      await set('oidc_display_name', data.display_name ?? '');
      await set('oidc_discovery_url', data.discovery_url ?? '');
      return true;
    });
    if (!saved) {
      return {
        error: 'Cannot remove SSO configuration while password login is disabled. Enable password login first.',
        status: 400,
      };
    }
    return { success: true };
  }
}
