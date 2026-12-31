import { IdempotencyKeys } from '../../db/entities/IdempotencyKeys.entity';
import {
  CHANGE_NOTED,
  type IdempotencyKeysRepository,
  type IdempotencyResponseRow,
  type KeyedRequest,
} from '../../db/repositories/IdempotencyKeys.repository';
import { BOOT, changesOnce, runWithChange, type OneChange } from './changes-once';
import { InjectRepository } from '@mikro-orm/nestjs';
import { CallHandler, ExecutionContext, HttpException, Injectable, NestInterceptor } from '@nestjs/common';

import type { Request, Response } from 'express';
import { Observable, from, of } from 'rxjs';
import { finalize, mergeAll, switchMap } from 'rxjs/operators';

/**
 * Replaces the `applyIdempotency` middleware the Express `authenticate` ran on
 * every authenticated request. Both are gone; this is the only implementation.
 *
 * The TREK client attaches an `X-Idempotency-Key` to ALL write operations (see
 * client/src/api/client.ts) and the offline sync queue replays mutations with
 * that key, so a migrated mutating route MUST honour it — otherwise a replayed
 * POST would create a duplicate instead of returning the cached response. This
 * reproduces the legacy behaviour exactly, against the same `idempotency_keys`
 * table:
 *   - non-mutating method, or no key, or no authenticated user -> pass through
 *   - key longer than the cap -> 400 with the exact legacy message
 *   - (key, user, method, path) already stored -> replay the cached response
 *   - the same key still in flight -> wait for it, then replay its response
 *   - its change saved but never answered (`@ChangesOnce()`) -> run the handler
 *     again without the change, and capture that response
 *   - otherwise -> capture a successful JSON response under the key
 *
 * The in-flight step is the one thing the Express wrapper did not do. The row
 * only exists once the first request answers, so two overlapping replays of one
 * key (two tabs draining the same offline queue, or a client retrying after a
 * timeout) both missed the SELECT and both ran the handler — the duplicate
 * write the key exists to prevent. Waiting keeps the promise the client was
 * given: the second caller gets the first one's response, not a new error to
 * interpret.
 *
 * Capturing wraps `res.json`, so 204 / `res.end()` responses are not cached —
 * matching the Express wrapper, which only fires on `res.json`.
 *
 * Plan 4 Task 1: `lookup`/the `res.json` capture moved off `DatabaseService`
 * onto `IdempotencyKeysRepository` — both are now genuinely async repository
 * calls, not a synchronous `better-sqlite3` read/write wrapped in a Promise.
 * Program rule 11 names THIS file as the "check then act" race the async
 * conversion opens up: the `inFlight` claim used to be race-free only because
 * `lookup` resolved inside the same macrotask as the call that checked it. Now
 * that `lookup` genuinely awaits, the claim is taken BEFORE the first await —
 * see `claimOrWait`'s own comment — so a second concurrent request for the same
 * key always finds the first request's in-flight promise and waits, rather
 * than racing it to an empty `inFlight` map.
 */

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const MAX_KEY_LENGTH = 128;
const MAX_CACHED_BODY_BYTES = 256 * 1024;
/** How long a retry waits for a response that was sent but is still being stored. */
const MAX_STORE_WAIT_MS = 30_000;

/**
 * (user, method, path, key) of every request currently running, resolved once its
 * response is stored. In memory rather than a reservation row on purpose: the process
 * that claims a signature is always the one that releases it, so a crash
 * cannot leave a key wedged for the table's 30-day TTL.
 */
const inFlight = new Map<string, Promise<void>>();

/** The change of a request to a `@ChangesOnce()` route, and the size of its note in the table, 0 without one. */
type NotedChange = OneChange & { noted: number };

const now = (): number => Math.floor(Date.now() / 1000);

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(@InjectRepository(IdempotencyKeys) private readonly idempotencyKeys: IdempotencyKeysRepository) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const req = context.switchToHttp().getRequest<Request & { user?: { id: number } }>();
    const res = context.switchToHttp().getResponse<Response>();

    if (!MUTATING_METHODS.has(req.method)) return next.handle();

    const key = req.headers['x-idempotency-key'] as string | undefined;
    if (!key) return next.handle();

    // Idempotency only applies to authenticated requests — the legacy code runs
    // inside `authenticate`, after req.user is set.
    const userId = req.user?.id;
    if (userId == null) return next.handle();

    if (key.length > MAX_KEY_LENGTH) {
      throw new HttpException({ error: 'X-Idempotency-Key exceeds maximum length of 128 characters' }, 400);
    }

    const request: KeyedRequest = { key, user_id: userId, method: req.method, path: req.path };
    const refused = changesOnce(context.getHandler());
    return this.claimOrWait(`${userId}|${req.method}|${req.path}|${key}`, request, refused, res, next);
  }

  /**
   * Run the request, or wait for the one holding its signature and then ask
   * again: by then there is a response to replay, or that request stored nothing
   * (it failed, or it never went through res.json) and one waiter runs while any
   * others wait for it in turn.
   */
  private async claimOrWait(
    signature: string,
    request: KeyedRequest,
    refused: ((result: unknown) => boolean) | undefined,
    res: Response,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const pending = inFlight.get(signature);
    if (pending !== undefined) {
      // The wait stays inside the stream, where it was: `intercept` answers at
      // once with an Observable that only produces when the first request has.
      // What switchMap emits is itself an Observable and needs the extra
      // mergeAll to be flattened.
      return from(pending).pipe(
        switchMap(() => this.claimOrWait(signature, request, refused, res, next)),
        mergeAll(),
      );
    }

    // Claim the signature BEFORE the first `await` below (rule 11). Two
    // requests for the same key that both reach here concurrently must not
    // both see "nothing is in flight" — `lookup` is a real repository read
    // now, so it can genuinely yield the event loop, and a claim taken only
    // after it resolves would leave the exact window between two `awaits`
    // that overlapping replays exploited before the in-flight map existed.
    // Claiming here, synchronously, means the SECOND request always finds
    // the `pending` branch above instead.
    const release = this.claim(signature);
    let change: NotedChange | null = null;
    try {
      const existing = await this.lookup(request);
      if (existing && existing.status_code !== CHANGE_NOTED) {
        release();
        return this.replay(existing, res);
      }
      if (existing || refused) change = this.changeOf(request, existing, refused);
    } catch (err) {
      release();
      throw err;
    }

    return this.execute(request, change, res, next, release);
  }

  /**
   * Reserve `signature` in the in-flight map and hand back its release. Split
   * out from `execute` so `claimOrWait` can call it synchronously, before its
   * own first `await` — see the class docstring and `claimOrWait`'s comment.
   */
  private claim(signature: string): () => void {
    let done!: () => void;
    inFlight.set(
      signature,
      new Promise<void>((resolve) => {
        done = resolve;
      }),
    );
    let released = false;
    // Idempotent: whichever of the two paths below gets there first releases the
    // waiter, and the other one is a no-op.
    return () => {
      if (released) return;
      released = true;
      inFlight.delete(signature);
      done();
    };
  }

  /**
   * Scope the lookup by method + path as well as user, so the same key replayed
   * against a different endpoint can't return an unrelated cached body.
   */
  private async lookup({ key, user_id, method, path }: KeyedRequest): Promise<IdempotencyResponseRow | null> {
    return this.idempotencyKeys.findResponse(key, user_id, method, path);
  }

  /**
   * The change of this request: the one an earlier run noted, or one that still
   * has to be made and noted.
   *
   * @txStandalone the note is written by the change's own transaction, which
   * UnitOfWork.transactional opens, never by a caller of this.
   */
  private changeOf(
    request: KeyedRequest,
    earlier: IdempotencyResponseRow | null,
    refused?: (result: unknown) => boolean,
  ): NotedChange {
    const change: NotedChange = {
      noted: earlier?.response_body.length ?? 0,
      ...(earlier ? { earlier: JSON.parse(earlier.response_body) as OneChange['earlier'] } : {}),
      note: async (result) => {
        if (refused?.(result)) return;
        const response_body = JSON.stringify({ result, boot: BOOT });
        await this.idempotencyKeys.noteChange({ ...request, response_body, created_at: now() });
        change.noted = response_body.length;
      },
    };
    return change;
  }

  /**
   * What an answer writes under the key, or null when it writes nothing. A
   * success is kept for the next retry, in the place of the note its change
   * left. One too large to keep leaves that note, which is enough to answer
   * from; a note of that size goes with it, unless a retry already needed it.
   *
   * A refusal or an error writes nothing. Where there is a note its change is
   * saved whatever came after it (its tour was deleted before the retry), and
   * without the note the next retry would make it again.
   */
  private record(
    request: KeyedRequest,
    change: NotedChange | null,
    status_code: number,
    body: unknown,
  ): Promise<void> | null {
    if (status_code < 200 || status_code >= 300) return null;
    const response_body = JSON.stringify(body);
    if (response_body.length > MAX_CACHED_BODY_BYTES) {
      const tooLarge = change && !change.earlier && change.noted > MAX_CACHED_BODY_BYTES;
      return tooLarge ? this.idempotencyKeys.dropNote(request) : null;
    }
    if (change?.noted) return this.idempotencyKeys.answerNoted(request, { status_code, response_body });
    return this.idempotencyKeys.insertIfAbsent({ ...request, status_code, response_body, created_at: now() });
  }

  private replay(row: IdempotencyResponseRow, res: Response): Observable<unknown> {
    res.status(row.status_code);
    return of(JSON.parse(row.response_body));
  }

  private execute(
    request: KeyedRequest,
    change: NotedChange | null,
    res: Response,
    next: CallHandler,
    release: () => void,
  ): Observable<unknown> {
    const originalJson = res.json.bind(res);
    const record = (body: unknown) => this.record(request, change, res.statusCode, body);
    let storing = false;

    res.json = function (body: unknown): Response {
      try {
        const write = record(body);
        if (write !== null) {
          // Fire-and-forget, not awaited: `res.json` is Express's synchronous
          // override contract (it must return `Response` for the caller to
          // keep chaining), and the store write's own errors are already
          // non-fatal (below) — same shape as the legacy synchronous
          // `database.run` this replaces, just genuinely async underneath.
          // The claim is held until the write settles, because on Postgres it
          // outlasts the response and a retry may arrive before it is done.
          // The timer frees the waiter of a write that never settles.
          storing = true;
          const giveUp = setTimeout(release, MAX_STORE_WAIT_MS);
          giveUp.unref();
          void write
            .catch(() => {
              /* Non-fatal: if storage fails, the request still succeeds. */
            })
            .finally(() => {
              clearTimeout(giveUp);
              release();
            });
          return originalJson(body);
        }
      } catch {
        // Non-fatal: if storage fails, the request still succeeds.
      }
      // Release here, not in finalize: this is the point the row exists, and a
      // waiter woken any earlier looks the key up, misses, and runs the handler
      // a second time - the duplicate write the key is meant to prevent.
      release();
      return originalJson(body);
    };

    const answer = change ? runWithChange(change, () => next.handle()) : next.handle();
    return answer.pipe(
      finalize(() => {
        // Backstop for a handler that never reaches res.json: it threw, or it
        // answered through @Res() with send/end. Deferred by a full tick because
        // finalize runs when the handler's observable completes and Nest writes
        // the response several microtasks after that - firing straight away
        // would beat the wrapper above to it on the ordinary path. Once the
        // wrapper is storing the response, the release is its own.
        setImmediate(() => {
          if (!storing) release();
        });
      }),
    );
  }
}
