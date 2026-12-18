import { describe, expect, it } from 'vitest';

import type { VacayHolidayCalendar, VacayPlan } from '../types';
import { enabledHolidayCalendars, isPublicHolidayCalendar } from './holidayCalendars';

const calendar = (id: number, type?: VacayHolidayCalendar['type']): VacayHolidayCalendar => ({
  id,
  plan_id: 1,
  type,
  region: 'DE',
  label: null,
  color: '#fecaca',
  sort_order: id,
});

const legacy = calendar(1);
const publicCal = calendar(2, 'public_holiday');
const school = calendar(3, 'school_holiday');
const publicAfterSchool = calendar(4, 'public_holiday');

const plan = (holidays: boolean, schoolHolidays: boolean): VacayPlan =>
  ({
    id: 1,
    holidays_enabled: holidays,
    school_holidays_enabled: schoolHolidays,
    holiday_calendars: [legacy, publicCal, school, publicAfterSchool],
  }) as VacayPlan;

describe('isPublicHolidayCalendar', () => {
  // FE-VACAY-HOLIDAYCAL-001
  it('reads a calendar without a type as a public holiday calendar', () => {
    expect(isPublicHolidayCalendar(legacy)).toBe(true);
    expect(isPublicHolidayCalendar(publicCal)).toBe(true);
    expect(isPublicHolidayCalendar(school)).toBe(false);
  });
});

describe('enabledHolidayCalendars', () => {
  // FE-VACAY-HOLIDAYCAL-002
  it('has nothing without a plan', () => {
    expect(enabledHolidayCalendars(null)).toEqual([]);
    expect(enabledHolidayCalendars(undefined)).toEqual([]);
  });

  // FE-VACAY-HOLIDAYCAL-003
  it.each([
    { holidays: true, schoolHolidays: false, expected: [legacy, publicCal, publicAfterSchool] },
    { holidays: false, schoolHolidays: true, expected: [school] },
    { holidays: true, schoolHolidays: true, expected: [legacy, publicCal, school, publicAfterSchool] },
    { holidays: false, schoolHolidays: false, expected: [] },
  ])(
    'each type follows its own toggle, in the plan order (public=$holidays, school=$schoolHolidays)',
    ({ holidays, schoolHolidays, expected }) => {
      expect(enabledHolidayCalendars(plan(holidays, schoolHolidays))).toEqual(expected);
    }
  );

  // FE-VACAY-HOLIDAYCAL-004
  it('keeps school calendars out when the school toggle was never set', () => {
    const older = { ...plan(true, false), school_holidays_enabled: undefined };
    expect(enabledHolidayCalendars(older)).toEqual([legacy, publicCal, publicAfterSchool]);
  });
});
