import type { VacayHolidayCalendar, VacayPlan } from '../types';

/** A calendar without a type predates school holidays, so it counts as a public holiday calendar. */
export function isPublicHolidayCalendar(cal: VacayHolidayCalendar): boolean {
  return (cal.type ?? 'public_holiday') === 'public_holiday';
}

/**
 * The plan's holiday calendars whose own toggle is on, in the plan's order: public
 * calendars follow the public holiday toggle, school calendars the school holiday one.
 */
export function enabledHolidayCalendars(plan: VacayPlan | null | undefined): VacayHolidayCalendar[] {
  if (!plan) return [];

  return (plan.holiday_calendars ?? []).filter(
    (cal) =>
      (cal.type === 'school_holiday' && plan.school_holidays_enabled) ||
      (isPublicHolidayCalendar(cal) && plan.holidays_enabled)
  );
}
