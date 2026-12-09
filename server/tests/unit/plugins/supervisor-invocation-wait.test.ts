/**
 * How PluginSupervisor.invoke waits at the invocation gate with a stand-in child:
 * an invocation for another identity is not sent until the process is free, its
 * timeout still runs while it waits, a send that throws frees its slot, a child that
 * exits fails whatever is still waiting, and two plugins calling each other's exports
 * for different users fail at once instead of after both timeouts. A call the host
 * starts while serving a ctx call of the plugin joins the invocation that made it,
 * and an event waits within a budget of its own before its run timeout starts.
 */
import type { PluginRpcHost } from '../../../src/nest/plugins/host/rpc-host';
import { InvocationGate, serveCall } from '../../../src/nest/plugins/supervisor/invocation-gate';
import { PluginSupervisor } from '../../../src/nest/plugins/supervisor/plugin-supervisor';
import { createTestOrm, type TestOrm } from '../../helpers/test-orm';

import Database from 'better-sqlite3';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

interface Frame {
  k: string;
  id: string;
  ok?: boolean;
  result?: unknown;
  params: { _inv: string };
}

interface Internals {
  running: Map<string, unknown>;
  onMessage(sup: unknown, msg: unknown): Promise<void>;
  onExit(sup: unknown, code: number | null, signal: string | null): void;
}

type Dispatch = (req: { id: string }) => Promise<unknown>;

// The one case that dispatches a ctx call through onMessage needs an ORM to open its
// request context, although nothing it runs reaches a repository.
const ormDb = new Database(':memory:');
let ormHandle: TestOrm;
beforeAll(async () => {
  ormHandle = await createTestOrm(ormDb);
});
afterAll(async () => {
  await ormHandle.close();
  ormDb.close();
});

function standUp(send: (msg: Frame) => void, dispatch?: Dispatch) {
  const logs: string[] = [];
  const s = new PluginSupervisor(
    () => ({ dispose: vi.fn() }) as unknown as PluginRpcHost,
    { onLog: (_id, _level, msg) => logs.push(msg) },
    {},
    () => ormHandle.orm,
  );
  const internals = s as unknown as Internals;
  const sup = {
    id: 'p',
    status: 'active',
    child: { send },
    crashes: [],
    jobTasks: undefined,
    pending: new Map(),
    invocations: new Map(),
    gate: new InvocationGate(),
    rpcHost: { dispose: vi.fn(), dispatch },
    rpcLimiter: { tryAcquire: () => true, release: () => {} },
  };
  internals.running.set('p', sup);
  const answer = (id: string) => internals.onMessage(sup, { k: 'res', id, ok: true, result: id });
  return { s, sup, internals, answer, logs };
}

describe('PluginSupervisor.invoke at the invocation gate', () => {
  it('sends an invocation for another identity only once the one in flight has answered', async () => {
    const sent: string[] = [];
    const { s, answer } = standUp((msg) => sent.push(msg.id));
    const first = s.invoke('p', 'invoke.route', {}, { actingUserId: 7 });
    const second = s.invoke('p', 'invoke.route', {}, { actingUserId: undefined });
    expect(sent).toHaveLength(1);

    await answer(sent[0]);
    await expect(first).resolves.toBe(sent[0]);
    expect(sent).toHaveLength(2);
    await answer(sent[1]);
    await expect(second).resolves.toBe(sent[1]);
  });

  it('times a waiting invocation out without ever sending it', async () => {
    const sent: string[] = [];
    const { s, answer } = standUp((msg) => sent.push(msg.id));
    void s.invoke('p', 'invoke.route', {}, { actingUserId: 7 });
    await expect(s.invoke('p', 'invoke.job', {}, { timeoutMs: 10 })).rejects.toThrow('plugin invoke timed out');
    await answer(sent[0]);
    expect(sent).toHaveLength(1);

    void s.invoke('p', 'invoke.job', {}, {});
    expect(sent).toHaveLength(2); // the process is free again, so a job starts at once
  });

  it('frees the slot of an invocation that timed out while running', async () => {
    const sent: string[] = [];
    const { s } = standUp((msg) => sent.push(msg.id));
    await expect(s.invoke('p', 'invoke.route', {}, { actingUserId: 7, timeoutMs: 10 })).rejects.toThrow(
      'plugin invoke timed out',
    );
    void s.invoke('p', 'invoke.route', {}, { actingUserId: 8 });
    expect(sent).toHaveLength(2);
  });

  it('fails an invocation whose send throws and lets the next one start', async () => {
    const sent: string[] = [];
    let broken = true;
    const { s } = standUp((msg) => {
      if (broken) throw new Error('channel closed');
      sent.push(msg.id);
    });
    await expect(s.invoke('p', 'invoke.route', {}, { actingUserId: 7 })).rejects.toThrow('channel closed');
    broken = false;
    void s.invoke('p', 'invoke.route', {}, { actingUserId: 8 });
    expect(sent).toHaveLength(1);
  });

  it('lets an export join the running user past a waiter, since its caller waits on it', () => {
    const sent: string[] = [];
    const { s } = standUp((msg) => sent.push(msg.id));
    void s.invoke('p', 'invoke.route', {}, { actingUserId: 7 });
    void s.invoke('p', 'invoke.route', {}, { actingUserId: 8 }).catch(() => {});
    void s.invoke('p', 'invoke.export', {}, { actingUserId: 7 });
    expect(sent).toHaveLength(2);
  });

  it('fails the waiting invocations when the child exits', async () => {
    const sent: string[] = [];
    const { s, sup, internals } = standUp((msg) => sent.push(msg.id));
    const running = s.invoke('p', 'invoke.route', {}, { actingUserId: 7 });
    const waiting = s.invoke('p', 'invoke.route', {}, { actingUserId: 8 });
    sup.status = 'stopped';
    internals.onExit(sup, 0, null);
    await expect(running).rejects.toThrow('plugin exited');
    await expect(waiting).rejects.toThrow('plugin exited');
  });

  it('runs every invocation of a plugin that cannot act as a user side by side', () => {
    const sent: string[] = [];
    const { s, sup } = standUp((msg) => sent.push(msg.id));
    sup.gate = new InvocationGate(false);
    void s.invoke('p', 'invoke.route', {}, { actingUserId: 7 });
    void s.invoke('p', 'invoke.route', {}, { actingUserId: undefined });
    void s.invoke('p', 'invoke.route', {}, { actingUserId: 8 });
    expect(sent).toHaveLength(3);
  });

  it('fails at once an export that would wait on a plugin already waiting on its caller', async () => {
    const sentA: string[] = [];
    const sentB: string[] = [];
    const { s, internals } = standUp((msg) => sentA.push(msg.id));
    internals.running.set('b', {
      id: 'b',
      status: 'active',
      child: { send: (msg: { id: string }) => sentB.push(msg.id) },
      pending: new Map(),
      invocations: new Map(),
      gate: new InvocationGate(),
    });
    void s.invoke('p', 'invoke.route', {}, { actingUserId: 7 }).catch(() => {});
    void s.invoke('b', 'invoke.route', {}, { actingUserId: 8 }).catch(() => {});
    // b, serving user 8, calls p's export for user 8 and waits behind p's user 7.
    const intoP = s.invoke('p', 'invoke.export', {}, { actingUserId: 8, callerId: 'b', timeoutMs: 50 });
    // p, serving user 7, now calls b's export for user 7: that waits on b, which waits on p.
    await expect(s.invoke('b', 'invoke.export', {}, { actingUserId: 7, callerId: 'p' })).rejects.toThrow(
      'plugin b is waiting on plugin p',
    );
    expect(sentB).toHaveLength(1);
    await expect(intoP).rejects.toThrow('plugin invoke timed out');
    // Once b's export stopped waiting, p may call b again (it waits, it is not refused).
    const again = s.invoke('b', 'invoke.export', {}, { actingUserId: 7, callerId: 'p', timeoutMs: 20 });
    await expect(again).rejects.toThrow('plugin invoke timed out');
  });
  it('lets a call the host starts while serving a ctx call join the invocation that made it', async () => {
    const sent: string[] = [];
    const { s, answer } = standUp((msg) => sent.push(msg.id));
    void s.invoke('p', 'invoke.route', {}, { actingUserId: 7 });
    void s.invoke('p', 'invoke.route', {}, { actingUserId: 8 }).catch(() => {});
    // ctx.notify.send of user 7's route, delivered to the plugin's own channel (no user).
    const channel = serveCall('p', sent[0], () => s.invoke('p', 'invoke.hook', {}, { timeoutMs: 8000 }));
    expect(sent).toHaveLength(2);
    await answer(sent[1]);
    await expect(channel).resolves.toBe(sent[1]);
  });

  it('keeps waiting a call started for another plugin, for another user or after the invocation answered', () => {
    const sent: string[] = [];
    const { s } = standUp((msg) => sent.push(msg.id));
    void s.invoke('p', 'invoke.route', {}, { actingUserId: 7 });
    const later = (pluginId: string, inv: string, actingUserId?: number) =>
      serveCall(pluginId, inv, () => s.invoke('p', 'invoke.hook', {}, { actingUserId, timeoutMs: 20 })).catch(() => {});
    void later('q', sent[0]);
    void later('p', sent[0], 8);
    void later('p', 'answered');
    expect(sent).toHaveLength(1);
  });

  it('delivers to the plugin its own notification while a ctx call of a signed-in route awaits it', async () => {
    const frames: Frame[] = [];
    const running: { s?: PluginSupervisor } = {};
    // notify.send: the host hands the message to the plugin's own channel and waits for it.
    const dispatch: Dispatch = async (req) => ({
      k: 'res',
      id: req.id,
      ok: true,
      result: await running.s?.invoke('p', 'invoke.hook', {}, { timeoutMs: 8000 }),
    });
    const stood = standUp((msg) => frames.push(msg), dispatch);
    running.s = stood.s;
    void stood.s.invoke('p', 'invoke.route', {}, { actingUserId: 7 });
    void stood.s.invoke('p', 'invoke.route', {}, { actingUserId: 8 }).catch(() => {});
    const call = stood.internals.onMessage(stood.sup, {
      k: 'req',
      id: 'notify-1',
      method: 'notify.send',
      params: { _inv: frames[0].id },
    });
    await vi.waitFor(() => expect(frames).toHaveLength(2));
    await stood.answer(frames[1].id);
    await call;
    expect(frames[2]).toMatchObject({ k: 'res', id: 'notify-1', ok: true, result: frames[1].id });
  });

  it('lets an event wait past its run budget and gives it the whole budget once it runs', async () => {
    vi.useFakeTimers();
    try {
      const sent: string[] = [];
      const { s, answer, logs } = standUp((msg) => sent.push(msg.id));
      void s.invoke('p', 'invoke.route', {}, { actingUserId: 7, timeoutMs: 120_000 });
      const event = s.invoke('p', 'invoke.event', {}, { timeoutMs: 5000 });
      vi.advanceTimersByTime(10_000);
      expect(sent).toHaveLength(1); // still waiting, not dropped after 5 s
      await answer(sent[0]);
      expect(sent).toHaveLength(2);
      vi.advanceTimersByTime(4000); // its 5 s count from the moment it started
      await answer(sent[1]);
      await expect(event).resolves.toBe(sent[1]);
      expect(logs).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('drops an event that waited out its budget and logs the drop', async () => {
    vi.useFakeTimers();
    try {
      const sent: string[] = [];
      const { s, logs } = standUp((msg) => sent.push(msg.id));
      void s.invoke('p', 'invoke.route', {}, { actingUserId: 7, timeoutMs: 120_000 });
      const event = s.invoke('p', 'invoke.pluginEvent', {}, { timeoutMs: 5000 });
      vi.advanceTimersByTime(60_000);
      await expect(event).rejects.toThrow('plugin invoke timed out');
      expect(sent).toHaveLength(1);
      expect(logs).toEqual(['invoke.pluginEvent dropped after waiting 60000 ms']);
    } finally {
      vi.useRealTimers();
    }
  });
});
