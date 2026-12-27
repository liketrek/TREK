import type { Trip } from '../types';
import type { QueuedMutation } from './offlineDb';

/**
 * The format of a queued write as this build writes and replays it. A queued
 * row outlives the bundle that wrote it: it can be replayed by the next build
 * after a deploy, or by an older one when a tab still runs the previous bundle
 * or the install is rolled back. Bump this when a row's fields or the way the
 * replay reads them change so that an older build would send it wrongly. A
 * build replays rows stamped with its own format or an older one, and leaves a
 * row stamped with a newer one in the queue untouched for a build that knows
 * it (see mutationQueue's flush). Rows queued before the stamp existed carry
 * none and read as format 1.
 */
export const MUTATION_SCHEMA_VERSION = 1;

/**
 * The entity a queued write targets, as `resource:id`. A create is keyed by its
 * temporary id, which is also what the writes queued against it carry until it
 * syncs. Undefined when the row names no entity (it is then never held back).
 */
export function entityKey(m: QueuedMutation): string | undefined {
  if (!m.resource) return undefined;
  const id = m.entityId ?? m.tempEntityId ?? (m.method === 'POST' ? m.tempId : undefined);
  return id === undefined ? undefined : `${m.resource}:${id}`;
}

export function holdEntity(held: Map<string, number>, m: QueuedMutation): void {
  const key = entityKey(m);
  if (key === undefined) return;
  const since = held.get(key);
  if (since === undefined || m.createdAt < since) held.set(key, m.createdAt);
}

/**
 * Was this write queued by a build whose row format this one does not know? A
 * tab still on the previous bundle, or an install rolled back, would otherwise
 * replay a shape it cannot read. Such a row stays in the queue as it is, for
 * the build that wrote it; a row without a stamp predates it and is format 1.
 */
export function isFromNewerFormat(m: QueuedMutation): boolean {
  return (m.schemaVersion ?? 1) > MUTATION_SCHEMA_VERSION;
}

/** Does this write wait behind an earlier parked one to the same entity? */
export function waitsBehind(held: Map<string, number>, m: QueuedMutation): boolean {
  const key = entityKey(m);
  const since = key === undefined ? undefined : held.get(key);
  return since !== undefined && since < m.createdAt;
}

/**
 * The writes of a trip that a coming flush will send, from its queued rows in
 * the order they were made. A parked write (failed or a conflict) is not among
 * them, nor is one held back behind it or queued by a newer build: those can
 * stay for good.
 */
export function waitingOf(rows: QueuedMutation[]): QueuedMutation[] {
  const held = new Map<string, number>();
  return rows.filter((m) => {
    if (waitsBehind(held, m)) return false;
    const parked = m.status === 'failed' || m.status === 'conflict';
    if (!parked && !isFromNewerFormat(m)) return true;
    holdEntity(held, m);
    return false;
  });
}

/** The queue's resources that change rows of a table, where they are not just its own name. */
const WRITTEN_BY: Record<string, string[]> = {
  days: ['days', 'assignments', 'dayAssignments', 'dayNotes'],
  places: ['places', 'tours'],
};

/** The tables of the writes that name no resource, a new order of a list, by the part of the trip they are sent to. */
const SENT_TO: Record<string, string> = {
  days: 'days',
  todo: 'todoItems',
  budget: 'budgetItems',
  reservations: 'reservations',
};

function writes(m: QueuedMutation, table: string): boolean {
  const resource = m.resource ?? SENT_TO[m.url.split('/')[3]];
  return resource !== undefined && (WRITTEN_BY[table] ?? [table]).includes(resource);
}

type DayParts = { id: number; assignments?: unknown; notes_items?: unknown };

/**
 * The server's list of a table with this device's waiting changes put back on
 * it: a row with a waiting write reads as stored here, a deleted one stays away
 * and one created offline is added. Every other row is the server's.
 */
export function layWaitingWrites<T extends { id: number }>(
  table: string,
  rows: T[],
  local: T[],
  waiting: QueuedMutation[]
): T[] {
  const own = waiting.filter((m) => writes(m, table));
  if (own.length === 0) return rows;
  const stored = new Map(local.map((row) => [row.id, row]));

  if (table === 'days') {
    const edited = new Set(own.filter((m) => m.resource === 'days').map((m) => m.entityId));
    return rows.map((row) => {
      const mine = stored.get(row.id);
      if (!mine || edited.has(row.id)) return mine ?? row;
      // The visits and notes of a day are stored in it, and a move touches two days.
      const { assignments, notes_items } = mine as DayParts;
      return { ...row, assignments, notes_items };
    });
  }

  const written = new Set(own.map((m) => m.entityId ?? m.tempId));
  // Letting go of a tour's packing list is a DELETE too, but not one of its place.
  const deleted = new Set(
    own.filter((m) => m.method === 'DELETE' && (m.resource ?? table) === table).map((m) => m.entityId)
  );
  // A new order is one write for many rows and names none of them.
  const all = written.has(undefined);
  const listed = new Set(rows.map((row) => row.id));
  return [
    ...local.filter((row) => written.has(row.id) && !listed.has(row.id)),
    ...rows
      .filter((row) => !deleted.has(row.id))
      .map((row) => (all || written.has(row.id) ? (stored.get(row.id) ?? row) : row)),
  ];
}

/** The server's trip with the fields of this device's waiting edits laid over it. */
export function layWaitingTripEdits(trip: Trip, waiting: QueuedMutation[]): Trip {
  return waiting
    .filter((m) => m.resource === 'trips' && m.entityId === trip.id)
    .reduce((row, m) => {
      const { date_shift_mode: _mode, ...fields } = m.body as Partial<Trip> & { date_shift_mode?: string };
      return { ...row, ...fields };
    }, trip);
}
