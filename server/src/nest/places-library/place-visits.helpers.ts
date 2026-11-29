import type { PlannedVisitRow, VisitPersonRow } from '../../db/repositories/PlaceVisitContext.repository';
import { avatarUrl } from '../common/avatarUrl';
import type { EntryRows } from './places-library.helpers';
import type { PlaceVisit, PlaceVisitPerson } from '@trek/shared';

/** The visit count and latest day of some visits, as "All places" shows them. */
export interface VisitSummary {
  visit_count: number;
  last_visit: string | null;
}

/**
 * One visit, derived from the plan: a place on one calendar day, read from
 * the first trip day that has it, with every assignment of the place on that
 * trip day behind it (their participants are the visit's).
 */
export interface DerivedVisit {
  visited_on: string;
  visited_time: string | null;
  trip_id: number;
  trip_title: string;
  place_id: number;
  day_id: number;
  day_number: number;
  name: string;
  assignment_ids: number[];
}

/** The order the plan reads in: day first, then the trip, the day number and the stop order. */
function planOrder(a: PlannedVisitRow, b: PlannedVisitRow): number {
  return (
    (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) ||
    a.trip_id - b.trip_id ||
    a.day_number - b.day_number ||
    (a.order_index ?? 0) - (b.order_index ?? 0) ||
    a.assignment_id - b.assignment_id
  );
}

/** The earlier of two clock times, a known one before none. */
function earlier(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return a <= b ? a : b;
}

/** Newest day first, the later time first, a visit without a time after the timed ones of its day. */
function newestFirst(a: DerivedVisit, b: DerivedVisit): number {
  if (a.visited_on !== b.visited_on) return a.visited_on < b.visited_on ? 1 : -1;
  if (a.visited_time !== b.visited_time) {
    if (a.visited_time === null) return 1;
    if (b.visited_time === null) return -1;
    return a.visited_time < b.visited_time ? 1 : -1;
  }
  return a.trip_id - b.trip_id || a.day_id - b.day_id || a.place_id - b.place_id;
}

/**
 * The visits of planned rows: one per group (what counts as one place) and
 * calendar day, however many assignments, trip places or trips name it that
 * day. The first trip day in plan order stands for the visit; the time is the
 * earliest set on that day (the stop's own time, else the place's).
 */
export function collapseVisits(
  rows: readonly PlannedVisitRow[],
  groupOf: (row: PlannedVisitRow) => string,
): DerivedVisit[] {
  const visits = new Map<string, DerivedVisit>();
  for (const row of [...rows].sort(planOrder)) {
    const key = `${groupOf(row)}|${row.date}`;
    const time = row.assignment_time ?? row.place_time;
    const visit = visits.get(key);
    if (!visit) {
      visits.set(key, {
        visited_on: row.date,
        visited_time: time,
        trip_id: row.trip_id,
        trip_title: row.trip_title,
        place_id: row.place_id,
        day_id: row.day_id,
        day_number: row.day_number,
        name: row.name,
        assignment_ids: [row.assignment_id],
      });
    } else if (visit.day_id === row.day_id) {
      visit.visited_time = earlier(visit.visited_time, time);
      if (!visit.assignment_ids.includes(row.assignment_id)) visit.assignment_ids.push(row.assignment_id);
    }
  }
  return [...visits.values()].sort(newestFirst);
}

/**
 * The visits that belong to one entry of "All places": those at one of its
 * trip places, which are only the trip places of trips the user reaches.
 * A saved place or an own place adds no visit of its own; an own place
 * gathers the trip places it groups, and those count once per day.
 */
export function visitsOfEntry(rows: EntryRows, planned: readonly PlannedVisitRow[]): DerivedVisit[] {
  const places = new Set(rows.trips.map((row) => row.id));
  return collapseVisits(
    planned.filter((row) => places.has(row.place_id)),
    () => 'entry',
  );
}

/** How many visits there are and the latest day among them. */
export function summaryOf(visits: readonly DerivedVisit[]): VisitSummary {
  const last = visits.reduce<string | null>(
    (latest, visit) => (latest === null || visit.visited_on > latest ? visit.visited_on : latest),
    null,
  );
  return { visit_count: visits.length, last_visit: last };
}

/** People once each, in the order first given. */
export function uniquePeople<T extends { id: number }>(people: readonly T[]): T[] {
  const seen = new Set<number>();
  return people.filter((person) => {
    if (seen.has(person.id)) return false;
    seen.add(person.id);
    return true;
  });
}

/**
 * Who a visit counts for: the people its assignments name, or, for an
 * assignment naming no one, everyone with an account on the trip.
 */
export function participantsOf(
  visit: DerivedVisit,
  byAssignment: ReadonlyMap<number, readonly VisitPersonRow[]>,
  byTrip: ReadonlyMap<number, readonly VisitPersonRow[]>,
): PlaceVisitPerson[] {
  const people = visit.assignment_ids.flatMap((id) => {
    const named = byAssignment.get(id) ?? [];
    return named.length > 0 ? named : (byTrip.get(visit.trip_id) ?? []);
  });
  return uniquePeople(people).map((person) => ({
    id: person.id,
    username: person.username,
    avatar_url: avatarUrl(person),
  }));
}

/** A derived visit as the contract sends it. */
export function wireVisit(visit: DerivedVisit, participants: PlaceVisitPerson[]): PlaceVisit {
  return {
    visited_on: visit.visited_on,
    visited_time: visit.visited_time,
    trip: { id: visit.trip_id, title: visit.trip_title },
    place_id: visit.place_id,
    day_id: visit.day_id,
    day_number: visit.day_number,
    name: visit.name,
    participants,
  };
}

/** The ids once each, in the order first given. */
export function uniqueIds(ids: readonly number[]): number[] {
  return [...new Set(ids)];
}
