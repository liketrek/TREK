import type { VacayPlan } from '../types';

export function enabledHolidayCalendars(plan: VacayPlan | null | undefined) {
  if (!plan) return [];

  return (plan.holiday_calendars ?? []).filter(
    (cal) =>
      (cal.type === 'school_holiday' && plan.school_holidays_enabled) ||
      ((cal.type ?? 'public_holiday') === 'public_holiday' && plan.holidays_enabled)
  );
}
