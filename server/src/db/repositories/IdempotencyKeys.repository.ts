import type { IdempotencyKeys } from '../entities/IdempotencyKeys.entity';
import type { DB } from '../kysely/db';
import { TrekRepository } from './_shared/trek-repository';

/**
 * The status of a change that was saved and has no answer yet, HTTP's own 102
 * Processing. Such a row holds what the change's transaction returned
 * (`@ChangesOnce()`), never a body to replay.
 */
export const CHANGE_NOTED = 102;

/** The request a row stands for: its key, whose it is and where it went. */
export interface KeyedRequest {
  key: string;
  user_id: number;
  method: string;
  path: string;
}

/** The cached response `idempotency.interceptor.ts#lookup`/`#replay` need. */
export interface IdempotencyResponseRow {
  status_code: number;
  response_body: string;
}

/**
 * `idempotency_keys` (Plan 4 Task 1). The composite primary key
 * (`key`, `user`, `method`, `path` — `IdempotencyKeys.entity.ts`'s own
 * `PrimaryKeyProp`) is exactly the scope the interceptor's replay lookup and
 * its `INSERT OR IGNORE` write both key on.
 */
export class IdempotencyKeysRepository extends TrekRepository<IdempotencyKeys> {
  /**
   * `idempotency.interceptor.ts#lookup` — `SELECT status_code,
   * response_body FROM idempotency_keys WHERE key = ? AND user_id = ? AND
   * method = ? AND path = ?`.
   */
  async findResponse(
    key: string,
    userId: number,
    method: string,
    path: string,
  ): Promise<IdempotencyResponseRow | null> {
    const row = await this.findOne({ key, user: userId, method, path }, { fields: ['status_code', 'response_body'] });
    return row ? { status_code: row.status_code, response_body: row.response_body } : null;
  }

  /**
   * `idempotency.interceptor.ts#run`'s `res.json` capture — `INSERT OR
   * IGNORE INTO idempotency_keys (key, user_id, method, path, status_code,
   * response_body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`. `created_at`
   * is bound explicitly by the caller (the interceptor's own
   * `Math.floor(Date.now() / 1000)`), never left to the column's own
   * `defaultRaw` — the legacy statement always named the column, so this
   * method always writes it too. `em.upsert` with `onConflictAction:
   * 'ignore'` on the table's own composite primary key (rule 4's `INSERT OR
   * IGNORE` → `em.upsert` mapping, `TripMembersRepository
   * .addIgnoringConflict`'s precedent): two overlapping in-flight requests
   * racing to store the SAME key must leave whichever one won untouched,
   * never overwritten by the loser.
   */
  async insertIfAbsent(
    input: KeyedRequest & { status_code: number; response_body: string; created_at: number },
  ): Promise<void> {
    await this.upsert(
      {
        key: input.key,
        user: input.user_id,
        method: input.method,
        path: input.path,
        status_code: input.status_code,
        response_body: input.response_body,
        created_at: input.created_at,
      },
      { onConflictFields: ['key', 'user', 'method', 'path'], onConflictAction: 'ignore' },
    );
  }

  /**
   * Notes a change under its request's key, called inside the transaction that
   * makes it. A plain INSERT on purpose: with a row there already the change
   * was made before, and this one is rolled back with the refused statement.
   */
  async noteChange(input: KeyedRequest & { response_body: string; created_at: number }): Promise<void> {
    await this.kysely<Pick<DB, 'idempotency_keys'>>()
      .insertInto('idempotency_keys')
      .values({ ...input, status_code: CHANGE_NOTED })
      .execute();
  }

  /** The answer of a noted change, in the place of the note. */
  async answerNoted(
    { user_id, ...request }: KeyedRequest,
    answer: { status_code: number; response_body: string },
  ): Promise<void> {
    await this.nativeUpdate({ ...request, user: user_id, status_code: CHANGE_NOTED }, answer);
  }

  /** Removes a note that is too large to keep, once its change was answered. */
  async dropNote({ user_id, ...request }: KeyedRequest): Promise<void> {
    await this.nativeDelete({ ...request, user: user_id, status_code: CHANGE_NOTED });
  }

  /**
   * `idempotency-cleanup.ts#purgeExpiredIdempotencyKeys` — `DELETE FROM
   * idempotency_keys WHERE created_at < ?`. Returns the row count, matching
   * the legacy `result.changes`.
   */
  async deleteExpired(cutoff: number): Promise<number> {
    return this.nativeDelete({ created_at: { $lt: cutoff } });
  }
}
