// FE-ATLAS2-DATA-040 to FE-ATLAS2-DATA-075: the account's own write queue (the
// Atlas) - what has to wait, how a pass replays, and how it settles each answer.
import 'fake-indexeddb/auto';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../tests/helpers/msw/server';
import { clearAll, MUTATION_SCHEMA_VERSION, offlineDb, type UserQueuedMutation } from '../db/offlineDb';
import { keepAtlasPart, keptAtlasPart } from './atlasSnapshot';
import { setAuthed } from './authGate';
import { mutationQueue } from './mutationQueue';
import { _resetNetworkMode, setForcedOffline } from './networkMode';
import { MAX_SERVER_ERROR_ATTEMPTS, SERVER_ERROR_BACKOFF_MS, STUCK_SYNCING_MS } from './queuePolicy';
import { userMutationQueue } from './userMutationQueue';

function setOnline(value: boolean): void {
  Object.defineProperty(navigator, 'onLine', { value, writable: true, configurable: true });
}

let seq = 0;

/** A row as the queue stores it, written straight into Dexie. */
async function row(over: Partial<UserQueuedMutation> = {}): Promise<UserQueuedMutation> {
  seq += 1;
  const r: UserQueuedMutation = {
    id: `id-${seq}`,
    method: 'POST',
    url: `/addons/atlas/country/C${seq}/mark`,
    ids: {},
    body: null,
    resource: 'atlasCountry',
    entity: `atlasCountry:C${seq}`,
    createdAt: 100 + seq,
    status: 'pending',
    attempts: 0,
    lastError: null,
    schemaVersion: MUTATION_SCHEMA_VERSION,
    buildVersion: '',
    ...over,
  };
  await offlineDb.userMutationQueue.put(r);
  return r;
}

interface Sent {
  method: string;
  path: string;
  key: string | null;
  body: unknown;
}

let sent: Sent[];

/** Answer every request below /api/addons/atlas with `answer(path)`, recording what came in. */
function serve(answer: (path: string, method: string) => Response | Promise<Response>): void {
  server.use(
    http.all('/api/addons/atlas/*', async ({ request }) => {
      const path = new URL(request.url).pathname;
      const text = await request.text();
      sent.push({
        method: request.method,
        path,
        key: request.headers.get('X-Idempotency-Key'),
        body: text ? (JSON.parse(text) as unknown) : null,
      });
      return answer(path, request.method);
    })
  );
}

const get = (id: string) => offlineDb.userMutationQueue.get(id);

beforeEach(async () => {
  await clearAll();
  mutationQueue._resetFlushing();
  _resetNetworkMode();
  setAuthed(true);
  setOnline(true);
  seq = 0;
  sent = [];
});

afterEach(() => {
  vi.restoreAllMocks();
  setAuthed(false);
  setOnline(true);
  _resetNetworkMode();
});

describe('enqueue', () => {
  it('FE-ATLAS2-DATA-040: a queued write is stamped pending, with the format and a FIFO time', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(5000);
    const id = await userMutationQueue.enqueue({
      id: 'a',
      method: 'POST',
      url: '/addons/atlas/country/DE/mark',
      ids: {},
      body: null,
      resource: 'atlasCountry',
      entity: 'atlasCountry:DE',
    });
    await userMutationQueue.enqueue({
      id: 'b',
      method: 'DELETE',
      url: '/addons/atlas/country/DE/mark',
      ids: {},
      body: null,
      resource: 'atlasCountry',
      entity: 'atlasCountry:DE',
    });

    expect(id).toBe('a');
    const a = await get('a');
    expect(a).toMatchObject({
      status: 'pending',
      attempts: 0,
      lastError: null,
      schemaVersion: MUTATION_SCHEMA_VERSION,
      createdAt: 5000,
    });
    expect(typeof a?.buildVersion).toBe('string');
    // Same millisecond: the second one still sorts after the first.
    expect((await get('b'))?.createdAt).toBe(5001);
  });

  it('FE-ATLAS2-DATA-041: the time counter starts over after a reset', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(10);
    const input = {
      method: 'POST' as const,
      url: '/x',
      ids: {},
      body: null,
      resource: 'atlasCountry',
      entity: 'atlasCountry:X',
    };
    await userMutationQueue.enqueue({ ...input, id: 'one' });
    await userMutationQueue.enqueue({ ...input, id: 'two' });
    userMutationQueue._reset();
    await userMutationQueue.enqueue({ ...input, id: 'three' });
    expect((await get('two'))?.createdAt).toBe(11);
    expect((await get('three'))?.createdAt).toBe(10);
  });
});

describe('mustQueue', () => {
  it('FE-ATLAS2-DATA-042: online with an empty queue a write goes straight out', async () => {
    expect(await userMutationQueue.mustQueue('atlasCountry:DE', [])).toBe(false);
  });

  it('FE-ATLAS2-DATA-043: offline, by the device or by the switch, every write waits', async () => {
    setOnline(false);
    expect(await userMutationQueue.mustQueue('atlasCountry:DE', [])).toBe(true);
    setOnline(true);
    setForcedOffline(true);
    expect(await userMutationQueue.mustQueue(null, [])).toBe(true);
  });

  it('FE-ATLAS2-DATA-044: a write naming a create still waiting here (negative id) waits', async () => {
    expect(await userMutationQueue.mustQueue('atlasBucket:-3', [5, -3])).toBe(true);
  });

  it('FE-ATLAS2-DATA-045: any pending or syncing row puts a write in line, whatever its entity', async () => {
    await row({ entity: 'atlasCountry:FR', status: 'syncing' });
    expect(await userMutationQueue.mustQueue('atlasCountry:DE', [])).toBe(true);
  });

  it('FE-ATLAS2-DATA-046: a parked row holds back only its own entity', async () => {
    await row({ entity: 'atlasCountry:FR', status: 'failed' });
    expect(await userMutationQueue.mustQueue('atlasCountry:DE', [])).toBe(false);
    expect(await userMutationQueue.mustQueue('atlasCountry:FR', [])).toBe(true);
    expect(await userMutationQueue.mustQueue(null, [])).toBe(false);
  });
});

describe('flushPass replays', () => {
  it('FE-ATLAS2-DATA-047: a pending write is sent with its id as idempotency key, dropped and laid into the kept reads', async () => {
    await keepAtlasPart('stats', { countries: [], stats: { totalCountries: 0 } });
    serve(() => HttpResponse.json({ success: true }));
    const r = await row({ url: '/addons/atlas/country/DE/mark', entity: 'atlasCountry:DE', body: { a: 1 } });

    await userMutationQueue.flushPass();

    expect(sent).toEqual([{ method: 'POST', path: '/api/addons/atlas/country/DE/mark', key: r.id, body: { a: 1 } }]);
    expect(await get(r.id)).toBeUndefined();
    const stats = (await keptAtlasPart('stats'))?.data as { countries: Array<{ code: string }> };
    expect(stats.countries.map((c) => c.code)).toEqual(['DE']);
  });

  it('FE-ATLAS2-DATA-048: rows go out oldest first', async () => {
    serve(() => HttpResponse.json({ success: true }));
    await row({ url: '/addons/atlas/country/B/mark', createdAt: 20 });
    await row({ url: '/addons/atlas/country/A/mark', createdAt: 10 });

    await userMutationQueue.flushPass();

    expect(sent.map((s) => s.path)).toEqual(['/api/addons/atlas/country/A/mark', '/api/addons/atlas/country/B/mark']);
    expect(await offlineDb.userMutationQueue.count()).toBe(0);
  });

  it('FE-ATLAS2-DATA-049: a write that is no Atlas write is sent and dropped without touching the kept reads', async () => {
    await keepAtlasPart('bucketList', [{ id: 1 }]);
    serve(() => HttpResponse.json({ ok: true }));
    const r = await row({ method: 'DELETE', url: '/addons/atlas/bucket-list/1', resource: 'other', entity: 'other:1' });

    await userMutationQueue.flushPass();

    expect(sent).toHaveLength(1);
    expect(await get(r.id)).toBeUndefined();
    expect((await keptAtlasPart('bucketList'))?.data).toEqual([{ id: 1 }]);
  });

  it('FE-ATLAS2-DATA-050: a create learns its real id, and the later writes naming it use it, in memory and on disk', async () => {
    serve((path, method) => {
      if (method === 'POST') return HttpResponse.json({ id: 42 });
      if (path.endsWith('/42') && method === 'PUT') return HttpResponse.json({ ok: true });
      return HttpResponse.json({ error: 'down' }, { status: 503 });
    });
    const create = await row({
      url: '/addons/atlas/bucket-list',
      resource: 'atlasBucket',
      entity: 'atlasBucket:-5',
      tempId: -5,
      createdAt: 1,
    });
    const edit = await row({
      method: 'PUT',
      url: '/addons/atlas/bucket-list/{id}',
      ids: { id: -5 },
      resource: 'atlasBucket',
      entity: 'atlasBucket:-5',
      createdAt: 2,
    });
    const remove = await row({
      method: 'DELETE',
      url: '/addons/atlas/bucket-list/{id}/thing',
      ids: { id: -5, other: 3 },
      resource: 'atlasBucket',
      entity: 'atlasBucket:-5',
      createdAt: 3,
    });

    await userMutationQueue.flushPass();

    expect(sent.map((s) => `${s.method} ${s.path}`)).toEqual([
      'POST /api/addons/atlas/bucket-list',
      'PUT /api/addons/atlas/bucket-list/42',
      'DELETE /api/addons/atlas/bucket-list/42/thing',
    ]);
    expect(await get(create.id)).toBeUndefined();
    expect(await get(edit.id)).toBeUndefined();
    // The delete met a 503 and waits, already naming the real id.
    expect(await get(remove.id)).toMatchObject({
      ids: { id: 42, other: 3 },
      entity: 'atlasBucket:42',
      status: 'pending',
    });
  });

  it('FE-ATLAS2-DATA-051: a create answered without a numeric id teaches nothing; its dependent is parked', async () => {
    serve(() => HttpResponse.json({ id: 'not-a-number' }));
    await row({ url: '/addons/atlas/bucket-list', resource: 'atlasBucket', entity: 'atlasBucket:-1', tempId: -1 });
    const dep = await row({
      method: 'DELETE',
      url: '/addons/atlas/bucket-list/{id}',
      ids: { id: -1 },
      resource: 'atlasBucket',
      entity: 'atlasBucket:-1',
    });

    await userMutationQueue.flushPass();

    expect(sent).toHaveLength(1);
    expect(await get(dep.id)).toMatchObject({
      status: 'failed',
      attempts: 1,
      lastError: 'unresolved temp id (dependent create did not sync)',
    });
  });

  it('FE-ATLAS2-DATA-052: a write naming a create that never synced is parked and holds back its entity, not the others', async () => {
    serve(() => HttpResponse.json({ success: true }));
    const orphan = await row({
      method: 'DELETE',
      url: '/addons/atlas/bucket-list/{id}',
      ids: { id: -9 },
      resource: 'atlasBucket',
      entity: 'atlasBucket:-9',
      createdAt: 1,
    });
    const behind = await row({ resource: 'atlasBucket', entity: 'atlasBucket:-9', url: '/x/behind', createdAt: 2 });
    const other = await row({ url: '/addons/atlas/country/PT/mark', entity: 'atlasCountry:PT', createdAt: 3 });

    await userMutationQueue.flushPass();

    expect((await get(orphan.id))?.status).toBe('failed');
    expect((await get(behind.id))?.status).toBe('pending');
    expect(await get(other.id)).toBeUndefined();
    expect(sent.map((s) => s.path)).toEqual(['/api/addons/atlas/country/PT/mark']);
  });
});

describe('flushPass settles a failed replay', () => {
  it('FE-ATLAS2-DATA-053: a delete answered 404 did its job and is dropped; the pass goes on', async () => {
    serve((path) =>
      path.includes('bucket-list')
        ? HttpResponse.json({ error: 'gone' }, { status: 404 })
        : HttpResponse.json({ success: true })
    );
    const del = await row({ method: 'DELETE', url: '/addons/atlas/bucket-list/7', entity: 'atlasBucket:7' });
    const next = await row();

    await userMutationQueue.flushPass();

    expect(await get(del.id)).toBeUndefined();
    expect(await get(next.id)).toBeUndefined();
    expect(sent).toHaveLength(2);
  });

  it('FE-ATLAS2-DATA-054: a refusal (4xx) is parked and holds back the later writes to that entity only', async () => {
    serve((path) =>
      path.includes('/DE/') ? HttpResponse.json({ error: 'no' }, { status: 409 }) : HttpResponse.json({ success: true })
    );
    const refused = await row({ url: '/addons/atlas/country/DE/mark', entity: 'atlasCountry:DE', createdAt: 1 });
    const sameEntity = await row({
      method: 'DELETE',
      url: '/addons/atlas/country/DE/mark',
      entity: 'atlasCountry:DE',
      createdAt: 2,
    });
    const otherEntity = await row({ url: '/addons/atlas/country/FR/mark', entity: 'atlasCountry:FR', createdAt: 3 });

    await userMutationQueue.flushPass();

    const parked = await get(refused.id);
    expect(parked).toMatchObject({ status: 'failed', attempts: 1 });
    expect(parked?.lastError).toContain('409');
    expect(parked?.retryAfter).toBeUndefined();
    expect((await get(sameEntity.id))?.status).toBe('pending');
    expect(await get(otherEntity.id)).toBeUndefined();
  });

  it('FE-ATLAS2-DATA-055: a 404 on a POST is a refusal, not a success', async () => {
    serve(() => HttpResponse.json({ error: 'missing' }, { status: 404 }));
    const r = await row();
    await userMutationQueue.flushPass();
    expect((await get(r.id))?.status).toBe('failed');
  });

  it('FE-ATLAS2-DATA-056: a retryable status puts the row back in line and stops the pass', async () => {
    serve(() => HttpResponse.json({ error: 'slow' }, { status: 408 }));
    const first = await row({ attempts: 2, createdAt: 1 });
    const second = await row({ createdAt: 2 });

    await userMutationQueue.flushPass();

    expect(sent).toHaveLength(1);
    const back = await get(first.id);
    expect(back).toMatchObject({ status: 'pending', attempts: 3 });
    expect(back?.lastError).toContain('408');
    expect(back?.retryAfter).toBeUndefined();
    expect((await get(second.id))?.status).toBe('pending');
  });

  it('FE-ATLAS2-DATA-057: a request that never reaches the server goes back in line and stops the pass', async () => {
    serve(() => HttpResponse.error());
    const first = await row({ createdAt: 1 });
    await row({ createdAt: 2 });

    await userMutationQueue.flushPass();

    expect(sent).toHaveLength(1);
    expect(await get(first.id)).toMatchObject({ status: 'pending', attempts: 1 });
  });

  it('FE-ATLAS2-DATA-058: a server error is retried later with a growing gap and stops the pass', async () => {
    serve(() => HttpResponse.json({ error: 'boom' }, { status: 500 }));
    const before = Date.now();
    const first = await row({ attempts: 2, createdAt: 1 });
    await row({ createdAt: 2 });

    await userMutationQueue.flushPass();

    expect(sent).toHaveLength(1);
    const back = await get(first.id);
    expect(back).toMatchObject({ status: 'pending', attempts: 3 });
    // Third try: 30 s doubled twice.
    expect(back?.retryAfter ?? 0).toBeGreaterThanOrEqual(before + SERVER_ERROR_BACKOFF_MS * 4);
    expect(back?.retryAfter ?? 0).toBeLessThan(Date.now() + SERVER_ERROR_BACKOFF_MS * 4 + 1);
  });

  it('FE-ATLAS2-DATA-059: a server error on the last allowed try parks the write', async () => {
    serve(() => HttpResponse.json({ error: 'boom' }, { status: 502 }));
    const r = await row({ attempts: MAX_SERVER_ERROR_ATTEMPTS - 1 });

    await userMutationQueue.flushPass();

    expect(await get(r.id)).toMatchObject({ status: 'failed', attempts: MAX_SERVER_ERROR_ATTEMPTS });
  });
});

describe('flushPass skips and stops', () => {
  it('FE-ATLAS2-DATA-060: a row whose retry time has not come stops the pass before sending', async () => {
    serve(() => HttpResponse.json({ success: true }));
    const waiting = await row({ retryAfter: Date.now() + 60_000, createdAt: 1 });
    await row({ createdAt: 2 });

    await userMutationQueue.flushPass();

    expect(sent).toHaveLength(0);
    expect((await get(waiting.id))?.status).toBe('pending');
  });

  it('FE-ATLAS2-DATA-061: a row whose retry time has passed is sent', async () => {
    serve(() => HttpResponse.json({ success: true }));
    const r = await row({ retryAfter: Date.now() - 1 });
    await userMutationQueue.flushPass();
    expect(sent).toHaveLength(1);
    expect(await get(r.id)).toBeUndefined();
  });

  it('FE-ATLAS2-DATA-062: a row from a newer format is left alone and holds back its entity', async () => {
    serve(() => HttpResponse.json({ success: true }));
    const newer = await row({ schemaVersion: MUTATION_SCHEMA_VERSION + 1, entity: 'atlasCountry:DE', createdAt: 1 });
    const behind = await row({ entity: 'atlasCountry:DE', createdAt: 2 });
    const other = await row({ entity: 'atlasCountry:FR', url: '/addons/atlas/country/FR/mark', createdAt: 3 });

    await userMutationQueue.flushPass();

    expect(await get(newer.id)).toMatchObject({ status: 'pending', attempts: 0 });
    expect((await get(behind.id))?.status).toBe('pending');
    expect(await get(other.id)).toBeUndefined();
    expect(sent.map((s) => s.path)).toEqual(['/api/addons/atlas/country/FR/mark']);
  });

  it('FE-ATLAS2-DATA-063: a row parked earlier holds back the later writes to its entity, an older one still goes', async () => {
    serve(() => HttpResponse.json({ success: true }));
    await row({ status: 'failed', entity: 'atlasCountry:DE', createdAt: 10 });
    await row({ status: 'failed', entity: 'atlasCountry:DE', createdAt: 5 });
    const older = await row({ entity: 'atlasCountry:DE', url: '/addons/atlas/country/DE/older', createdAt: 1 });
    const later = await row({ entity: 'atlasCountry:DE', createdAt: 20 });

    await userMutationQueue.flushPass();

    expect(await get(older.id)).toBeUndefined();
    expect((await get(later.id))?.status).toBe('pending');
    expect(sent.map((s) => s.path)).toEqual(['/api/addons/atlas/country/DE/older']);
  });

  it('FE-ATLAS2-DATA-064: a row stuck on syncing past the limit is replayed, a fresh one is not', async () => {
    serve(() => HttpResponse.json({ success: true }));
    const stuck = await row({ status: 'syncing', syncingSince: Date.now() - STUCK_SYNCING_MS - 1000 });
    const stuckUnstamped = await row({ status: 'syncing' });
    const fresh = await row({ status: 'syncing', syncingSince: Date.now() + 60_000 });

    await userMutationQueue.flushPass();

    expect(await get(stuck.id)).toBeUndefined();
    expect(await get(stuckUnstamped.id)).toBeUndefined();
    expect((await get(fresh.id))?.status).toBe('syncing');
    expect(sent).toHaveLength(2);
  });

  it('FE-ATLAS2-DATA-065: logged out or offline, a pass sends nothing', async () => {
    serve(() => HttpResponse.json({ success: true }));
    const r = await row();
    setAuthed(false);
    await userMutationQueue.flushPass();
    setAuthed(true);
    setForcedOffline(true);
    await userMutationQueue.flushPass();

    expect(sent).toHaveLength(0);
    expect((await get(r.id))?.status).toBe('pending');
  });

  it('FE-ATLAS2-DATA-066: a logout during the pass stops it before the next row', async () => {
    serve(() => {
      setAuthed(false);
      return HttpResponse.json({ success: true });
    });
    await row({ createdAt: 1 });
    const second = await row({ createdAt: 2 });

    await userMutationQueue.flushPass();

    expect(sent).toHaveLength(1);
    expect((await get(second.id))?.status).toBe('pending');
  });
});

describe('count, retry, discard', () => {
  it('FE-ATLAS2-DATA-067: count reads the rows in the given states', async () => {
    await row({ status: 'pending' });
    await row({ status: 'syncing' });
    await row({ status: 'failed' });
    expect(await userMutationQueue.count(['pending', 'syncing'])).toBe(2);
    expect(await userMutationQueue.count(['failed'])).toBe(1);
  });

  it('FE-ATLAS2-DATA-068: retryFailed puts every parked row back in line from a fresh start', async () => {
    const parked = await row({ status: 'failed', attempts: 8, lastError: 'x', retryAfter: 99 });
    const pending = await row({ attempts: 2 });
    await userMutationQueue.retryFailed();
    expect(await get(parked.id)).toMatchObject({ status: 'pending', attempts: 0, lastError: null });
    expect((await get(parked.id))?.retryAfter).toBeUndefined();
    expect((await get(pending.id))?.attempts).toBe(2);
  });

  it('FE-ATLAS2-DATA-069: discardFailed drops the parked rows only', async () => {
    const parked = await row({ status: 'failed' });
    const pending = await row();
    await userMutationQueue.discardFailed();
    expect(await get(parked.id)).toBeUndefined();
    expect(await get(pending.id)).toBeDefined();
  });
});

describe('through the trip queue', () => {
  it('FE-ATLAS2-DATA-070: the badge counts the account rows beside the trip rows', async () => {
    await row({ status: 'pending' });
    await row({ status: 'syncing' });
    await row({ status: 'failed' });
    expect(await mutationQueue.pendingCount()).toBe(2);
    expect(await mutationQueue.failedCount()).toBe(1);
  });

  it('FE-ATLAS2-DATA-071: flush replays the account queue too', async () => {
    serve(() => HttpResponse.json({ success: true }));
    const r = await row();
    await mutationQueue.flush();
    expect(await get(r.id)).toBeUndefined();
    expect(sent).toHaveLength(1);
  });

  it('FE-ATLAS2-DATA-072: retryFailed puts a parked account row back and sends it', async () => {
    serve(() => HttpResponse.json({ success: true }));
    const r = await row({ status: 'failed', attempts: 3 });
    await mutationQueue.retryFailed();
    expect(await get(r.id)).toBeUndefined();
    expect(sent).toHaveLength(1);
  });

  it('FE-ATLAS2-DATA-073: discardFailed drops a parked account row and lets the one behind it go out', async () => {
    serve(() => HttpResponse.json({ success: true }));
    const parked = await row({ status: 'failed', entity: 'atlasCountry:DE', createdAt: 1 });
    const behind = await row({ entity: 'atlasCountry:DE', createdAt: 2 });
    await mutationQueue.discardFailed();
    expect(await get(parked.id)).toBeUndefined();
    expect(await get(behind.id)).toBeUndefined();
    expect(sent).toHaveLength(1);
  });

  it('FE-ATLAS2-DATA-074: logged out, flush leaves the account queue alone', async () => {
    serve(() => HttpResponse.json({ success: true }));
    const r = await row();
    setAuthed(false);
    await mutationQueue.flush();
    expect((await get(r.id))?.status).toBe('pending');
    expect(sent).toHaveLength(0);
  });

  it('FE-ATLAS2-DATA-075: the trip queue reset also resets the account time counter', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(7);
    const input = { method: 'POST' as const, url: '/x', ids: {}, body: null, resource: 'atlasCountry', entity: 'e' };
    await userMutationQueue.enqueue({ ...input, id: 'p' });
    await userMutationQueue.enqueue({ ...input, id: 'q' });
    mutationQueue._resetFlushing();
    await userMutationQueue.enqueue({ ...input, id: 'r' });
    expect((await get('q'))?.createdAt).toBe(8);
    expect((await get('r'))?.createdAt).toBe(7);
  });
});
