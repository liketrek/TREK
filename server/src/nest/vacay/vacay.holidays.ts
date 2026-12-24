export interface Holiday {
  date: string;
  localName?: string;
  name?: string;
  global?: boolean;
  counties?: string[] | null;
}

interface NagerHolidayV4 {
  date: string;
  name: string;
  nationalHoliday: boolean;
  subdivisionCodes: string[] | null;
}

/** Adapt Nager.Holidays v4 records to Vacay's long-standing holiday shape. */
export function normalizeNagerHolidays(data: unknown): Holiday[] | undefined {
  if (!Array.isArray(data)) return undefined;
  const holidays: Holiday[] = [];
  for (const row of data) {
    if (
      !row ||
      typeof row !== 'object' ||
      typeof row.date !== 'string' ||
      typeof row.name !== 'string' ||
      typeof row.nationalHoliday !== 'boolean' ||
      (row.subdivisionCodes !== null &&
        (!Array.isArray(row.subdivisionCodes) ||
          row.subdivisionCodes.some((code: unknown) => typeof code !== 'string')))
    )
      return undefined;
    const holiday = row as NagerHolidayV4;
    holidays.push({
      date: holiday.date,
      name: holiday.name,
      localName: holiday.name,
      global: holiday.nationalHoliday,
      counties: holiday.subdivisionCodes,
    });
  }
  return holidays;
}

/**
 * The days a calendar for `code` marks: a region (DE-BW) has the national days
 * and its own, a country (DE) only counts where the country has no regional days.
 */
function holidaysOfRegion(code: string, holidays: Holiday[]): Holiday[] {
  const region = code.includes('-') ? code : null;
  if (!region && holidays.some((h) => h.counties && h.counties.length > 0)) return [];
  return holidays.filter((h) => h.global || !h.counties || (region && h.counties.includes(region)));
}

/** What calendars for `codes` mark in `years`; a country `load` has no answer for is left out. */
export async function holidaysMarkedBy(
  codes: string[],
  years: number[],
  load: (year: number, country: string) => Promise<Holiday[] | undefined>,
): Promise<Holiday[]> {
  const marked: Holiday[] = [];
  for (const code of codes) {
    for (const year of years) marked.push(...holidaysOfRegion(code, (await load(year, code.split('-')[0])) ?? []));
  }
  return marked;
}

/** By date, a day that several calendars mark once. */
export function eachDayOnce(holidays: Holiday[]): Holiday[] {
  const byDay = new Map(holidays.map((h) => [`${h.date} ${h.name}`, h]));
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}
