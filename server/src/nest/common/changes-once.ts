import { SetMetadata } from '@nestjs/common';

import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

const CHANGES_ONCE_KEY = 'trekChangesOnce';

/** This boot of the server. A note names the one it was written in, so a retry can tell that the server went down since. */
export const BOOT = randomUUID();

/**
 * Marks a write the app sends again by itself (its offline queue) and that a
 * second run would spoil: a create adds the thing again, a flip flips it back,
 * an edit that names the version it was based on is refused over its own first
 * run.
 *
 * The answer stored under the X-Idempotency-Key covers every retry but one. It
 * is stored once it is known, after the change committed, so a server that goes
 * down in between has the change and no trace of the request. The transaction
 * of a marked write therefore also notes what it returns: both are saved, or
 * neither. A retry that finds the note and no answer runs the handler again,
 * its checks and its reads, but not the change. The transaction hands back what
 * was noted, and the handler answers from there. The other members are not sent
 * that, which may be out of date by now (`answersFromNote`), so a write after the
 * change whose event goes to the trip runs through `afterChange`.
 *
 * It fits a handler that makes its one change in the first transaction it opens
 * (`UnitOfWork.transactional`) and gets plain data back from it: best the row it
 * answers with, which a retry can still answer with once somebody deleted it.
 * One that makes several changes, a bulk import or the assistant's tool calls,
 * would take the note of one for another.
 *
 * A change refuses by throwing, which rolls its note back with it. For one that
 * returns its refusal, as an edit does with a version conflict, `refused` tells
 * it from a result: nothing was changed, so nothing is noted, and the app may
 * send the same key again with something else in it ("keep mine").
 */
export const ChangesOnce = <T = unknown>(refused: (result: T) => boolean = () => false): MethodDecorator =>
  SetMetadata(CHANGES_ONCE_KEY, refused);

/** How the change of a route handler shows that it refused; undefined without `@ChangesOnce()`. */
export function changesOnce(handler: object): ((result: unknown) => boolean) | undefined {
  return Reflect.getMetadata(CHANGES_ONCE_KEY, handler) as ((result: unknown) => boolean) | undefined;
}

/** The one change of a marked request. */
export interface OneChange {
  /** The note of an earlier request that saved it and never got to its answer: what it returned, and in which boot. */
  readonly earlier?: { result?: unknown; boot?: string };
  /** Saves what it returned, inside its transaction. */
  note(result: unknown): Promise<void>;
  /** Set by the first transaction of the request: those inside it and after it are not the change. */
  met?: boolean;
}

const storage = new AsyncLocalStorage<OneChange | undefined>();

/** Run a marked handler, and everything it awaits, with its change. */
export function runWithChange<T>(change: OneChange, handler: () => T): T {
  return storage.run(change, handler);
}

/**
 * Set for a retry whose change an earlier request saved. What it holds of the
 * change is as old as that: others may have edited or deleted it since.
 * `restarted` says that the server went down in between, and with it the socket
 * of every open app, each of which has reconnected and read its trip again.
 */
export function answersFromNote(): { restarted: boolean } | null {
  const earlier = storage.getStore()?.earlier;
  return earlier ? { restarted: earlier.boot !== BOOT } : null;
}

/**
 * Runs what a marked handler writes after its change, as any other request would.
 * The earlier request may not have got to this, so the retry does it for the
 * first time and the others have to hear of it.
 */
export function afterChange<T>(write: () => T): T {
  return storage.run(undefined, write);
}

/**
 * How `UnitOfWork.transactional` opens a transaction: `open(fn)`, unless it is
 * the change of a marked request. Then `fn` notes its result as its last
 * statement, and where an earlier run did that already nothing is opened.
 */
export function changeOnce<T>(open: (fn: () => Promise<T>) => Promise<T>, fn: () => Promise<T>): Promise<T> {
  const change = storage.getStore();
  if (!change || change.met) return open(fn);
  change.met = true;
  if (change.earlier) return Promise.resolve(change.earlier.result as T);
  return open(async () => {
    const result = await fn();
    await change.note(result);
    return result;
  });
}
