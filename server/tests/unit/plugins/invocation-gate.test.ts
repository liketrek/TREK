import { ExportWaits, grantsActAsUser, InvocationGate } from '../../../src/nest/plugins/supervisor/invocation-gate';

import { describe, expect, it, vi } from 'vitest';

function track(gate: InvocationGate) {
  const started: string[] = [];
  const dropped: string[] = [];
  const enter = (name: string, identity: number | null, nested = false, inside = false) =>
    gate.enter(
      identity,
      () => started.push(name),
      (reason) => dropped.push(`${name}: ${reason}`),
      nested,
      inside,
    );
  return { started, dropped, enter };
}

describe('InvocationGate', () => {
  it('runs invocations of one identity side by side', () => {
    const gate = new InvocationGate();
    const { started, enter } = track(gate);
    enter('a1', 7);
    enter('a2', 7);
    expect(started).toEqual(['a1', 'a2']);
  });

  it('holds an invocation of another identity until every one in flight has ended', () => {
    const gate = new InvocationGate();
    const { started, enter } = track(gate);
    enter('user', 7);
    enter('public', null);
    enter('other', 8);
    expect(started).toEqual(['user']);
    gate.leave();
    expect(started).toEqual(['user', 'public']);
    gate.leave();
    expect(started).toEqual(['user', 'public', 'other']);
  });

  it('queues a same-identity arrival behind a waiter, so a busy user cannot starve another', () => {
    const gate = new InvocationGate();
    const { started, enter } = track(gate);
    enter('a1', 7);
    enter('b', 8);
    enter('a2', 7);
    expect(started).toEqual(['a1']);
    gate.leave();
    expect(started).toEqual(['a1', 'b']);
    gate.leave();
    expect(started).toEqual(['a1', 'b', 'a2']);
  });

  it('starts every waiter of the head identity together once the process is free', () => {
    const gate = new InvocationGate();
    const { started, enter } = track(gate);
    enter('a', 7);
    enter('b1', 8);
    enter('job', null);
    enter('b2', 8);
    gate.leave();
    expect(started).toEqual(['a', 'b1', 'b2']);
    gate.leave();
    expect(started).toEqual(['a', 'b1', 'b2']); // b2 is still in flight
    gate.leave();
    expect(started).toEqual(['a', 'b1', 'b2', 'job']);
  });

  it('lets a nested call join the running identity past the waiters, and only that identity', () => {
    const gate = new InvocationGate();
    const { started, enter } = track(gate);
    enter('a', 7);
    enter('b', 8);
    enter('export', 7, true);
    enter('foreign', 8, true);
    expect(started).toEqual(['a', 'export']);
  });

  it('lets a call started inside a running invocation join it with no user or the same user only', () => {
    const gate = new InvocationGate();
    const { started, enter } = track(gate);
    enter('route', 7);
    enter('other', 8);
    enter('channel', null, false, true);
    enter('same', 7, false, true);
    enter('foreign', 8, false, true);
    expect(started).toEqual(['route', 'channel', 'same']);
    gate.leave();
    gate.leave();
    expect(started).toEqual(['route', 'channel', 'same']); // 'same' is still in flight
    gate.leave();
    expect(started).toEqual(['route', 'channel', 'same', 'other', 'foreign']);
  });

  it('keeps the running identity when a call with no user joins it', () => {
    const gate = new InvocationGate();
    const { enter } = track(gate);
    enter('route', 7);
    enter('channel', null, false, true);
    gate.leave(); // the route answered, the channel still runs
    expect(gate.wouldWait(7)).toBe(false);
    expect(gate.wouldWait(8)).toBe(true);
    expect(gate.wouldWait(null)).toBe(true);
  });

  it('takes a waiter out of the queue when its timeout cancels it', () => {
    const gate = new InvocationGate();
    const { started, enter } = track(gate);
    enter('a', 7);
    const cancel = enter('b', 8);
    enter('c', null);
    cancel();
    gate.leave();
    expect(started).toEqual(['a', 'c']);
  });

  it('drops every waiter when the process goes away and starts afresh', () => {
    const gate = new InvocationGate();
    const { started, dropped, enter } = track(gate);
    enter('a', 7);
    enter('b', 8);
    gate.reset('plugin exited');
    expect(dropped).toEqual(['b: plugin exited']);
    enter('c', 9);
    expect(started).toEqual(['a', 'c']);
  });

  it('returns a no-op cancel for an invocation that started at once', () => {
    const gate = new InvocationGate();
    const admit = vi.fn();
    gate.enter(7, admit, vi.fn())();
    expect(admit).toHaveBeenCalledTimes(1);
  });

  it('says whether an invocation would wait, without queueing it', () => {
    const gate = new InvocationGate();
    expect(gate.wouldWait(7)).toBe(false);
    gate.enter(7, vi.fn(), vi.fn());
    expect(gate.wouldWait(7)).toBe(false);
    expect(gate.wouldWait(null)).toBe(true);
    gate.enter(8, vi.fn(), vi.fn());
    expect(gate.wouldWait(7)).toBe(true);
    expect(gate.wouldWait(7, true)).toBe(false);
  });

  it('runs everything at once when the plugin cannot act as a user', () => {
    const gate = new InvocationGate(false);
    const { started, enter } = track(gate);
    enter('a', 7);
    enter('public', null);
    enter('b', 8);
    gate.leave();
    expect(started).toEqual(['a', 'public', 'b']);
    expect(gate.wouldWait(9)).toBe(false);
  });
});

describe('grantsActAsUser', () => {
  it('is false for grants whose ctx methods never read the acting user', () => {
    const grants = [
      'db:own',
      'weather:read',
      'rates:read',
      'db:read:categories',
      'jobs:run',
      'http:outbound:a.example',
    ];
    expect(grantsActAsUser(new Set([...grants, 'hook:search-provider', 'hook:calendar-source']))).toBe(false);
  });

  it('is true for a grant that unlocks a user-scoped method', () => {
    for (const grant of [
      'db:read:trips',
      'oauth:client',
      'notify:send',
      'ai:invoke',
      'db:read:tags',
      'ws:broadcast:user',
    ]) {
      expect(grantsActAsUser(new Set(['db:own', grant]))).toBe(true);
    }
  });
});

describe('ExportWaits', () => {
  it('finds a plugin that waits on the caller, directly or through others', () => {
    const waits = new ExportWaits();
    const ab = waits.add('a', 'b');
    waits.add('b', 'c');
    expect(waits.reaches('c', 'a')).toBe(false);
    expect(waits.reaches('a', 'c')).toBe(true);
    expect(waits.reaches('x', 'x')).toBe(true);
    ab();
    ab();
    expect(waits.reaches('a', 'c')).toBe(false);
  });

  it('keeps an edge until every export waiting along it is gone', () => {
    const waits = new ExportWaits();
    const first = waits.add('a', 'b');
    const second = waits.add('a', 'b');
    first();
    expect(waits.reaches('a', 'b')).toBe(true);
    second();
    expect(waits.reaches('a', 'b')).toBe(false);
  });
});
