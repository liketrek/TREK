import { METHOD_PERMISSION } from '../protocol/envelope';

import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Who an invocation acts for: a TREK user id, or null for one with no user (a public
 * route, a job, a scheduled task, an event, an erasure or export request).
 */
type Identity = number | null;

interface Waiter {
  identity: Identity;
  admit: () => void;
  drop: (reason: string) => void;
}

/**
 * The ctx methods that never look at the acting user: the plugin's own database, the
 * shared reference data and its own scheduler. Every other method, and every method
 * added later, counts as one that can act as a user until it is listed here.
 */
const USER_FREE_METHODS: ReadonlySet<string> = new Set([
  'db.exec',
  'db.query',
  'db.migrate',
  'db.tx',
  'db.engine',
  'rates.get',
  'weather.get',
  'categories.list',
  'scheduler.set',
  'scheduler.cancel',
]);

/**
 * How long an event may wait at a busy gate before it is dropped. Nothing waits on an
 * event, so it may wait well past its run budget, which only starts once it is admitted.
 */
const EVENT_WAIT_MS = 60_000;

/** How long an invocation of `method` may wait at the gate, when that is not its timeout. */
export function waitBudget(method: string): number | undefined {
  return method === 'invoke.event' || method === 'invoke.pluginEvent' ? EVENT_WAIT_MS : undefined;
}

/** The plugin and invocation whose ctx call the host is handling in this async context. */
const serving = new AsyncLocalStorage<{ pluginId: string; invocation: string }>();

/** Run the host's handling of a ctx call that `pluginId`'s child made under `invocation`. */
export function serveCall<T>(pluginId: string, invocation: unknown, run: () => T): T {
  return typeof invocation === 'string' ? serving.run({ pluginId, invocation }, run) : run();
}

/** The invocation of `pluginId` whose ctx call the host is handling right now, if any. */
export function servedInvocation(pluginId: string): string | undefined {
  const call = serving.getStore();
  return call?.pluginId === pluginId ? call.invocation : undefined;
}

/** Whether a grant unlocks a ctx method that runs as the acting user of its call. */
export function grantsActAsUser(granted: ReadonlySet<string>): boolean {
  return Object.entries(METHOD_PERMISSION).some(
    ([method, perm]) => granted.has(perm) && !USER_FREE_METHODS.has(method),
  );
}

/**
 * Decides when a host to child invocation may start in a plugin's process.
 *
 * One child serves every invocation of its plugin, and plugin code can see each
 * invocation id it is handed (and every other one in the process, since the code
 * shares the process with the SDK). The host resolves the acting user of a ctx.*
 * call from that id, so two invocations for different users running at once would
 * let the code of one act as the other. The gate makes sure a call can only act as
 * the user of an invocation that is running: invocations for the same identity run
 * side by side, while one for another identity waits until the process has finished
 * every invocation in flight. It does not keep a plugin from reading the data of a
 * user during that user's own invocation and using it later; that plugin has to be
 * trusted with the data of everyone who uses it.
 *
 * A plugin whose ctx calls cannot act as anyone (no user-scoped grant, no per-user
 * settings, no plugin dependency) gets a gate that is open, so it keeps running
 * everything side by side.
 *
 * Waiting is first come, first served: once an invocation of another identity
 * waits, later arrivals wait behind it too, so a busy user cannot starve another
 * one. A nested call (a plugin export reached from a ctx.plugins.call made while
 * the caller is itself serving an invocation) joins the running identity even when
 * others wait, because its caller holds a slot until it answers and queueing it
 * behind a waiter would stall both until their timeouts.
 *
 * The same goes for an invocation the host starts while it serves a ctx call of one
 * in flight (`inside`): ctx.notify.send awaits the plugin's own notification channel,
 * and a ctx write fires the core events the plugin subscribes to. Such an invocation
 * joins when it acts for the running identity or for no user, since the caller holds
 * its slot until it is done, and an invocation with no user only runs beside the
 * invocations of the user who started it.
 */
export class InvocationGate {
  private identity: Identity = null;
  private inFlight = 0;
  private readonly queue: Waiter[] = [];

  constructor(private readonly enabled = true) {}

  /** True when an invocation for `identity` would have to wait if it entered now. */
  wouldWait(identity: Identity, nested = false, inside = false): boolean {
    if (!this.enabled || this.inFlight === 0) return false;
    if (inside && (identity === null || identity === this.identity)) return false;
    return this.identity !== identity || (!nested && this.queue.length > 0);
  }

  /**
   * Start an invocation for `identity` now, or queue it. `admit` runs once it may
   * start; `drop` runs instead when the process goes away while it waits. Returns
   * a function that takes a still waiting invocation out of the queue (its timeout).
   */
  enter(
    identity: Identity,
    admit: () => void,
    drop: (reason: string) => void,
    nested = false,
    inside = false,
  ): () => void {
    if (!this.wouldWait(identity, nested, inside)) {
      if (this.enabled) {
        // One that joins keeps the running identity, even when it has no user itself.
        if (this.inFlight === 0) this.identity = identity;
        this.inFlight += 1;
      }
      admit();
      return () => {};
    }
    const waiter: Waiter = { identity, admit, drop };
    this.queue.push(waiter);
    return () => {
      const at = this.queue.indexOf(waiter);
      if (at >= 0) this.queue.splice(at, 1);
    };
  }

  /**
   * One admitted invocation ended (answered, failed or timed out). Once none is left
   * in flight, the identity at the head of the queue starts, together with every
   * other invocation waiting for that same identity.
   */
  leave(): void {
    if (this.inFlight > 0) this.inFlight -= 1;
    if (this.inFlight > 0 || this.queue.length === 0) return;
    const next = this.queue[0].identity;
    const admitted: Waiter[] = [];
    const later: Waiter[] = [];
    for (const waiter of this.queue.splice(0)) (waiter.identity === next ? admitted : later).push(waiter);
    this.queue.push(...later);
    this.identity = next;
    this.inFlight = admitted.length;
    for (const waiter of admitted) waiter.admit();
  }

  /** The process is gone: every waiting invocation fails and nothing is in flight. */
  reset(reason: string): void {
    const waiting = this.queue.splice(0);
    this.inFlight = 0;
    this.identity = null;
    for (const waiter of waiting) waiter.drop(reason);
  }
}

/**
 * Which plugin's export call waits at which other plugin's gate. Plugin A serving
 * user 7 may call B while B serves user 8 and calls A: each export then waits behind
 * the invocation that waits on it. Before an export queues, the supervisor asks
 * whether its target already waits (directly or through other plugins) on the
 * caller, and fails it at once instead of after both timeouts.
 */
export class ExportWaits {
  private readonly edges = new Map<string, Map<string, number>>();

  /** Note that an export from `caller` waits at `target`; the result takes it back (once). */
  add(caller: string, target: string): () => void {
    const out = this.edges.get(caller) ?? new Map<string, number>();
    this.edges.set(caller, out);
    out.set(target, (out.get(target) ?? 0) + 1);
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const left = (out.get(target) ?? 1) - 1;
      if (left > 0) out.set(target, left);
      else out.delete(target);
      if (out.size === 0) this.edges.delete(caller);
    };
  }

  /** True when `from` is `to`, or waits on it through a chain of waiting exports. */
  reaches(from: string, to: string): boolean {
    const seen = new Set<string>();
    const stack = [from];
    for (let at = stack.pop(); at !== undefined; at = stack.pop()) {
      if (at === to) return true;
      if (seen.has(at)) continue;
      seen.add(at);
      stack.push(...(this.edges.get(at)?.keys() ?? []));
    }
    return false;
  }
}
