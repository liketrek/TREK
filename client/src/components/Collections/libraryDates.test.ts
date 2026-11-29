// FE-COMP-LIBDATES-001 to FE-COMP-LIBDATES-004
import { describe, expect, it } from 'vitest';

import { dayDate, tripLine, tripRange, visitDate } from './libraryDates';

describe('libraryDates', () => {
  it('FE-COMP-LIBDATES-001: a trip reads as one short range, or one date when only one end is known', () => {
    // ICU spaces the dash differently between versions.
    expect(tripRange('2026-12-01', '2026-12-05', 'en-GB')).toMatch(/^1\s?–\s?5 Dec$/);
    expect(tripRange('2026-12-01', null, 'en-GB')).toBe('1 Dec');
    expect(tripRange(null, null, 'en-GB')).toBeNull();
    expect(tripRange('not a date', null, 'en-GB')).toBeNull();
  });

  it('FE-COMP-LIBDATES-002: a planned day carries its weekday', () => {
    expect(dayDate('2026-12-02', 'en-GB')).toMatch(/^Wed,? 2 Dec$/);
    expect(dayDate(null, 'en-GB')).toBeNull();
  });

  it('FE-COMP-LIBDATES-003: a trip origin names its planned day, counts the others, or falls back to the trip dates', () => {
    const t = (k: string, p?: Record<string, string | number>) => `${k}${p ? JSON.stringify(p) : ''}`;
    const trip = { trip_start: '2026-12-01', trip_end: '2026-12-05' };
    const day = (n: number, time: string | null) => ({
      day_id: n,
      day_number: n,
      date: '2026-12-02',
      title: null,
      time,
      end_time: null,
    });
    expect(tripLine(trip, { days: [] }, 'en-GB', t)).toMatch(/^1\s?–\s?5 Dec$/);
    expect(tripLine(trip, { days: [day(2, '10:00')] }, 'en-GB', t)).toMatch(
      /^collections\.library\.dayOn\{"day":2,"date":"Wed,? 2 Dec, 10:00"\}$/
    );
    expect(tripLine(trip, { days: [day(2, null), day(3, null)] }, 'en-GB', t)).toMatch(
      /collections\.library\.moreOrigins\{"count":1\}$/
    );
    expect(tripLine(trip, { days: [{ ...day(4, null), date: null }] }, 'en-GB', t)).toBe(
      'collections.library.day{"day":4}'
    );
  });
  it('FE-COMP-LIBDATES-004: a visit names its weekday and year, with the time when there is one', () => {
    expect(visitDate('2026-12-02', null, 'en-GB')).toMatch(/^Wed,? 2 Dec 2026$/);
    expect(visitDate('2026-12-02', '14:30', 'en-GB')).toMatch(/^Wed,? 2 Dec 2026, 14:30$/);
    expect(visitDate(null, '14:30', 'en-GB')).toBeNull();
    expect(visitDate(undefined, null, 'en-GB')).toBeNull();
    expect(visitDate('not a date', null, 'en-GB')).toBeNull();
  });
});
