import { describe, expect, it, vi } from 'vitest';

import { render, within } from '../../../tests/helpers/render';
import { SharedPlanView } from './SharedPlanView';

// The map draws with Leaflet, which jsdom cannot host; the order under test is the list's.
vi.mock('./SharedMap', () => ({ SharedMap: () => null }));

type PlanData = Parameters<typeof SharedPlanView>[0]['data'];

const stop = (id: number, order_index: number, name: string, place_time: string | null) => ({
  id,
  order_index,
  accommodation_id: null,
  place: { id: id + 100, name, lat: 26.2 + id / 100, lng: 127.68, place_time, end_time: null },
});

// The day from #3441 as the share link sends it: the bookings carry their per-day
// positions but no assignment_id, so the activity booked for stop 4 is a row of its own.
/** A booking as the share payload sends it, with the fields the planner order reads. */
type ShareReservation = NonNullable<PlanData['reservations']>[number] & Record<string, unknown>;

const issueDay = (reservations: ShareReservation[]): PlanData => ({
  days: [
    { id: 1, day_number: 1, date: '2026-03-09' },
    { id: 2, day_number: 2, date: '2026-03-10' },
    { id: 3, day_number: 3, date: '2026-03-11' },
  ],
  assignments: {
    '2': [
      stop(11, 0, 'Naha Airport', '09:30'),
      stop(12, 1, 'Morning Bowls', null),
      stop(13, 2, 'Naminoue Shrine', null),
      stop(14, 3, 'Mie Port', '13:00'),
      stop(15, 4, 'Aeon Mall', null),
      stop(16, 5, 'Murasaki Mura', null),
    ],
  },
  reservations,
});

const rental = {
  id: 101,
  type: 'car',
  title: 'Rental car',
  day_id: 1,
  end_day_id: 3,
  reservation_time: '2026-03-09T10:00',
  reservation_end_time: '2026-03-11T18:00',
};
const activity = {
  id: 103,
  type: 'activity',
  title: 'Kayak tour',
  day_id: 2,
  end_day_id: 2,
  reservation_time: '2026-03-10T13:15',
  reservation_end_time: '2026-03-10T16:45',
};

const ROWS =
  /^(Naha Airport|Morning Bowls|Naminoue Shrine|Mie Port|Aeon Mall|Murasaki Mura|Rental car|Flight to Naha|Kayak tour)$/;

function rowsOf(data: PlanData): string[] {
  const { container } = render(
    <SharedPlanView
      data={data}
      selectedDay={null}
      onSelectDay={vi.fn()}
      onPickDayOnMap={vi.fn()}
      collapsedDays={new Set()}
      onToggleDay={vi.fn()}
    />
  );
  // Day 2 only: the rental also opens day 1 and closes day 3.
  const day = container.querySelector<HTMLElement>('#shared-day-2');
  if (!day) throw new Error('day 2 is not drawn');
  return within(day)
    .getAllByText(ROWS)
    .map((el) => el.textContent ?? '');
}

describe('SharedPlanView: a day in the planner order (#3441)', () => {
  it('keeps the untimed stops in their planned place next to a booking placed by its time', () => {
    const rows = rowsOf(
      issueDay([
        rental,
        {
          id: 102,
          type: 'flight',
          title: 'Flight to Naha',
          day_id: 2,
          end_day_id: 2,
          reservation_time: '2026-03-10T11:55',
          day_positions: { 2: 0.5 },
        },
        activity,
      ])
    );

    expect(rows.filter((r) => !['Rental car', 'Flight to Naha', 'Kayak tour'].includes(r))).toEqual([
      'Naha Airport',
      'Morning Bowls',
      'Naminoue Shrine',
      'Mie Port',
      'Aeon Mall',
      'Murasaki Mura',
    ]);
    expect(rows.indexOf('Flight to Naha')).toBe(rows.indexOf('Naha Airport') + 1);
    expect(rows.indexOf('Kayak tour')).toBe(rows.indexOf('Mie Port') + 1);
  });

  it('places a booking by the slot the planner stored for it', () => {
    const rows = rowsOf(
      issueDay([
        {
          id: 102,
          type: 'flight',
          title: 'Flight to Naha',
          day_id: 2,
          end_day_id: 2,
          reservation_time: '2026-03-10T11:55',
          day_plan_position: 2.5,
        },
      ])
    );

    expect(rows).toEqual([
      'Naha Airport',
      'Morning Bowls',
      'Naminoue Shrine',
      'Flight to Naha',
      'Mie Port',
      'Aeon Mall',
      'Murasaki Mura',
    ]);
  });

  it('opens the day with a rental car on its middle day, where the planner shows it in the day head', () => {
    const rows = rowsOf(issueDay([{ ...rental, day_plan_position: 0.5 }, activity]));

    expect(rows[0]).toBe('Rental car');
    expect(rows.slice(1)).toEqual([
      'Naha Airport',
      'Morning Bowls',
      'Naminoue Shrine',
      'Mie Port',
      'Kayak tour',
      'Aeon Mall',
      'Murasaki Mura',
    ]);
  });
});
