import type { SharedVacayCalendar, VacayEntry, VacayPlan } from '../../types';
import type { CompanyHoliday } from './companyHolidays';

/**
 * The day markings the Vacay legend explains beside the calendar colours, in
 * legend order: a half company holiday (half the cell filled), a blocked weekend,
 * a shared calendar's ring, a half day's corner dot, a comp day's hatch and a
 * trip's corner dot (#3354).
 */
export type VacayLegendMark = 'companyHalf' | 'weekend' | 'shared' | 'half' | 'comp' | 'trip';

export interface VacayLegendInput {
  plan: Pick<VacayPlan, 'block_weekends' | 'company_holidays_enabled'> | null | undefined;
  entries: readonly Pick<VacayEntry, 'fraction' | 'kind'>[];
  companyHolidays: readonly CompanyHoliday[];
  sharedCalendars: readonly Pick<SharedVacayCalendar, 'hidden'>[];
  tripDates: ReadonlySet<string>;
}

/** What each marking is called in the legend, on the desktop sidebar and the phone sheet alike. */
export const VACAY_LEGEND_MARK_TEXT: Record<VacayLegendMark, { labelKey: string }> = {
  companyHalf: { labelKey: 'vacay.legendCompanyHalf' },
  weekend: { labelKey: 'vacay.weekend' },
  shared: { labelKey: 'vacay.sharedLegend' },
  half: { labelKey: 'vacay.modeHalf' },
  comp: { labelKey: 'vacay.modeComp' },
  trip: { labelKey: 'vacay.legendTrip' },
};

/**
 * The markings the calendar can draw right now. The weekend follows the plan's
 * switch, the rings a shared calendar that is not hidden, and the rest the loaded
 * year itself, so a legend never explains a marking the grid cannot show.
 */
export function vacayLegendMarks({
  plan,
  entries,
  companyHolidays,
  sharedCalendars,
  tripDates,
}: VacayLegendInput): VacayLegendMark[] {
  const marks: VacayLegendMark[] = [];
  if (plan?.company_holidays_enabled && companyHolidays.some((h) => (h.fraction ?? 1) < 1)) marks.push('companyHalf');
  if (plan?.block_weekends) marks.push('weekend');
  if (sharedCalendars.some((c) => !c.hidden)) marks.push('shared');
  if (entries.some((e) => (e.fraction ?? 1) === 0.5)) marks.push('half');
  if (entries.some((e) => e.kind === 'comp')) marks.push('comp');
  if (tripDates.size > 0) marks.push('trip');
  return marks;
}
