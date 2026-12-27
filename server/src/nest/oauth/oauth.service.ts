import { ADDON_IDS } from '../../addons';
import { getMcpSafeUrl } from '../../app-config';
import { OauthClients } from '../../db/entities/OauthClients.entity';
import { OauthConsents } from '../../db/entities/OauthConsents.entity';
import { OauthTokens } from '../../db/entities/OauthTokens.entity';
import {
  OAUTH_CLIENT_ALLOWED_SCOPES,
  OAUTH_CLIENT_REDIRECT_URIS,
  OAUTH_CONSENT_SCOPES,
  OAUTH_TOKEN_SCOPES,
} from '../../db/json-columns';
import type { OauthClientRow, OauthClientsRepository } from '../../db/repositories/OauthClients.repository';
import type { OauthConsentsRepository } from '../../db/repositories/OauthConsents.repository';
import type { OauthTokenRefreshRow, OauthTokensRepository } from '../../db/repositories/OauthTokens.repository';
import { dbNow, parseDbTimestamp } from '../../db/types';
// Import from scopes/sessionManager directly, NOT the ../../mcp barrel: the
// barrel pulls the whole tools fan-out (and via the domain bridges, the Nest
// services) into every consumer of this module — a nest→mcp→nest module cycle.
// Both files themselves are back-edge free (scopes has no imports at all,
// sessionManager only the MCP SDK).
import { validateScopes } from '../../mcp/scopes';
import { revokeUserSessionsForClient } from '../../mcp/sessionManager';
import { User } from '../../types';
import { decodeJson, decodeJsonResult, encodeJson, logJsonFailure } from '../../utils/json-column';
import { AddonsService } from '../addons/addons.service';
import { logWarn } from '../audit/audit-log.logger';
import { AuditService } from '../audit/audit.service';
import { DomainError } from '../common/domain-error';
import { toRowId } from '../common/row-id';
import { UnitOfWork } from '../database/unit-of-work';
import { SessionsService } from '../sessions/sessions.service';
import { CimdClientResolver, isCimdClientId, type CimdClient } from './oauth-cimd';
import {
  ACCESS_TOKEN_TTL_S,
  CODE_CHALLENGE_RE,
  CODE_VERIFIER_RE,
  REFRESH_ROTATION_GRACE_MS,
  REFRESH_TOKEN_TTL_MS,
  classifyRedirectUri,
  generateAccessToken,
  generateRefreshToken,
  hashToken,
  redirectUriMatches,
  timingSafeEqualHex,
} from './oauth.helpers';
import { AUTH_CODE_TTL_MS, PendingCodeStore, pendingCodesSlot, type PendingCode } from './oauth.pending-codes';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';

import crypto, { randomBytes, randomUUID } from 'crypto';

export type { PendingCode } from './oauth.pending-codes';

/**
 * A stored expiry lies in the past. A value that does not parse counts as not
 * expired, as the `new Date(value) < new Date()` this replaces did.
 */
function hasExpired(stored: string): boolean {
  const at = parseDbTimestamp(stored);
  return at !== null && at.getTime() < Date.now();
}

/**
 * The session lists have always answered the two expiries in the ISO spelling
 * the issuer used to store (`toISOString()`); the columns now hold the canonical
 * text, so the lists turn it back. Seconds precision: the milliseconds are `.000`.
 */
function expiriesAsIso(row: { access_token_expires_at: string; refresh_token_expires_at: string }) {
  const iso = (stored: string) => parseDbTimestamp(stored)?.toISOString() ?? stored;
  return {
    access_token_expires_at: iso(row.access_token_expires_at),
    refresh_token_expires_at: iso(row.refresh_token_expires_at),
  };
}

export interface OAuthTokenInfo {
  user: User;
  /** False when the account typed its email in itself; nobody has confirmed that address. */
  emailVerified: boolean;
  scopes: string[];
  clientId: string;
  audience: string | null;
}

export interface AuthorizeParams {
  response_type: string;
  client_id: string;
  redirect_uri: string;
  scope: string;
  state?: string;
  code_challenge: string;
  code_challenge_method: string;
  resource?: string;
}

export interface ValidateAuthorizeResult {
  valid: boolean;
  error?: string;
  error_description?: string;
  /** `verified_host` only for a metadata-document client: the host its document came from. */
  client?: { name: string; allowed_scopes: string[]; verified_host?: string };
  scopes?: string[];
  resource?: string | null;
  /** true when user is logged in but consent UI must be shown */
  consentRequired?: boolean;
  /** true when the request is valid but user is not authenticated */
  loginRequired?: boolean;
  /** true when the client was registered via machine DCR — user may adjust scopes on the consent screen */
  scopeSelectable?: boolean;
}

/** The client an authorization request names, from its row or its metadata document. */
interface AuthorizeClient {
  name: string;
  redirectUris: string[];
  allowedScopes: string[];
  scopeSelectable: boolean;
  /** The host a metadata-document client was fetched from; null for a registered one. */
  verifiedHost: string | null;
}

/**
 * OAuth 2.1 server for MCP: client management, the authorization-code grant
 * with PKCE, consent storage, token issue/refresh/revoke with rotation and
 * replay detection, and the client_credentials grant.
 *
 * The authorization-code store lives in oauth.pending-codes.ts rather than on
 * this instance — the SDK-mounted /oauth/authorize path reaches it through
 * oauth.bridge.ts, outside the container, and must see the same map.
 */
@Injectable()
export class OauthService {
  constructor(
    @InjectRepository(OauthClients) private readonly clients: OauthClientsRepository,
    @InjectRepository(OauthTokens) private readonly tokens: OauthTokensRepository,
    @InjectRepository(OauthConsents) private readonly consents: OauthConsentsRepository,
    private readonly sessions: SessionsService,
    private readonly addons: AddonsService,
    private readonly audit: AuditService,
    private readonly uow: UnitOfWork,
    private readonly cimd: CimdClientResolver,
    private readonly pendingCodes: PendingCodeStore = pendingCodesSlot.get(),
  ) {}

  async mcpEnabled(): Promise<boolean> {
    return this.addons.isAddonEnabled(ADDON_IDS.MCP);
  }
  mcpSafeUrl(): string {
    return getMcpSafeUrl();
  }

  // -------------------------------------------------------------------------
  // Client management (self-service, gated by MCP addon)
  // -------------------------------------------------------------------------

  async listOAuthClients(userId: number): Promise<Record<string, unknown>[]> {
    const rows = await this.clients.listByUser(userId);
    return rows.map((r) => ({
      ...r,
      is_public: Boolean(r.is_public),
      allows_client_credentials: Boolean(r.allows_client_credentials),
      redirect_uris: decodeJson(OAUTH_CLIENT_REDIRECT_URIS, r.redirect_uris, `client ${r.client_id}`),
      allowed_scopes: decodeJson(OAUTH_CLIENT_ALLOWED_SCOPES, r.allowed_scopes, `client ${r.client_id}`),
    }));
  }

  async createOAuthClient(
    userId: number | null,
    name: string,
    redirectUris: string[],
    allowedScopes: string[],
    ip?: string | null,
    options?: { isPublic?: boolean; createdVia?: string; allowsClientCredentials?: boolean },
  ): Promise<{ error?: string; status?: number; client?: Record<string, unknown> }> {
    if (!name?.trim()) return { error: 'Name is required', status: 400 };
    if (name.trim().length > 100) return { error: 'Name must be 100 characters or less', status: 400 };
    const isMachineClient = Boolean(options?.allowsClientCredentials);
    if (!isMachineClient && (!redirectUris || redirectUris.length === 0))
      return { error: 'At least one redirect URI is required', status: 400 };
    if (redirectUris.length > 10) return { error: 'Maximum 10 redirect URIs per client', status: 400 };

    // Same policy as the DCR path (#2227). This used to exempt any host named
    // localhost or 127.0.0.1 regardless of scheme, which let the settings UI
    // register javascript://localhost/…, and the consent flow then assigns that
    // stored URI to window.location.href.
    for (const uri of redirectUris) {
      const verdict = classifyRedirectUri(uri);
      if (verdict === 'malformed') return { error: `Invalid redirect URI: ${uri}`, status: 400 };
      if (verdict === 'dangerous') return { error: `Dangerous redirect URI scheme: ${uri}`, status: 400 };
      if (verdict === 'not_allowed')
        return { error: `Redirect URI must use HTTPS, loopback HTTP, or a private custom scheme: ${uri}`, status: 400 };
    }

    if (!allowedScopes || allowedScopes.length === 0) return { error: 'At least one scope is required', status: 400 };
    const { valid, invalid } = validateScopes(allowedScopes);
    if (!valid) return { error: `Invalid scopes: ${invalid.join(', ')}`, status: 400 };

    // Machine clients (client_credentials) must always be confidential — ignore isPublic for them.
    const isPublic = isMachineClient ? false : (options?.isPublic ?? false);
    const createdVia = options?.createdVia ?? 'settings_ui';
    const id = randomUUID();
    const clientId = randomUUID();
    // Public clients have no usable secret; store an opaque random value to satisfy NOT NULL.
    const rawSecret = isPublic ? null : 'trekcs_' + randomBytes(24).toString('hex');
    const secretHash = rawSecret ? hashToken(rawSecret) : randomBytes(32).toString('hex');

    // The cap is counted in the transaction that inserts, so two registrations at once
    // cannot both pass it on the same count.
    const inserted = await this.uow.transactional(async () => {
      if (userId !== null) {
        const count = await this.clients.countByUser(userId);
        if (count >= 10) return { refused: { error: 'Maximum of 10 OAuth clients per user', status: 400 } };
      } else {
        // Anonymous DCR clients: enforce a global cap to prevent unbounded registration abuse
        const count = await this.clients.countAnonymous();
        if (count >= 500) return { refused: { error: 'server_error', status: 503 } };
      }
      return {
        row: await this.clients.insertClient({
          id,
          user_id: userId,
          name: name.trim(),
          client_id: clientId,
          client_secret_hash: secretHash,
          redirect_uris: encodeJson(OAUTH_CLIENT_REDIRECT_URIS, redirectUris),
          allowed_scopes: encodeJson(OAUTH_CLIENT_ALLOWED_SCOPES, allowedScopes),
          is_public: isPublic ? 1 : 0,
          created_via: createdVia,
          allows_client_credentials: isMachineClient ? 1 : 0,
        }),
      };
    });
    if ('refused' in inserted && inserted.refused) return inserted.refused;
    const row = inserted.row;

    await this.audit.writeAudit({
      userId,
      action: 'oauth.client.create',
      details: {
        client_id: clientId,
        name: name.trim(),
        is_public: isPublic,
        allows_client_credentials: isMachineClient,
      },
      ip,
    });

    return {
      client: {
        id: row.id,
        user_id: row.user_id,
        name: row.name,
        client_id: row.client_id,
        redirect_uris: decodeJson(OAUTH_CLIENT_REDIRECT_URIS, row.redirect_uris, `client ${row.client_id}`),
        allowed_scopes: decodeJson(OAUTH_CLIENT_ALLOWED_SCOPES, row.allowed_scopes, `client ${row.client_id}`),
        created_at: row.created_at,
        is_public: Boolean(row.is_public),
        allows_client_credentials: Boolean(row.allows_client_credentials),
        created_via: row.created_via,
        // client_secret only present for confidential clients — shown once, not stored in plain text
        ...(rawSecret ? { client_secret: rawSecret } : {}),
      },
    };
  }

  async rotateOAuthClientSecret(
    userId: number,
    clientRowId: string,
    ip?: string | null,
  ): Promise<{ error?: string; status?: number; client_secret?: string }> {
    const row = await this.clients.findOwned(clientRowId, userId);
    if (!row) return { error: 'Client not found', status: 404 };
    if (row.is_public) return { error: 'Public clients do not use a client secret', status: 400 };

    const rawSecret = 'trekcs_' + randomBytes(24).toString('hex');
    const secretHash = hashToken(rawSecret);

    // The new secret and the revocation of every token issued under the old one
    // land together, so a failure never leaves old sessions alive on a new secret.
    await this.uow.transactional(async () => {
      await this.clients.updateSecretHash(clientRowId, secretHash);
      await this.tokens.revokeAllForClient(row.client_id);
    });

    // Terminate active MCP sessions for this (user, client) pair
    revokeUserSessionsForClient(userId, row.client_id);

    await this.audit.writeAudit({
      userId,
      action: 'oauth.client.rotate_secret',
      details: { client_id: row.client_id },
      ip,
    });

    return { client_secret: rawSecret };
  }

  async deleteOAuthClient(
    userId: number,
    clientRowId: string,
    ip?: string | null,
  ): Promise<{ error?: string; status?: number; success?: boolean }> {
    const row = await this.clients.findOwned(clientRowId, userId);
    if (!row) return { error: 'Client not found', status: 404 };
    await this.clients.remove(clientRowId);
    await this.audit.writeAudit({ userId, action: 'oauth.client.delete', details: { client_id: row.client_id }, ip });
    return { success: true };
  }

  // -------------------------------------------------------------------------
  // Auth code (in-memory, 2-minute TTL)
  // -------------------------------------------------------------------------

  async createAuthCode(params: {
    clientId: string;
    userId: number;
    redirectUri: string;
    scopes: string[];
    resource: string | null;
    codeChallenge: string;
    codeChallengeMethod: 'S256';
    sessionId: string | null;
  }): Promise<string | null> {
    const rawCode = randomBytes(32).toString('hex');
    const stored = await this.pendingCodes.put(rawCode, { ...params, expiresAt: Date.now() + AUTH_CODE_TTL_MS });
    return stored ? rawCode : null;
  }

  consumeAuthCode(code: string): Promise<PendingCode | null> {
    return this.pendingCodes.take(code);
  }

  // -------------------------------------------------------------------------
  // Consent management
  // -------------------------------------------------------------------------

  async getConsent(clientId: string, userId: number): Promise<string[] | null> {
    const row = await this.consents.findScopes(clientId, userId);
    return row ? decodeJson(OAUTH_CONSENT_SCOPES, row.scopes, `client ${clientId} user ${userId}`) : null;
  }

  async saveConsent(clientId: string, userId: number, scopes: string[], ip?: string | null): Promise<void> {
    const cimdClient = isCimdClientId(clientId) ? await this.cimd.resolve(clientId) : null;
    if (isCimdClientId(clientId) && !cimdClient) {
      throw new DomainError(400, 'invalid_client', { details: { error_description: 'Unknown client_id' } });
    }
    // Union existing consent with newly approved scopes (M5: never narrow stored consent)
    const existing = (await this.getConsent(clientId, userId)) ?? [];
    const merged = Array.from(new Set([...existing, ...scopes]));
    await this.uow.transactional(async () => {
      if (cimdClient) await this.registerCimdClient(cimdClient);
      await this.consents.upsertGrant(clientId, userId, encodeJson(OAUTH_CONSENT_SCOPES, merged));
    });
    await this.audit.writeAudit({
      userId,
      action: 'oauth.consent.grant',
      details: { client_id: clientId, scopes: merged },
      ip,
    });
  }

  /**
   * A metadata-document client gets its row when a signed-in user first
   * approves it, never on the anonymous authorize request: the consent and
   * token rows need it as their foreign key, and an unauthenticated caller must
   * not be able to grow the table. Every later consent refreshes it from the
   * document. It counts against the same cap as anonymous DCR clients.
   */
  private async registerCimdClient(client: CimdClient): Promise<void> {
    const row = await this.clients.findSdkProjection(client.clientId);
    if (row && row.created_via !== 'cimd') {
      throw new DomainError(400, 'invalid_client', { details: { error_description: 'Unknown client_id' } });
    }
    if (!row && (await this.clients.countAnonymous()) >= 500) throw new DomainError(503, 'server_error');
    await this.clients.upsertCimdClient({
      id: randomUUID(),
      name: client.name,
      client_id: client.clientId,
      // Public client: an opaque random value satisfies NOT NULL, as for public DCR clients.
      client_secret_hash: randomBytes(32).toString('hex'),
      redirect_uris: encodeJson(OAUTH_CLIENT_REDIRECT_URIS, client.redirectUris),
      allowed_scopes: encodeJson(OAUTH_CLIENT_ALLOWED_SCOPES, client.scopes),
    });
  }

  isConsentSufficient(existingScopes: string[], requestedScopes: string[]): boolean {
    return requestedScopes.every((s) => existingScopes.includes(s));
  }

  // -------------------------------------------------------------------------
  // Token issuance
  // -------------------------------------------------------------------------

  /**
   * The tokens a redeemed authorization code grants, or null when the session
   * that consented has ended since: a password reset or change ends every
   * session along with the user's tokens, and a sign-out ends this one, so a
   * code from before must not mint new tokens. Checked in the transaction
   * that writes them. A token from before sessions were tracked has no
   * session to check and passes, as it does everywhere until it expires.
   */
  async issueTokensForCode(pending: PendingCode): Promise<Awaited<ReturnType<OauthService['issueTokens']>> | null> {
    return this.uow.transactional(async () => {
      if (pending.sessionId !== null && !(await this.sessions.findActive(pending.sessionId, pending.userId, dbNow()))) {
        return null;
      }
      return this.issueTokens(pending.clientId, pending.userId, pending.scopes, null, pending.resource ?? null);
    });
  }

  async issueTokens(
    clientId: string,
    userId: number,
    scopes: string[],
    parentTokenId: number | null = null,
    audience: string | null = null,
  ): Promise<{
    access_token: string;
    refresh_token: string;
    token_type: 'Bearer';
    expires_in: number;
    scope: string;
  }> {
    const rawAccess = generateAccessToken();
    const rawRefresh = generateRefreshToken();
    const accessHash = hashToken(rawAccess);
    const refreshHash = hashToken(rawRefresh);

    const now = new Date();
    const accessExpiry = new Date(now.getTime() + ACCESS_TOKEN_TTL_S * 1000);
    const refreshExpiry = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS);

    await this.tokens.insertToken({
      client_id: clientId,
      user_id: userId,
      access_token_hash: accessHash,
      refresh_token_hash: refreshHash,
      scopes: encodeJson(OAUTH_TOKEN_SCOPES, scopes),
      audience,
      access_token_expires_at: dbNow(accessExpiry),
      refresh_token_expires_at: dbNow(refreshExpiry),
      parent_token_id: parentTokenId,
    });

    return {
      access_token: rawAccess,
      refresh_token: rawRefresh,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL_S,
      scope: scopes.join(' '),
    };
  }

  /**
   * Issues an access token only — no refresh token (RFC 6749 §4.4.3).
   * Used exclusively for the client_credentials grant. A random opaque hash is
   * stored in refresh_token_hash to satisfy the NOT NULL/UNIQUE constraint; it
   * can never be presented as a valid refresh token (same precedent as public
   * client secret hashes stored in client_secret_hash).
   */
  async issueClientCredentialsToken(
    clientId: string,
    userId: number,
    scopes: string[],
    audience: string,
  ): Promise<{
    access_token: string;
    token_type: 'Bearer';
    expires_in: number;
    scope: string;
  }> {
    const rawAccess = generateAccessToken();
    const accessHash = hashToken(rawAccess);
    const placeholderHash = randomBytes(32).toString('hex');

    const now = new Date();
    const accessExpiry = new Date(now.getTime() + ACCESS_TOKEN_TTL_S * 1000);

    await this.tokens.insertToken({
      client_id: clientId,
      user_id: userId,
      access_token_hash: accessHash,
      refresh_token_hash: placeholderHash,
      scopes: encodeJson(OAUTH_TOKEN_SCOPES, scopes),
      audience,
      access_token_expires_at: dbNow(accessExpiry),
      refresh_token_expires_at: dbNow(now),
      parent_token_id: null,
    });

    return {
      access_token: rawAccess,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL_S,
      scope: scopes.join(' '),
    };
  }

  // -------------------------------------------------------------------------
  // Token verification (used by MCP handler on every request)
  // -------------------------------------------------------------------------

  /** SDK clients-store read: the exact row shape the MCP SDK adapter
   *  (oauth-sdk.provider.ts) maps to OAuthClientInformationFull. A client id
   *  that is an https URL answers from its metadata document, not the table. */
  async getSdkClient(clientId: string): Promise<{
    client_id: string;
    name: string;
    redirect_uris: string;
    allowed_scopes: string;
    is_public: number;
    created_via: string;
  } | null> {
    if (!isCimdClientId(clientId)) return this.clients.findSdkProjection(clientId);
    const client = await this.cimd.resolve(clientId);
    return client
      ? {
          client_id: client.clientId,
          name: client.name,
          redirect_uris: encodeJson(OAUTH_CLIENT_REDIRECT_URIS, client.redirectUris),
          allowed_scopes: encodeJson(OAUTH_CLIENT_ALLOWED_SCOPES, client.scopes),
          is_public: 1,
          created_via: 'cimd',
        }
      : null;
  }

  async getUserByAccessToken(rawToken: string): Promise<OAuthTokenInfo | null> {
    const hash = hashToken(rawToken);
    const row = await this.tokens.findByAccessTokenHashWithUser(hash);

    if (!row) return null;
    if (row.revoked_at) return null;
    if (hasExpired(row.access_token_expires_at)) return null;

    return {
      user: { id: row.user_id, username: row.username, email: row.email, role: row.role as 'admin' | 'user' },
      emailVerified: !row.email_self_asserted,
      scopes: decodeJson(OAUTH_TOKEN_SCOPES, row.scopes, `client ${row.client_id} user ${row.user_id}`),
      clientId: row.client_id,
      audience: row.audience ?? null,
    };
  }

  // -------------------------------------------------------------------------
  // Token refresh (rotation + replay detection)
  // -------------------------------------------------------------------------

  /** Walk parent_token_id upward to find the root token id of this rotation chain. */
  private async findChainRoot(tokenId: number): Promise<number> {
    let current = tokenId;
    for (let i = 0; i < 100; i++) {
      const row = await this.tokens.findParent(current);
      if (!row || row.parent_token_id === null) return current;
      current = row.parent_token_id;
    }
    return current;
  }

  /** Revoke all tokens in the rotation chain rooted at rootId. Returns affected ids. */
  private async revokeChain(rootId: number): Promise<number[]> {
    const ids = await this.tokens.collectChainIds(rootId);
    await this.tokens.revokeByIds(ids);
    return ids;
  }

  /**
   * True when a revoked refresh token is the loser of a concurrent rotation
   * rather than a replayed one.
   *
   * Two conditions, and both matter. The revocation has to be recent, and it has
   * to have produced a successor that is still alive. The second one is what
   * keeps the window from re-opening a session someone deliberately closed: an
   * explicit revoke leaves no live child, and a chain revoked after a real replay
   * has every child revoked with it, so neither can slip through here.
   */
  private async isConcurrentRotation(row: OauthTokenRefreshRow): Promise<boolean> {
    const revokedAt = parseDbTimestamp(row.revoked_at);
    if (!revokedAt) return false;
    if (Date.now() - revokedAt.getTime() > REFRESH_ROTATION_GRACE_MS) return false;
    const successor = await this.tokens.findSuccessorAlive(row.id);
    return !!successor;
  }

  async refreshTokens(
    rawRefreshToken: string,
    clientId: string,
    clientSecret: string | undefined,
    ip?: string | null,
  ): Promise<{ error?: string; status?: number; tokens?: Awaited<ReturnType<OauthService['issueTokens']>> }> {
    const client = await this.clients.findAuthRow(clientId);
    if (!client) return { error: 'invalid_client', status: 401 };
    if (!client.is_public) {
      if (!clientSecret || !timingSafeEqualHex(hashToken(clientSecret), client.client_secret_hash)) {
        return { error: 'invalid_client', status: 401 };
      }
    }

    const hash = hashToken(rawRefreshToken);
    const row = await this.tokens.findByRefreshTokenHash(hash);

    if (!row) return { error: 'invalid_grant', status: 400 };
    if (row.client_id !== clientId) return { error: 'invalid_grant', status: 400 };

    if (!row.revoked_at && hasExpired(row.refresh_token_expires_at)) return { error: 'invalid_grant', status: 400 };

    // Revoke old pair immediately (rotation) and issue new pair linked to old row.
    // Do NOT revoke active MCP sessions here: a legitimate refresh isn't a security
    // event (that's handled below, on a replay), and mcpHandler
    // already re-validates session.userId/clientId against the new token on every
    // request. Killing the session on every routine hourly refresh broke long-lived
    // MCP connections (#1475).
    //
    // Revoke-old and issue-new are one transaction: a failure between the two used
    // to leave the old token revoked with no successor, logging the client out.
    // It also decides whether the pair is still good: the session may have been
    // revoked since the row was read, and a revoke that committed must hold.
    const rotation = await this.uow.transactional(async () => {
      const rotated = await this.tokens.revokeById(row.id);
      if (!rotated) {
        // Already revoked. If the rotation that revoked it happened seconds ago and
        // produced a successor that is still alive, that is two clients refreshing
        // at once, not theft (#1007): they share one token, both post it, and the
        // loser used to take the whole chain down with it. Issue a sibling pair off
        // the same parent so each client walks away with its own token.
        const current = await this.tokens.findByRefreshTokenHash(hash);
        if (!current || !(await this.isConcurrentRotation(current))) {
          // Revoked before it was presented: a replay, which ends the whole chain (C3).
          // Revoked while this refresh was under way: someone ended the session, not theft.
          if (row.revoked_at) await this.revokeChain(await this.findChainRoot(row.id));
          return null;
        }
      }
      const tokens = await this.issueTokens(
        clientId,
        row.user_id,
        decodeJson(OAUTH_TOKEN_SCOPES, row.scopes, `token ${row.id}`),
        row.id,
        row.audience ?? null,
      );
      return { tokens, concurrent: !rotated };
    });

    if (!rotation) {
      if (row.revoked_at) await this.reportReplay(row, clientId, ip);
      return { error: 'invalid_grant', status: 400 };
    }

    await this.audit.writeAudit({
      userId: row.user_id,
      action: 'oauth.token.refresh',
      details: rotation.concurrent ? { client_id: clientId, concurrent: true } : { client_id: clientId },
      ip,
    });

    return { tokens: rotation.tokens };
  }

  /** A revoked refresh token was replayed, taken as theft: its open MCP sessions end with the chain. */
  private async reportReplay(row: OauthTokenRefreshRow, clientId: string, ip?: string | null): Promise<void> {
    revokeUserSessionsForClient(row.user_id, clientId);

    await this.audit.writeAudit({
      userId: row.user_id,
      action: 'oauth.token.replay_detected',
      details: { client_id: clientId },
      ip,
    });
    logWarn(`[OAuth] Refresh token replay detected for user=${row.user_id} client=${clientId} ip=${ip ?? '-'}`);
  }

  // -------------------------------------------------------------------------
  // Token revocation
  // -------------------------------------------------------------------------

  async revokeToken(rawToken: string, clientId: string, userId?: number, ip?: string | null): Promise<void> {
    const hash = hashToken(rawToken);

    // Get the user_id for the token so we can revoke its MCP sessions.
    //
    // Stays NON-transactional with the UPDATE below — legacy parity (Task 4
    // brief ruling, §9.6): a SELECT-then-UPDATE with no transaction between
    // them, same window the legacy code always had.
    const row = await this.tokens.findByAccessOrRefreshHashAndClient(hash, clientId);

    await this.tokens.revokeByAccessOrRefreshHashAndClient(hash, clientId);

    const affectedUserId = row?.user_id ?? userId;
    if (affectedUserId) {
      revokeUserSessionsForClient(affectedUserId, clientId);
      await this.audit.writeAudit({
        userId: affectedUserId,
        action: 'oauth.token.revoke',
        details: { client_id: clientId, method: 'token' },
        ip,
      });
    }
  }

  // -------------------------------------------------------------------------
  // Active session listing (for user settings page)
  // -------------------------------------------------------------------------

  async listOAuthSessions(userId: number): Promise<Record<string, unknown>[]> {
    const rows = await this.tokens.listActiveByUser(userId);
    return rows.map((r) => ({
      ...r,
      ...expiriesAsIso(r),
      scopes: decodeJson(OAUTH_TOKEN_SCOPES, r.scopes, `token ${r.id}`),
    }));
  }

  async revokeSession(
    userId: number,
    sessionId: number | string,
    ip?: string | null,
  ): Promise<{ error?: string; status?: number; success?: boolean }> {
    // The path id as sent: Number() read '0x5' and '5e0' as session 5, so the
    // route revoked a session by a spelling every other route answers 404 for.
    const id = toRowId(sessionId);
    if (id === null) return { error: 'Session not found', status: 404 };

    const row = await this.tokens.findOwnedById(id, userId);
    if (!row) return { error: 'Session not found', status: 404 };

    await this.revokeTokenAndConsent(id, userId, row.client_id);

    revokeUserSessionsForClient(userId, row.client_id);

    await this.audit.writeAudit({
      userId,
      action: 'oauth.token.revoke',
      details: { client_id: row.client_id, method: 'session' },
      ip,
    });

    return { success: true };
  }

  // -------------------------------------------------------------------------
  // Authorize request validation (option A: called by SPA via GET /api/oauth/authorize/validate)
  // -------------------------------------------------------------------------

  async validateAuthorizeRequest(params: AuthorizeParams, userId: number | null): Promise<ValidateAuthorizeResult> {
    if (!(await this.addons.isAddonEnabled(ADDON_IDS.MCP))) {
      return { valid: false, error: 'mcp_disabled', error_description: 'MCP is not enabled on this server' };
    }

    if (params.response_type !== 'code') {
      return {
        valid: false,
        error: 'unsupported_response_type',
        error_description: 'Only response_type=code is supported',
      };
    }

    if (!params.code_challenge || params.code_challenge_method !== 'S256') {
      return {
        valid: false,
        error: 'invalid_request',
        error_description: 'PKCE with code_challenge_method=S256 is required (OAuth 2.1)',
      };
    }

    // H1: Enforce code_challenge format (RFC 7636 §4.2)
    if (!CODE_CHALLENGE_RE.test(params.code_challenge)) {
      return {
        valid: false,
        error: 'invalid_request',
        error_description: 'code_challenge must be 43 base64url characters (S256)',
      };
    }

    if (!params.client_id) {
      return { valid: false, error: 'invalid_request', error_description: 'client_id is required' };
    }

    const client = await this.loadAuthorizeClient(params.client_id);
    if (!client) {
      return { valid: false, error: 'invalid_client', error_description: 'Unknown client_id' };
    }

    const allowedUris = client.redirectUris;
    // Exact match except for the loopback port, which RFC 8252 §7.3 leaves to
    // the OS, and which the SDK's authorize handler already relaxes, so a
    // native client got a 302 to consent and an invalid_redirect_uri from this
    // route for one and the same request (#2227).
    const requestedUri = params.redirect_uri;
    if (!requestedUri || !allowedUris.some((allowed) => redirectUriMatches(allowed, requestedUri))) {
      return {
        valid: false,
        error: 'invalid_redirect_uri',
        error_description: 'redirect_uri does not match any registered URI',
      };
    }

    // RFC 8707 resource indicator: if provided, must identify the TREK
    // MCP endpoint exactly. If the client didn't supply `resource`, we
    // bind the token to the MCP endpoint by default — previously this
    // left `audience = null`, and the audience-bind check on MCP requests
    // then treated a null audience as "valid for any resource".
    // The lookbehind matches only the first slash of the trailing run. Without it the
    // engine retries from every slash, which is quadratic on a slash-heavy value.
    const mcpResource = `${getMcpSafeUrl().replace(/(?<!\/)\/+$/, '')}/mcp`;
    const resource = params.resource ? params.resource.replace(/(?<!\/)\/+$/, '') : mcpResource;
    if (resource !== mcpResource) {
      return {
        valid: false,
        error: 'invalid_target',
        error_description: 'Requested resource must be the TREK MCP endpoint',
      };
    }

    const requestedScopes = (params.scope || '').split(' ').filter(Boolean);
    if (requestedScopes.length === 0) {
      return { valid: false, error: 'invalid_scope', error_description: 'At least one scope is required' };
    }

    const allowedScopes = client.allowedScopes;
    // Narrow to the intersection: drop scopes the client isn't permitted for rather
    // than rejecting the whole request (per OAuth 2.0 §3.3 scope narrowing).
    const grantedScopes = requestedScopes.filter((s) => allowedScopes.includes(s));
    if (grantedScopes.length === 0) {
      return {
        valid: false,
        error: 'invalid_scope',
        error_description: 'None of the requested scopes are permitted for this client',
      };
    }

    if (userId === null) {
      // H3: return only the minimum required fields — do NOT expose scopes, client.name, or
      // allowed_scopes to unauthenticated callers to prevent client enumeration.
      return { valid: true, loginRequired: true };
    }

    const existingConsent = await this.getConsent(params.client_id, userId);
    const consentRequired = !existingConsent || !this.isConsentSufficient(existingConsent, grantedScopes);

    return {
      valid: true,
      client: {
        name: client.name,
        allowed_scopes: allowedScopes,
        ...(client.verifiedHost ? { verified_host: client.verifiedHost } : {}),
      },
      scopes: grantedScopes,
      resource: resource ?? mcpResource,
      consentRequired,
      scopeSelectable: client.scopeSelectable,
    };
  }

  private async loadAuthorizeClient(clientId: string): Promise<AuthorizeClient | null> {
    if (isCimdClientId(clientId)) {
      const doc = await this.cimd.resolve(clientId);
      // Machine-registered like a DCR client, so the user picks the scopes.
      return doc
        ? {
            name: doc.name,
            redirectUris: doc.redirectUris,
            allowedScopes: doc.scopes,
            scopeSelectable: true,
            verifiedHost: doc.host,
          }
        : null;
    }
    const row = await this.clients.findByClientIdFull(clientId);
    if (!row) return null;
    return {
      name: row.name,
      redirectUris: decodeJson(OAUTH_CLIENT_REDIRECT_URIS, row.redirect_uris, `client ${row.client_id}`),
      allowedScopes: decodeJson(OAUTH_CLIENT_ALLOWED_SCOPES, row.allowed_scopes, `client ${row.client_id}`),
      scopeSelectable: row.created_via === 'dcr',
      verifiedHost: null,
    };
  }

  // -------------------------------------------------------------------------
  // PKCE verification
  // -------------------------------------------------------------------------

  verifyPKCE(codeVerifier: string, codeChallenge: string): boolean {
    // H1: validate code_verifier format before hashing
    if (!CODE_VERIFIER_RE.test(codeVerifier)) return false;

    const expected = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
    // Constant-time compare (both are base64url strings of equal length for S256)
    if (expected.length !== codeChallenge.length) return false;
    try {
      return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(codeChallenge));
    } catch {
      return false;
    }
  }

  // -------------------------------------------------------------------------
  // Client authentication (for token endpoint)
  // -------------------------------------------------------------------------

  async authenticateClient(clientId: string, clientSecret: string | undefined): Promise<OauthClientRow | null> {
    const client = await this.clients.findByClientIdFull(clientId);
    if (!client) return null;
    if (client.is_public) {
      // Public clients are identified by client_id alone — PKCE provides the security guarantee.
      return client;
    }
    // H4: constant-time comparison to prevent timing side-channel
    if (!clientSecret) return null;
    if (!timingSafeEqualHex(hashToken(clientSecret), client.client_secret_hash)) return null;
    return client;
  }
  // ---------------------------------------------------------------------------
  // Admin view of live sessions
  //
  // Moved from AdminService, which owned the oauth_tokens SQL only because the
  // panel route is under /api/admin. The route keeps its path and its guard.
  // ---------------------------------------------------------------------------

  async listAllOAuthSessions() {
    const rows = await this.tokens.listAllActiveWithClientAndUser();
    // One malformed row must not 500 the whole admin OAuth-sessions panel.
    return rows.map((r) => {
      // The admin panel has always shown null for a row it cannot read.
      const decoded = decodeJsonResult(OAUTH_TOKEN_SCOPES, r.scopes);
      if (!decoded.ok && decoded.reason !== 'empty')
        logJsonFailure(OAUTH_TOKEN_SCOPES, decoded.reason, `token ${r.id}`);
      const scopes = decoded.ok ? decoded.value : null;
      return { ...r, ...expiriesAsIso(r), scopes };
    });
  }

  async adminRevokeOAuthSession(id: string) {
    const tokenId = toRowId(id);
    if (tokenId === null) throw new DomainError(404, 'Session not found');

    const row = await this.tokens.findById(tokenId);
    if (!row) throw new DomainError(404, 'Session not found');
    await this.revokeTokenAndConsent(tokenId, row.user_id, row.client_id);
    revokeUserSessionsForClient(row.user_id, row.client_id);
    return {};
  }

  /**
   * Revokes one session's whole rotation chain and withdraws its owner's consent for that
   * client, so connecting the client again shows the consent screen instead of
   * approving the old scopes on its own. Without this a client whose client_id
   * never changes (a metadata-document client) kept its consent forever: the
   * user cannot delete its shared row. Only this user's grant goes; the client
   * row and other users' grants stay, and the user's other sessions keep
   * refreshing because a refresh does not read the consent.
   */
  private async revokeTokenAndConsent(tokenId: number, userId: number, clientId: string): Promise<void> {
    await this.uow.transactional(async () => {
      // The list the id came from may be older than the client's last refresh,
      // so the live token can be a successor of the one named.
      await this.revokeChain(await this.findChainRoot(tokenId));
      await this.consents.removeGrant(clientId, userId);
    });
  }
}
