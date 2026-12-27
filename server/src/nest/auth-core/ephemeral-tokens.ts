import crypto from 'crypto';

const TTL: Record<string, number> = {
  ws: 30_000,
  download: 60_000,
};

const MAX_STORE_SIZE = 10_000;

interface TokenEntry {
  userId: number;
  purpose: string;
  expiresAt: number;
  /**
   * Snapshot of the user's `password_version` at mint time, used for the
   * defence-in-depth session gate on WebSocket connects. `undefined` for
   * tokens minted without a version (legacy/other purposes), which callers
   * treat as version 0 — mirroring the JWT `pv` claim semantics.
   */
  pv?: number;
  /** The session the token was minted under, so a socket can be closed with it. */
  session?: string;
}

export interface EphemeralTokenMeta {
  /** Bind the token to the user's current password_version (session gate). */
  pv?: number;
  /** The session (`user_sessions.id`) of the request that minted the token. */
  session?: string;
}

const store = new Map<string, TokenEntry>();

export function createEphemeralToken(userId: number, purpose: string, meta?: EphemeralTokenMeta): string | null {
  if (store.size >= MAX_STORE_SIZE) return null;
  const token = crypto.randomBytes(32).toString('hex');
  const ttl = TTL[purpose] ?? 60_000;
  store.set(token, { userId, purpose, expiresAt: Date.now() + ttl, pv: meta?.pv, session: meta?.session });
  return token;
}

export function consumeEphemeralToken(token: string, purpose: string): number | null {
  const entry = store.get(token);
  if (!entry) return null;
  store.delete(token);
  if (entry.purpose !== purpose || Date.now() > entry.expiresAt) return null;
  return entry.userId;
}

/**
 * Like `consumeEphemeralToken`, but also returns the `password_version` the
 * token was minted with. Used by the WebSocket handshake so a token issued
 * before a password change can be rejected even within its short TTL, and
 * so the socket knows the session it belongs to.
 */
export function consumeEphemeralTokenWithMeta(
  token: string,
  purpose: string,
): { userId: number; pv?: number; session?: string } | null {
  const entry = store.get(token);
  if (!entry) return null;
  store.delete(token);
  if (entry.purpose !== purpose || Date.now() > entry.expiresAt) return null;
  return { userId: entry.userId, pv: entry.pv, session: entry.session };
}

/** Drops every token not used yet, for when all sessions end at once. */
export function clearEphemeralTokens(): void {
  store.clear();
}

let cleanupInterval: ReturnType<typeof setInterval> | null = null;

export function startTokenCleanup(): void {
  if (cleanupInterval) return;
  cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [token, entry] of store) {
      if (now > entry.expiresAt) store.delete(token);
    }
  }, 60_000);
  // Allow process to exit even if interval is active
  if (cleanupInterval.unref) cleanupInterval.unref();
}

export function stopTokenCleanup(): void {
  if (cleanupInterval) {
    clearInterval(cleanupInterval);
    cleanupInterval = null;
  }
}
