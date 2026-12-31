import { SqliteEngine } from '../../../src/db/engine/sqlite/sqlite-engine';
import { Days } from '../../../src/db/entities/Days.entity';
import { IdempotencyKeys } from '../../../src/db/entities/IdempotencyKeys.entity';
import { CHANGE_NOTED, type IdempotencyKeysRepository } from '../../../src/db/repositories/IdempotencyKeys.repository';
import { BOOT, ChangesOnce } from '../../../src/nest/common/changes-once';
import { IdempotencyInterceptor } from '../../../src/nest/common/idempotency.interceptor';
import { UnitOfWork } from '../../../src/nest/database/unit-of-work';
import { createSnapshotTestDb } from '../../helpers/db-mock';
import { createTrip, createUser } from '../../helpers/factories';
import { countRows, findRow as findStoredRow, findRows, insertRow } from '../../helpers/factories/rows';
import { resetTestDb } from '../../helpers/test-db';
import { createTestOrm, type TestOrm } from '../../helpers/test-orm';
import { HttpException } from '@nestjs/common';
import type { CallHandler, ExecutionContext } from '@nestjs/common';

import { from, of, lastValueFrom } from 'rxjs';
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';

type ReqShape = {
  method: string;
  headers: Record<string, string>;
  path?: string;
  user?: { id: number };
};

function makeRes() {
  const res = {
    statusCode: 200,
    status: vi.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn((body: unknown) => body),
  };
  return res;
}

class Routes {
  plain(): void {}

  @ChangesOnce()
  marked(): void {}

  @ChangesOnce((result) => result === 'refused')
  mayRefuse(): void {}
}

function ctx(req: ReqShape, res: ReturnType<typeof makeRes>, route = Routes.prototype.plain): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
    getHandler: () => route,
  } as unknown as ExecutionContext;
}

function handler(result: unknown): CallHandler & { handle: ReturnType<typeof vi.fn> } {
  return { handle: vi.fn(() => of(result)) };
}

const testDb = createSnapshotTestDb();
let t: TestOrm;
let idempotencyKeys: IdempotencyKeysRepository;
let userId: number;

beforeAll(async () => {
  t = await createTestOrm(testDb);
  idempotencyKeys = t.repo(IdempotencyKeys);
});
beforeEach(() => {
  resetTestDb(testDb);
  t.clear();
  const { user } = createUser(testDb);
  userId = user.id;
});
afterAll(async () => {
  await t.close();
  testDb.close();
});

const findRow = async (key: string, user: number, method: string, path: string) => {
  const row = await findStoredRow(t, IdempotencyKeys, { key, user, method, path });
  return row ? { status_code: row.status_code, response_body: row.response_body } : undefined;
};

// A few `await Promise.resolve()` hops give the repository's async write
// chain (and its `.finally(release)`) the same room it gets under a real
// event loop, matching the timing this suite already needed before the
// conversion — `insertIfAbsent` is now a genuine repository call, not a
// synchronous `better-sqlite3` write wrapped in a resolved Promise.
async function settle(hops = 8): Promise<void> {
  for (let i = 0; i < hops; i++) await Promise.resolve();
}

describe('IdempotencyInterceptor (parity with the legacy applyIdempotency middleware)', () => {
  it('passes a GET through without touching the store', async () => {
    const h = handler('weather');
    const out = await lastValueFrom(
      await new IdempotencyInterceptor(idempotencyKeys).intercept(ctx({ method: 'GET', headers: {} }, makeRes()), h),
    );
    expect(out).toBe('weather');
    expect(h.handle).toHaveBeenCalled();
  });

  it('passes a mutating request without a key through', async () => {
    const h = handler('done');
    await lastValueFrom(
      await new IdempotencyInterceptor(idempotencyKeys).intercept(
        ctx({ method: 'POST', headers: {}, user: { id: userId } }, makeRes()),
        h,
      ),
    );
    expect(h.handle).toHaveBeenCalled();
  });

  it('passes through when there is no authenticated user', async () => {
    const h = handler('done');
    await lastValueFrom(
      await new IdempotencyInterceptor(idempotencyKeys).intercept(
        ctx({ method: 'POST', headers: { 'x-idempotency-key': 'k' } }, makeRes()),
        h,
      ),
    );
    expect(h.handle).toHaveBeenCalled();
  });

  it('rejects an over-long key with the exact legacy 400 body', async () => {
    const h = handler('done');
    // `intercept` is async now, so the cap is reported as a rejection. Nest's
    // InterceptorsConsumer already awaited the interceptor's result, so a
    // synchronous throw reached it as a rejected promise too: same 400 body.
    const run = () =>
      new IdempotencyInterceptor(idempotencyKeys).intercept(
        ctx({ method: 'POST', headers: { 'x-idempotency-key': 'x'.repeat(129) }, user: { id: userId } }, makeRes()),
        h,
      );
    await expect(run()).rejects.toThrow(HttpException);
    try {
      await run();
    } catch (err) {
      const e = err as HttpException;
      expect(e.getStatus()).toBe(400);
      expect(e.getResponse()).toEqual({ error: 'X-Idempotency-Key exceeds maximum length of 128 characters' });
    }
    expect(h.handle).not.toHaveBeenCalled();
  });

  it('replays a cached response and skips the handler', async () => {
    await insertRow(t, IdempotencyKeys, {
      key: 'k',
      user: userId,
      method: 'POST',
      path: '/api/categories',
      status_code: 201,
      response_body: '{"id":5}',
    });
    const res = makeRes();
    const h = handler('should-not-run');
    const out = await lastValueFrom(
      await new IdempotencyInterceptor(idempotencyKeys).intercept(
        ctx(
          { method: 'POST', headers: { 'x-idempotency-key': 'k' }, path: '/api/categories', user: { id: userId } },
          res,
        ),
        h,
      ),
    );
    expect(res.status).toHaveBeenCalledWith(201);
    expect(out).toEqual({ id: 5 });
    expect(h.handle).not.toHaveBeenCalled();
  });

  it('captures a successful JSON response under the key', async () => {
    const res = makeRes();
    const h = handler({ created: true });
    await lastValueFrom(
      await new IdempotencyInterceptor(idempotencyKeys).intercept(
        ctx(
          { method: 'POST', headers: { 'x-idempotency-key': 'k' }, path: '/api/categories', user: { id: userId } },
          res,
        ),
        h,
      ),
    );
    // Simulate Nest serialising the handler result through the wrapped res.json.
    res.statusCode = 201;
    res.json({ created: true });
    await settle();

    expect(await findRow('k', userId, 'POST', '/api/categories')).toEqual({
      status_code: 201,
      response_body: '{"created":true}',
    });
  });

  it('does not cache a non-2xx response', async () => {
    const res = makeRes();
    const h = handler({ error: 'bad' });
    await lastValueFrom(
      await new IdempotencyInterceptor(idempotencyKeys).intercept(
        ctx(
          { method: 'POST', headers: { 'x-idempotency-key': 'k' }, path: '/api/categories', user: { id: userId } },
          res,
        ),
        h,
      ),
    );
    res.statusCode = 400;
    res.json({ error: 'bad' });
    await settle();

    expect(await findRow('k', userId, 'POST', '/api/categories')).toBeUndefined();
  });

  it('does not cache a body that exceeds the 256 KiB cap', async () => {
    const res = makeRes();
    const big = { blob: 'x'.repeat(300 * 1024) };
    const h = handler(big);
    await lastValueFrom(
      await new IdempotencyInterceptor(idempotencyKeys).intercept(
        ctx(
          { method: 'POST', headers: { 'x-idempotency-key': 'k' }, path: '/api/categories', user: { id: userId } },
          res,
        ),
        h,
      ),
    );
    res.statusCode = 200;
    res.json(big);
    await settle();

    expect(await findRow('k', userId, 'POST', '/api/categories')).toBeUndefined();
  });

  it('swallows a storage failure so the response still succeeds', async () => {
    const failing = {
      findResponse: vi.fn().mockResolvedValue(null),
      insertIfAbsent: vi.fn().mockRejectedValue(new Error('db is locked')),
    } as unknown as IdempotencyKeysRepository;
    const res = makeRes();
    const h = handler({ ok: true });
    await lastValueFrom(
      await new IdempotencyInterceptor(failing).intercept(
        ctx(
          { method: 'POST', headers: { 'x-idempotency-key': 'k' }, path: '/api/categories', user: { id: userId } },
          res,
        ),
        h,
      ),
    );
    res.statusCode = 201;
    const returned = res.json({ ok: true });
    await settle();

    expect(failing.insertIfAbsent).toHaveBeenCalledTimes(1);
    expect(returned).toEqual({ ok: true });
  });

  it('makes an overlapping replay of the same key wait, then answers it from the first response', async () => {
    // The row only appears once the first request answers, so without the
    // in-flight map both of these would miss the SELECT and both would run.
    const interceptor = new IdempotencyInterceptor(idempotencyKeys);

    // The first handler is still running when the second request arrives.
    let finish!: (value: unknown) => void;
    const slow = {
      handle: vi.fn(() =>
        from(
          new Promise((resolve) => {
            finish = resolve;
          }),
        ),
      ),
    };
    const firstRes = makeRes();
    const first = lastValueFrom(
      await interceptor.intercept(
        ctx(
          { method: 'POST', headers: { 'x-idempotency-key': 'k' }, path: '/api/places', user: { id: userId } },
          firstRes,
        ),
        slow,
      ),
    );

    const secondHandler = handler({ id: 'second' });
    const secondRes = makeRes();
    const second = lastValueFrom(
      await interceptor.intercept(
        ctx(
          { method: 'POST', headers: { 'x-idempotency-key': 'k' }, path: '/api/places', user: { id: userId } },
          secondRes,
        ),
        secondHandler,
      ),
    );

    // The order Nest uses, and the one that makes this test worth having: the
    // handler's observable completes FIRST, and the response - which is what
    // stores the row - is written a few microtasks later. Release the waiter any
    // earlier and it looks the key up, misses, and runs the handler again.
    finish({ id: 'first' });
    // Nest is several microtask hops from the completion to the write
    // (transformToResult -> lastValueFrom -> apply), so give the waiter the same
    // room it gets in production to wake up too early — plus the repository
    // write's own async chain (`insertIfAbsent`'s promise + its `.finally`).
    firstRes.statusCode = 201;
    firstRes.json({ id: 'first' });
    await settle(12);

    expect(await first).toEqual({ id: 'first' });
    expect(await second).toEqual({ id: 'first' });
    expect(secondHandler.handle).not.toHaveBeenCalled();
    expect(secondRes.status).toHaveBeenCalledWith(201);
  });

  it('runs the waiting request itself when the first one cached nothing', async () => {
    const interceptor = new IdempotencyInterceptor(idempotencyKeys);

    let finish!: (value: unknown) => void;
    const slow = {
      handle: vi.fn(() =>
        from(
          new Promise((resolve) => {
            finish = resolve;
          }),
        ),
      ),
    };
    const first = lastValueFrom(
      await interceptor.intercept(
        ctx(
          { method: 'POST', headers: { 'x-idempotency-key': 'k' }, path: '/api/places', user: { id: userId } },
          makeRes(),
        ),
        slow,
      ),
    );

    const secondHandler = handler({ id: 'second' });
    const second = lastValueFrom(
      await interceptor.intercept(
        ctx(
          { method: 'POST', headers: { 'x-idempotency-key': 'k' }, path: '/api/places', user: { id: userId } },
          makeRes(),
        ),
        secondHandler,
      ),
    );

    // Nothing writes a response here, so the waiter is freed by the backstop in
    // finalize, which defers a full tick past the response write.
    finish({ id: 'first' });
    await first;
    expect(await second).toEqual({ id: 'second' });
    expect(secondHandler.handle).toHaveBeenCalled();
  });

  it('treats a PATCH as a mutating method', async () => {
    const res = makeRes();
    const h = handler('done');
    await lastValueFrom(
      await new IdempotencyInterceptor(idempotencyKeys).intercept(
        ctx(
          { method: 'PATCH', headers: { 'x-idempotency-key': 'k' }, path: '/api/categories/1', user: { id: userId } },
          res,
        ),
        h,
      ),
    );
    expect(h.handle).toHaveBeenCalled();
  });

  it('IDEMP-RACE-001 (rule 11 mutation proof): the in-flight slot is claimed BEFORE the first await, so a concurrent request for the same key never issues its own lookup', async () => {
    // Regression guard for the exact bug rule 11 warns about: if
    // `inFlight.set()` (this.claim) were moved back to AFTER `await
    // this.lookup(...)`, the SECOND call below would run its synchronous
    // prefix (which now includes NO claim yet) before the first call's
    // lookup — gated open here by `gate` — resolves, and would issue its own
    // `findResponse` call instead of finding `pending` and waiting. Holding
    // the repository's lookup open with a controlled promise makes the race
    // window deterministic instead of timing-dependent.
    let resolveLookup!: () => void;
    const gate = new Promise<void>((resolve) => {
      resolveLookup = resolve;
    });
    const findResponse = vi.fn(async () => {
      await gate;
      return null;
    });
    const gatedRepo = {
      findResponse,
      insertIfAbsent: vi.fn().mockResolvedValue(undefined),
    } as unknown as IdempotencyKeysRepository;
    const interceptor = new IdempotencyInterceptor(gatedRepo);

    const firstHandler = handler({ id: 'a' });
    const secondHandler = handler({ id: 'b' });
    const reqOpts = {
      method: 'POST',
      headers: { 'x-idempotency-key': 'race' },
      path: '/api/places',
      user: { id: userId },
    };

    // Fired back to back, synchronously — exactly how two nearly-simultaneous
    // HTTP requests reach the interceptor.
    const firstPromise = interceptor.intercept(ctx(reqOpts, makeRes()), firstHandler);
    const secondPromise = interceptor.intercept(ctx(reqOpts, makeRes()), secondHandler);

    // Both `intercept()` calls have now run their full synchronous prefix
    // (each up to its own first genuine await) while `gate` is still open.
    await Promise.resolve();
    expect(findResponse).toHaveBeenCalledTimes(1);

    resolveLookup();
    await Promise.all([firstPromise, secondPromise]);
  });

  describe('while the response is still being stored (#3505)', () => {
    const POST = {
      method: 'POST',
      headers: { 'x-idempotency-key': 'k' },
      path: '/api/places',
      user: { id: 1 },
    };
    const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

    /** A store whose write ends when the test says so, the way a Postgres round trip outlasts the response. */
    function slowStore() {
      const rows = new Map<string, { status_code: number; response_body: string }>();
      const writes: { finish: () => void; fail: () => void }[] = [];
      const repo = {
        findResponse: vi.fn(async (key: string) => rows.get(key) ?? null),
        insertIfAbsent: vi.fn(
          (row: { key: string; status_code: number; response_body: string }) =>
            new Promise<void>((resolve, reject) => {
              writes.push({
                finish: () => {
                  rows.set(row.key, row);
                  resolve();
                },
                fail: () => reject(new Error('connection lost')),
              });
            }),
        ),
      } as unknown as IdempotencyKeysRepository;
      return { interceptor: new IdempotencyInterceptor(repo), writes };
    }

    /** Runs one request to the end the way Nest does: the handler completes, then its result goes through res.json. */
    async function send(interceptor: IdempotencyInterceptor, next: CallHandler) {
      const res = makeRes();
      const body = await lastValueFrom(await interceptor.intercept(ctx(POST, res), next));
      return { body, sent: res.json(body) };
    }

    it('IDEMP-STORE-001: holds a retry that arrives after the response until the record is stored, then replays it', async () => {
      const { interceptor, writes } = slowStore();
      // The response goes out while the write is still open.
      expect((await send(interceptor, handler({ id: 'first' }))).sent).toEqual({ id: 'first' });
      await tick();

      const again = handler({ id: 'second' });
      const retry = send(interceptor, again);
      await tick();
      expect(again.handle).not.toHaveBeenCalled();

      writes[0].finish();
      expect((await retry).body).toEqual({ id: 'first' });
      expect(again.handle).not.toHaveBeenCalled();
    });

    it('IDEMP-STORE-002: a failed write frees the retry, which then runs itself', async () => {
      const { interceptor, writes } = slowStore();
      await send(interceptor, handler({ id: 'first' }));
      await tick();
      const again = handler({ id: 'second' });
      const retry = send(interceptor, again);
      writes[0].fail();
      expect((await retry).body).toEqual({ id: 'second' });
      expect(again.handle).toHaveBeenCalledTimes(1);
      writes[1].finish();
    });

    it('IDEMP-STORE-003: a write that never settles frees the retry after 30 seconds', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const { interceptor, writes } = slowStore();
        await send(interceptor, handler({ id: 'first' }));
        const again = handler({ id: 'second' });
        const retry = send(interceptor, again);
        await vi.advanceTimersByTimeAsync(29_000);
        await tick();
        expect(again.handle).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1_000);
        expect((await retry).body).toEqual({ id: 'second' });
        writes[1].finish();
      } finally {
        vi.useRealTimers();
      }
    });

    it('IDEMP-STORE-004: of two retries waiting on a request that stored nothing, one runs and the other gets its response', async () => {
      const { interceptor, writes } = slowStore();
      let fail!: (err: Error) => void;
      const failing = {
        handle: () => from(new Promise((_resolve, reject) => (fail = reject))),
      };
      const first = send(interceptor, failing);
      await tick();
      const second = handler({ id: 'second' });
      const third = handler({ id: 'third' });
      const secondSent = send(interceptor, second);
      const thirdSent = send(interceptor, third);

      fail(new Error('handler threw'));
      await expect(first).rejects.toThrow('handler threw');
      expect((await secondSent).body).toEqual({ id: 'second' });
      await tick();
      writes[0].finish();
      expect((await thirdSent).body).toEqual({ id: 'second' });
      expect(third.handle).not.toHaveBeenCalled();
    });
  });

  describe('when the server goes down between a change and its answer (@ChangesOnce)', () => {
    const PATH = '/api/trips/1/days';
    let uow: UnitOfWork;
    let tripId: number;

    beforeAll(() => {
      uow = new UnitOfWork(t.em, new SqliteEngine());
    });
    beforeEach(() => {
      tripId = createTrip(testDb, userId).id;
    });

    const addDay = (day_number: number) =>
      t.repo(Days).createDay({ trip_id: tripId, day_number, date: null, notes: null });
    const days = () => countRows(t, Days, { trip: tripId });
    const stored = () => findRow('k', userId, 'POST', PATH);

    /** Runs a request the way Nest does, an error answered by the exception filter included. */
    async function send(handle: () => Promise<unknown>, route = Routes.prototype.marked) {
      const req = { method: 'POST', headers: { 'x-idempotency-key': 'k' }, path: PATH, user: { id: userId } };
      const res = makeRes();
      try {
        const next = { handle: () => from(handle()) };
        const answer = await new IdempotencyInterceptor(idempotencyKeys).intercept(ctx(req, res, route), next);
        const body = await lastValueFrom(answer);
        // Read now: the interceptor put its own res.json there.
        res.json(body);
      } catch (err) {
        res.status(err instanceof HttpException ? err.getStatus() : 500).json({ error: (err as Error).message });
      }
      await new Promise((resolve) => setTimeout(resolve, 5));
      return res.statusCode;
    }

    /** A handler that adds a day and answers with it, stopped in between while `answer` throws. */
    const create = (answer: (id: number) => unknown) => async () => {
      const day = await uow.transactional(() => addDay(1));
      return answer(day.id);
    };
    const down = (): never => {
      throw new Error('the server goes down');
    };

    it('IDEMP-ONCE-001: the change commits with a note of what it returned, and the answer takes the place of it', async () => {
      const seen: unknown[] = [];
      await send(async () => {
        const id = await uow.transactional(async () => (await addDay(1)).id);
        seen.push(id, await stored());
        return { day: { id } };
      });
      const [id, note] = seen;
      expect(note).toEqual({ status_code: CHANGE_NOTED, response_body: JSON.stringify({ result: id, boot: BOOT }) });
      expect(await stored()).toEqual({ status_code: 200, response_body: JSON.stringify({ day: { id } }) });
    });

    it('IDEMP-ONCE-002: a retry of a request that never answered gets what its change returned instead of a second one', async () => {
      expect(await send(create(down))).toBe(500);
      expect(await days()).toBe(1);

      const answers: number[] = [];
      expect(await send(create((id) => ({ day: answers.push(id) })))).toBe(200);
      expect(await days()).toBe(1);
      expect(await stored()).toEqual({ status_code: 200, response_body: '{"day":1}' });
      expect(answers).toEqual((await findRows(t, Days, { trip: tripId })).map((day) => day.id));
    });

    it('IDEMP-ONCE-003: a change that is rolled back leaves no note, so the retry makes it', async () => {
      const failing = async () => uow.transactional(async () => addDay(1).then(down));
      expect(await send(failing)).toBe(500);
      expect([await days(), await stored()]).toEqual([0, undefined]);
      await send(create((id) => ({ id })));
      expect(await days()).toBe(1);
    });

    it('IDEMP-ONCE-004: a refusal the change returns is not noted, so the same key can be sent with something else', async () => {
      const refused = (answer: () => unknown) => async () => {
        await uow.transactional(() => Promise.resolve('refused'));
        return answer();
      };
      const conflict = (): never => {
        throw new HttpException({ error: 'conflict' }, 409);
      };
      expect(await send(refused(down), Routes.prototype.mayRefuse)).toBe(500);
      expect(await stored()).toBeUndefined();
      expect(await send(refused(conflict), Routes.prototype.mayRefuse)).toBe(409);
      expect(await stored()).toBeUndefined();
      await send(
        create((id) => ({ id })),
        Routes.prototype.mayRefuse,
      );
      expect(await days()).toBe(1);
    });

    it('IDEMP-ONCE-005: only the first transaction is the change; those inside it and after it run again', async () => {
      const follow = vi.fn(async () => undefined);
      const handle = (answer: () => unknown) => async () => {
        await uow.transactional(async () => {
          await addDay(1);
          await uow.transactional(() => addDay(2));
        });
        await uow.transactional(follow);
        return answer();
      };
      await send(handle(down));
      await send(handle(() => 'done'));
      expect(await days()).toBe(2);
      expect(follow).toHaveBeenCalledTimes(2);
    });

    it('IDEMP-ONCE-006: an answer too large to keep leaves the note, and the retry answers from it', async () => {
      const large = create((id) => ({ id, text: 'x'.repeat(256 * 1024) }));
      await send(large);
      expect(await stored()).toMatchObject({ status_code: CHANGE_NOTED });
      expect(await send(large)).toBe(200);
      expect(await days()).toBe(1);
    });

    /** The same with a change that returns more than is kept of an answer. */
    const large = (answer: (row: string) => unknown) => async () =>
      answer(await uow.transactional(async () => addDay(1).then(() => 'x'.repeat(256 * 1024))));

    it('IDEMP-ONCE-007: a change that returns too much to keep is noted all the same, for the retry', async () => {
      expect(await send(large(down))).toBe(500);
      expect(await stored()).toMatchObject({ status_code: CHANGE_NOTED });
      // The retry's answer is too large to keep as well, so the note stays for the next one.
      expect(await send(large((row) => row))).toBe(200);
      expect(await stored()).toMatchObject({ status_code: CHANGE_NOTED });
      expect(await send(large((row) => row.length))).toBe(200);
      expect(await stored()).toMatchObject({ status_code: 200 });
      expect(await days()).toBe(1);
    });

    it('IDEMP-ONCE-011: a note too large to keep goes once its change was answered', async () => {
      expect(await send(large((row) => row))).toBe(200);
      expect([await days(), await stored()]).toEqual([1, undefined]);
    });

    it('IDEMP-ONCE-008: a key that was taken meanwhile refuses the change with its note', async () => {
      const handle = async () =>
        uow.transactional(async () => {
          await addDay(1);
          await idempotencyKeys.noteChange({
            ...{ key: 'k', user_id: userId, method: 'POST', path: PATH },
            response_body: '{}',
            created_at: 1,
          });
        });
      expect(await send(handle)).toBe(500);
      expect([await days(), await stored()]).toEqual([0, undefined]);
    });

    it('IDEMP-ONCE-009: a route without the mark notes nothing', async () => {
      expect(await send(create(down), Routes.prototype.plain)).toBe(500);
      expect([await days(), await stored()]).toEqual([1, undefined]);
    });

    it('IDEMP-ONCE-010: a refusal that comes after a create was saved leaves the note, so no retry makes it again', async () => {
      const gone = (): never => {
        throw new HttpException({ error: 'Tour not found' }, 404);
      };
      expect(await send(create(down))).toBe(500);
      expect(await send(create(gone))).toBe(404);
      expect(await send(create(gone))).toBe(404);
      expect(await days()).toBe(1);
    });
  });
});
