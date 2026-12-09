import { describe, expect, it } from 'vitest';
import { vacayLegendMarks, type VacayLegendInput } from './vacayLegend';

function input(over: Partial<VacayLegendInput> = {}): VacayLegendInput {
  return {
    plan: { block_weekends: false, company_holidays_enabled: false },
    entries: [],
    companyHolidays: [],
    sharedCalendars: [],
    tripDates: new Set(),
    ...over,
  };
}

describe('vacayLegendMarks (#3354)', () => {
  it('FE-COMP-VACAYLEGEND-001: names nothing for a plain plan and year', () => {
    expect(vacayLegendMarks(input())).toEqual([]);
    expect(vacayLegendMarks(input({ plan: null }))).toEqual([]);
  });

  it('FE-COMP-VACAYLEGEND-002: lists every marking the calendar draws, in legend order', () => {
    expect(
      vacayLegendMarks(
        input({
          plan: { block_weekends: true, company_holidays_enabled: true },
          entries: [
            { fraction: 0.5, kind: 'vacation' },
            { fraction: 1, kind: 'comp' },
          ],
          companyHolidays: [{ date: '2026-12-24', fraction: 0.5 }],
          sharedCalendars: [{ hidden: false }],
          tripDates: new Set(['2026-05-01']),
        })
      )
    ).toEqual(['companyHalf', 'weekend', 'shared', 'half', 'comp', 'trip']);
  });

  it('FE-COMP-VACAYLEGEND-003: a half company holiday counts only while company holidays are on', () => {
    const companyHolidays = [{ date: '2026-12-24', fraction: 0.5 }];
    expect(vacayLegendMarks(input({ companyHolidays }))).toEqual([]);
    expect(
      vacayLegendMarks(
        input({
          plan: { block_weekends: false, company_holidays_enabled: true },
          companyHolidays: [{ date: '2026-12-24' }],
        })
      )
    ).toEqual([]);
  });

  it('FE-COMP-VACAYLEGEND-004: hidden shared calendars and whole vacation days add nothing', () => {
    expect(vacayLegendMarks(input({ sharedCalendars: [{ hidden: true }], entries: [{ kind: 'vacation' }] }))).toEqual(
      []
    );
  });
});
