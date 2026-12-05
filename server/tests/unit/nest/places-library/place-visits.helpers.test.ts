/**
 * The pure halves of the visits read from the trips (D7): one visit per place
 * and day however many stops name it, the earliest time of that day, newest
 * first, the visits of an entry of All places, the counts, and who a visit
 * counts for.
 */
import type { PlannedVisitRow } from '../../../../src/db/repositories/PlaceVisitContext.repository';
import {
  collapseVisits,
  participantsOf,
  summaryOf,
  uniqueIds,
  uniquePeople,
  visitsOfEntry,
  wireVisit,
} from '../../../../src/nest/places-library/place-visits.helpers';
import type { EntryRows } from '../../../../src/nest/places-library/places-library.helpers';

import { describe, expect, it } from 'vitest';

function row(assignmentId: number, fields: Partial<PlannedVisitRow> = {}): PlannedVisitRow {
  return {
    assignment_id: assignmentId,
    place_id: 3,
    name: 'Café',
    trip_id: 1,
    trip_title: 'Alps',
    day_id: 10,
    day_number: 1,
    date: '2026-07-01',
    order_index: assignmentId,
    assignment_time: null,
    place_time: null,
    ...fields,
  };
}

const byPlace = (r: PlannedVisitRow) => `p${r.place_id}`;

describe('collapseVisits', () => {
  it('PVH-001: several stops of a place on one trip day are one visit at the earliest time set', () => {
    const [visit, ...rest] = collapseVisits(
      [
        row(1, { assignment_time: '11:00' }),
        row(2, { place_time: '08:15' }),
        row(3, { assignment_time: '09:00', place_time: '07:00' }),
      ],
      byPlace,
    );
    expect(rest).toEqual([]);
    expect(visit).toMatchObject({ visited_on: '2026-07-01', visited_time: '08:15', assignment_ids: [1, 2, 3] });
  });

  it('PVH-002: the same day on two trips is one visit, read from the first trip; other days and places stay apart', () => {
    const visits = collapseVisits(
      [
        row(5, { trip_id: 2, day_id: 20, trip_title: 'Copy' }),
        row(1),
        row(2, { date: '2026-06-30', day_id: 9 }),
        row(3, { place_id: 4, assignment_time: '10:00' }),
      ],
      byPlace,
    );
    expect(visits.map((v) => [v.visited_on, v.place_id, v.trip_id, v.assignment_ids])).toEqual([
      ['2026-07-01', 4, 1, [3]],
      ['2026-07-01', 3, 1, [1]],
      ['2026-06-30', 3, 1, [2]],
    ]);
  });

  it('PVH-003: newest first: by day, then a timed visit before one without, then the later time first', () => {
    const visits = collapseVisits(
      [
        row(1, { place_id: 1 }),
        row(2, { place_id: 2, assignment_time: '09:00' }),
        row(3, { place_id: 3, assignment_time: '18:00' }),
        row(4, { place_id: 4, date: '2026-07-02' }),
      ],
      byPlace,
    );
    expect(visits.map((v) => v.place_id)).toEqual([4, 3, 2, 1]);
    expect(collapseVisits([], byPlace)).toEqual([]);
  });
});

describe('visitsOfEntry and summaryOf', () => {
  const entry = {
    anchor: 1,
    identity: null,
    trips: [{ id: 3 }, { id: 5 }],
    saved: [],
    linked: new Set(),
  } as unknown as EntryRows;

  it('PVH-010: an entry holds the visits at its trip places, one per day across them', () => {
    const visits = visitsOfEntry(entry, [
      row(1),
      row(2, { place_id: 5, trip_id: 2, day_id: 20 }),
      row(3, { place_id: 7 }),
    ]);
    expect(visits).toHaveLength(1);
    expect(summaryOf(visits)).toEqual({ visit_count: 1, last_visit: '2026-07-01' });
    expect(summaryOf([])).toEqual({ visit_count: 0, last_visit: null });
    const two = visitsOfEntry(entry, [row(1), row(2, { place_id: 5, date: '2026-07-03', day_id: 11 })]);
    expect(summaryOf(two)).toEqual({ visit_count: 2, last_visit: '2026-07-03' });
  });
});

describe('participantsOf and wireVisit', () => {
  const ana = { id: 1, username: 'ana', avatar: null };
  const ben = { id: 2, username: 'ben', avatar: 'ben.png' };
  const cleo = { id: 3, username: 'cleo', avatar: 'https://example.test/c.png' };

  it('PVH-020: the people the stops name, or everyone on the trip for a stop naming no one, each once', () => {
    const [visit] = collapseVisits([row(1), row(2)], byPlace);
    if (!visit) throw new Error('one visit');
    const named = new Map([[1, [ben]]]);
    const roster = new Map([[1, [ana, ben, cleo]]]);
    expect(participantsOf(visit, named, roster).map((p) => p.id)).toEqual([2, 1, 3]);
    expect(
      participantsOf(
        visit,
        new Map([
          [1, [ben]],
          [2, [cleo]],
        ]),
        roster,
      ),
    ).toEqual([
      { id: 2, username: 'ben', avatar_url: '/uploads/avatars/ben.png' },
      { id: 3, username: 'cleo', avatar_url: 'https://example.test/c.png' },
    ]);
    expect(participantsOf(visit, new Map(), new Map())).toEqual([]);
    expect(wireVisit(visit, [])).toEqual({
      visited_on: '2026-07-01',
      visited_time: null,
      trip: { id: 1, title: 'Alps' },
      place_id: 3,
      day_id: 10,
      day_number: 1,
      name: 'Café',
      participants: [],
    });
  });

  it('PVH-021: ids and people once each, in first order', () => {
    expect(uniqueIds([3, 1, 3, 2, 1])).toEqual([3, 1, 2]);
    expect(uniquePeople([ana, ben, ana]).map((p) => p.id)).toEqual([1, 2]);
  });
});
