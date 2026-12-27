import type { UserSessions } from '../entities/UserSessions.entity';
import { Users } from '../entities/Users.entity';
import type { DB } from '../kysely/db';
import type { AssertRowKeys } from './_shared/rows';
import { TrekRepository } from './_shared/trek-repository';

/** A `user_sessions` row exactly as `SELECT *` reads it. */
export interface UserSessionRow {
  id: string;
  user_id: number;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  revoked_at: string | null;
  user_agent: string | null;
  oidc_sid: string | null;
}

const _userSessionRowKeys: AssertRowKeys<UserSessionRow, UserSessions> = true;

/** What a session list shows: the row without its owner, who is the caller, and without the provider's session id. */
export type UserSessionListRow = Omit<UserSessionRow, 'user_id' | 'revoked_at' | 'oidc_sid'>;

/**
 * An active session read before a database file swap, with the email its
 * owner had then, so it is put back only for that same account.
 */
export interface CarriedUserSessionRow extends Omit<UserSessionRow, 'revoked_at'> {
  email: string;
}

/** The columns a new sign-in writes; `last_seen_at` starts at `created_at`. */
export interface NewUserSessionRow {
  id: string;
  user_id: number;
  created_at: string;
  expires_at: string;
  user_agent: string | null;
  /** The `sid` claim of the id_token an SSO sign-in was made with; left out for every other way in. */
  oidc_sid?: string | null;
}

/**
 * `user_sessions`: one row per issued session token, keyed by the token's
 * `jti`. Every timestamp is the `YYYY-MM-DD HH:MM:SS` text the column type
 * stores, and the caller passes "now" in that same form, so "active" (not
 * revoked, `expires_at` still ahead) is one comparison the database makes and
 * a test can pin a clock for.
 */
export class UserSessionsRepository extends TrekRepository<UserSessions> {
  /**
   * `INSERT INTO user_sessions (id, user_id, created_at, last_seen_at, expires_at, user_agent, oidc_sid)
   *  VALUES (?, ?, ?, ?, ?, ?, ?)`.
   */
  async insertSession(row: NewUserSessionRow): Promise<void> {
    await this.insert({
      id: row.id,
      user: row.user_id,
      created_at: row.created_at,
      last_seen_at: row.created_at,
      expires_at: row.expires_at,
      user_agent: row.user_agent,
      oidc_sid: row.oidc_sid ?? null,
    });
  }

  /**
   * `INSERT INTO user_sessions (id, user_id, created_at, last_seen_at, expires_at, user_agent)
   *  VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`: a row that is
   * already there, ended or not, is left exactly as it is.
   */
  async insertSessionIfAbsent(row: NewUserSessionRow): Promise<void> {
    await this.upsertMany(
      [
        {
          id: row.id,
          user: row.user_id,
          created_at: row.created_at,
          last_seen_at: row.created_at,
          expires_at: row.expires_at,
          user_agent: row.user_agent,
        },
      ],
      { onConflictFields: ['id'], onConflictAction: 'ignore' },
    );
  }

  /**
   * The check behind every session token that carries an id:
   * `SELECT id, last_seen_at FROM user_sessions WHERE id = ? AND user_id = ?
   *  AND revoked_at IS NULL AND expires_at > ?`. The owner is part of the
   * match, so a token can only ever name a session of the user it was signed for.
   */
  async findActive(id: string, userId: number, now: string): Promise<{ id: string; last_seen_at: string } | null> {
    const row = await this.findOne(
      { id, user: userId, revoked_at: null, expires_at: { $gt: now } },
      { fields: ['id', 'last_seen_at'] },
    );
    return row ? { id: row.id, last_seen_at: row.last_seen_at } : null;
  }

  /**
   * The same match as `findActive`, answering the provider session the row was
   * signed in with: `SELECT oidc_sid FROM user_sessions WHERE id = ? AND user_id = ?
   *  AND revoked_at IS NULL AND expires_at > ?`. A session minted from this one
   * carries that `sid` on, so a back-channel logout naming it ends both.
   */
  async findActiveOidcSid(id: string, userId: number, now: string): Promise<{ oidc_sid: string | null } | null> {
    const row = await this.findOne(
      { id, user: userId, revoked_at: null, expires_at: { $gt: now } },
      { fields: ['id', 'oidc_sid'] },
    );
    return row ? { oidc_sid: row.oidc_sid ?? null } : null;
  }

  /** `UPDATE user_sessions SET last_seen_at = ? WHERE id = ?`. */
  async touchLastSeen(id: string, now: string): Promise<void> {
    await this.nativeUpdate({ id }, { last_seen_at: now });
  }

  /**
   * Sliding renewal: `UPDATE user_sessions SET expires_at = ?, last_seen_at = ?
   *  WHERE id = ? AND user_id = ? AND revoked_at IS NULL AND expires_at > ?`.
   * Answers whether the session was still active, so a session revoked a
   * moment ago is never brought back.
   */
  async extendActive(id: string, userId: number, now: string, expiresAt: string): Promise<boolean> {
    const changed = await this.nativeUpdate(
      { id, user: userId, revoked_at: null, expires_at: { $gt: now } },
      { expires_at: expiresAt, last_seen_at: now },
    );
    return changed > 0;
  }

  /**
   * `SELECT id, created_at, last_seen_at, expires_at, user_agent FROM user_sessions
   *  WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?
   *  ORDER BY last_seen_at DESC, id ASC`.
   */
  async listActiveForUser(userId: number, now: string): Promise<UserSessionListRow[]> {
    const rows = await this.find(
      { user: userId, revoked_at: null, expires_at: { $gt: now } },
      {
        fields: ['id', 'created_at', 'last_seen_at', 'expires_at', 'user_agent'],
        orderBy: { last_seen_at: 'desc', id: 'asc' },
      },
    );
    return rows.map((row) => ({
      id: row.id,
      created_at: row.created_at,
      last_seen_at: row.last_seen_at,
      expires_at: row.expires_at,
      user_agent: row.user_agent ?? null,
    }));
  }

  /**
   * `UPDATE user_sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL`;
   * answers whether a session of that user was revoked. Another user's id
   * matches nothing, the same answer as an id that never existed.
   */
  async revokeForUser(id: string, userId: number, now: string): Promise<boolean> {
    return (await this.nativeUpdate({ id, user: userId, revoked_at: null }, { revoked_at: now })) > 0;
  }

  /**
   * `UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`,
   * with `AND id <> ?` when one session is kept. Answers how many were revoked.
   */
  async revokeAllForUser(userId: number, now: string, exceptId?: string): Promise<number> {
    return await this.nativeUpdate(
      exceptId === undefined
        ? { user: userId, revoked_at: null }
        : { user: userId, revoked_at: null, id: { $ne: exceptId } },
      { revoked_at: now },
    );
  }

  /** `UPDATE user_sessions SET revoked_at = ? WHERE revoked_at IS NULL`: every session of every account. */
  async revokeEveryone(now: string): Promise<number> {
    return await this.nativeUpdate({ revoked_at: null }, { revoked_at: now });
  }

  /**
   * A back-channel logout naming the provider's session:
   * `UPDATE user_sessions SET revoked_at = ? WHERE oidc_sid = ? AND revoked_at IS NULL
   *  AND user_id IN (SELECT id FROM users WHERE oidc_issuer = ?) [AND user_id = ?]
   *  RETURNING id, user_id`. Only accounts linked to that issuer match, and with
   * `userId` only that account. Answers every session it ended with its owner.
   */
  async revokeByOidcSid(
    sid: string,
    issuer: string,
    now: string,
    userId?: number,
  ): Promise<Array<{ id: string; userId: number }>> {
    const db = this.kysely<Pick<DB, 'user_sessions' | 'users'>>();
    let update = db
      .updateTable('user_sessions')
      .set({ revoked_at: now })
      .where('oidc_sid', '=', sid)
      .where('revoked_at', 'is', null)
      .where('user_id', 'in', db.selectFrom('users').select('id').where('oidc_issuer', '=', issuer));
    if (userId !== undefined) update = update.where('user_id', '=', userId);
    const rows = await update.returning(['id', 'user_id']).execute();
    return rows.map((row) => ({ id: String(row.id), userId: Number(row.user_id) }));
  }

  /**
   * `SELECT user_id, MAX(last_seen_at) FROM user_sessions GROUP BY user_id`: when
   * each account last made an authenticated request, over every row the nightly
   * purge has kept, revoked ones included (the activity still happened).
   */
  async lastSeenByUser(): Promise<Map<number, string>> {
    const rows = await this.kysely<Pick<DB, 'user_sessions'>>()
      .selectFrom('user_sessions')
      .select((eb) => ['user_id', eb.fn.max('last_seen_at').as('last_seen_at')])
      .groupBy('user_id')
      .execute();
    return new Map(rows.map((row) => [Number(row.user_id), String(row.last_seen_at)]));
  }

  /**
   * Every active session with its owner's email, read before the database
   * file is swapped (a demo reset, a backup restore):
   * `SELECT s.* FROM user_sessions s WHERE s.revoked_at IS NULL AND s.expires_at > ?`,
   * then `SELECT id, email FROM users WHERE id IN (...)`.
   */
  async listActiveToCarry(now: string): Promise<CarriedUserSessionRow[]> {
    const rows = await this.find({ revoked_at: null, expires_at: { $gt: now } }, { orderBy: { id: 'asc' } });
    if (rows.length === 0) return [];
    const emails = await this.ownerEmails(rows.map((row) => row.user.id));
    const carried: CarriedUserSessionRow[] = [];
    for (const row of rows) {
      const email = emails.get(row.user.id);
      if (email === undefined) continue;
      carried.push({
        id: row.id,
        user_id: row.user.id,
        email,
        created_at: row.created_at,
        last_seen_at: row.last_seen_at,
        expires_at: row.expires_at,
        user_agent: row.user_agent ?? null,
        oidc_sid: row.oidc_sid ?? null,
      });
    }
    return carried;
  }

  /**
   * Put the sessions `listActiveToCarry` read back after the swap:
   * `INSERT INTO user_sessions (...) VALUES (...) ON CONFLICT (id) DO NOTHING`
   * for each one whose user is still there under the same id and the same
   * email. A row the swapped-in file already holds is left as it is, revoked
   * or not, and a session whose id now belongs to somebody else (a backup
   * from another install) is dropped rather than handed to them. Answers how
   * many were offered for insert.
   */
  async restoreCarried(rows: readonly CarriedUserSessionRow[]): Promise<number> {
    if (rows.length === 0) return 0;
    const emails = await this.ownerEmails(rows.map((row) => row.user_id));
    const kept = rows.filter((row) => emails.get(row.user_id) === row.email);
    if (kept.length === 0) return 0;
    await this.upsertMany(
      kept.map((row) => ({
        id: row.id,
        user: row.user_id,
        created_at: row.created_at,
        last_seen_at: row.last_seen_at,
        expires_at: row.expires_at,
        revoked_at: null,
        user_agent: row.user_agent,
        oidc_sid: row.oidc_sid,
      })),
      { onConflictFields: ['id'], onConflictAction: 'ignore' },
    );
    return kept.length;
  }

  /** `SELECT id, email FROM users WHERE id IN (...)`, as a map. */
  private async ownerEmails(userIds: readonly number[]): Promise<Map<number, string>> {
    const owners = await this.getEntityManager()
      .getRepository(Users)
      .find({ id: { $in: [...new Set(userIds)] } }, { fields: ['id', 'email'] });
    return new Map(owners.map((owner) => [owner.id, owner.email]));
  }

  /**
   * The nightly purge: `DELETE FROM user_sessions WHERE expires_at <= ?`.
   *
   * A revoked row stays until its own expiry. A session renewed from a token
   * issued before sessions were tracked has an id derived from that token,
   * and only its revoked row stops the still valid old token from inserting
   * it again as a fresh, active session. Its `expires_at` is never earlier
   * than the old token's expiry, so once it has passed, the old token is dead
   * too and the row can go.
   */
  async deleteInactive(now: string): Promise<number> {
    return await this.nativeDelete({ expires_at: { $lte: now } });
  }
}
