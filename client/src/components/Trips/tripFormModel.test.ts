// FE-COMP-TRIPFORMMODEL-001 to -009: the trip form checks and options the dialog and the phone sheet share.
import { MAX_TRIP_DAYS, addIsoDays } from '@trek/shared';
import type { TranslationStrings } from '@trek/shared/i18n';
import ar from '@trek/shared/i18n/ar';
import en from '@trek/shared/i18n/en';
import ru from '@trek/shared/i18n/ru';

import { resolveTemplate } from '../../i18n/resolveTemplate';
import { endDateForNewStart, tripFormError, tripReminderOptions } from './tripFormModel';

const t = (key: string, params?: Record<string, string | number>) => (params ? `${key}:${params.count}` : key);

describe('tripFormError', () => {
  it('FE-COMP-TRIPFORMMODEL-001: a blank title is refused first', () => {
    expect(tripFormError({ title: '   ', startDate: '2026-05-02', endDate: '2026-05-01' }, null, t)).toBe(
      'dashboard.titleRequired'
    );
  });

  it('FE-COMP-TRIPFORMMODEL-002: an end before the start is refused', () => {
    expect(tripFormError({ title: 'Rome', startDate: '2026-05-02', endDate: '2026-05-01' }, null, t)).toBe(
      'dashboard.endDateError'
    );
  });

  it('FE-COMP-TRIPFORMMODEL-003: a new range past the limit is refused, an untouched stored one is not', () => {
    const start = '2020-01-01';
    const end = addIsoDays(start, MAX_TRIP_DAYS);
    expect(tripFormError({ title: 'Long', startDate: start, endDate: end }, null, t)).toBe(
      `dashboard.tripTooLong:${MAX_TRIP_DAYS}`
    );
    expect(
      tripFormError({ title: 'Long', startDate: start, endDate: end }, { start_date: start, end_date: end }, t)
    ).toBe('');
    expect(
      tripFormError({ title: 'Long', startDate: start, endDate: end }, { start_date: start, end_date: '2020-01-05' }, t)
    ).toBe(`dashboard.tripTooLong:${MAX_TRIP_DAYS}`);
  });

  it('FE-COMP-TRIPFORMMODEL-004: a valid form or one without dates passes', () => {
    expect(tripFormError({ title: 'Rome', startDate: '2026-05-01', endDate: '2026-05-01' }, null, t)).toBe('');
    expect(tripFormError({ title: 'Rome', startDate: '', endDate: '' }, null, t)).toBe('');
    expect(tripFormError({ title: 'Rome', startDate: '2026-05-01', endDate: '' }, null, t)).toBe('');
  });
});

describe('endDateForNewStart', () => {
  it('FE-COMP-TRIPFORMMODEL-005: a valid range keeps its length when the start moves', () => {
    expect(endDateForNewStart('2026-05-01', '2026-05-08', '2026-06-10')).toBe('2026-06-17');
    expect(endDateForNewStart('2026-05-01', '2026-05-08', '2026-04-20')).toBe('2026-04-27');
  });

  it('FE-COMP-TRIPFORMMODEL-006: without a valid range the end only follows a start past it', () => {
    expect(endDateForNewStart('', '', '2026-05-01')).toBe('2026-05-01');
    expect(endDateForNewStart('', '2026-05-03', '2026-05-01')).toBe('2026-05-03');
    expect(endDateForNewStart('', '2026-05-03', '2026-05-09')).toBe('2026-05-09');
    expect(endDateForNewStart('2026-05-08', '2026-05-03', '2026-05-05')).toBe('2026-05-05');
    expect(endDateForNewStart('2026-05-01', '2026-05-08', '')).toBe('2026-05-08');
  });

  it('FE-COMP-TRIPFORMMODEL-007: the kept length counts calendar days across a DST change', () => {
    const runnerTimeZone = process.env.TZ;
    process.env.TZ = 'Europe/Berlin';
    try {
      // Summer time starts on 2026-03-29 in Berlin.
      expect(endDateForNewStart('2026-03-20', '2026-03-25', '2026-03-27')).toBe('2026-04-01');
    } finally {
      if (runnerTimeZone === undefined) delete process.env.TZ;
      else process.env.TZ = runnerTimeZone;
    }
  });
});

/** What t() reads in a language: its own strings and its own plural rule. */
const translate =
  (language: string, strings: TranslationStrings) =>
  (key: string, params?: Record<string, string | number>): string =>
    resolveTemplate(strings, language, key, params).replace('{count}', String(params?.count));

describe('tripReminderOptions', () => {
  it.each([
    ['en', en, ['None', '1 day', '3 days', '9 days', 'Custom']],
    ['ru', ru, ['Нет', '1 день', '3 дня', '9 дней', 'Другое']],
    ['ar', ar, ['بدون', 'يوم واحد', '3 أيام', '9 أيام', 'مخصص']],
  ])('FE-COMP-TRIPFORMMODEL-008: in %s each preset reads in the form its number takes', (language, strings, labels) => {
    expect(tripReminderOptions(translate(language, strings)).map((o) => o.label)).toEqual(labels);
  });

  it('FE-COMP-TRIPFORMMODEL-009: the words beside a number of its own follow that number', () => {
    const russian = translate('ru', ru);
    const beside = (count: number) => russian('trips.reminderDaysBefore', { count });
    expect([1, 2, 5, 21].map(beside)).toEqual([
      'день до отъезда',
      'дня до отъезда',
      'дней до отъезда',
      'день до отъезда',
    ]);
  });
});
