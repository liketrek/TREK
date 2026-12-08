import { legDepartureDates } from '../../../../src/nest/llm-parse/router/leg-dates';

import { describe, it, expect } from 'vitest';

/** One leg whose flight number stands at the start of the text. */
const at = (text: string, number: string) => {
  const index = text.indexOf(number);
  return { index, end: index + number.length };
};
const oneLeg = (text: string, departure: unknown, number = 'Flight 100') =>
  legDepartureDates(text, [departure], [at(text, number)])[0];

describe('legDepartureDates (#3327)', () => {
  it.each([
    ['an ISO date', 'Flight 100\n2026-06-02', '2026-06-02'],
    ['a heading above a single leg', 'Jun 2, 2026\nFlight 100', '2026-06-02'],
    ['a month name first', 'Flight 100\nTue, Jun 2nd, 2026', '2026-06-02'],
    ['a day first with a month name', 'Flight 100\n2. Juni 2026', '2026-06-02'],
    ['a German month spelling', 'Flight 100\n2. März 2026', '2026-03-02'],
    ['a date with dots', 'Flight 100\n02.06.2026', '2026-06-02'],
    ['a slash date whose day passes 12', 'Flight 100\n23/06/2026\nreturn 02/07/2026', '2026-06-23'],
    ['a slash date whose month position passes 12', 'Flight 100\n6/02/2026\nreturn 6/23/2026', '2026-06-02'],
    ['an ambiguous slash date in a document with a 12-hour clock', 'Flight 100\n6/02/2026 7:05 pm', '2026-06-02'],
    ['an ambiguous slash date in a document without one', 'Flight 100\n6/02/2026 19:05', '2026-02-06'],
  ])('reads %s', (_case, text, day) => {
    expect(oneLeg(text, '')).toBe(day);
  });

  it('skips a day the month does not have', () => {
    expect(oneLeg('Flight 100\n2026-02-30', '2026-01-01T10:00')).toBeUndefined();
  });

  it('keeps the clock the model wrote, in every spelling', () => {
    const text = 'Flight 100\nDepart 2026-06-02';
    expect(oneLeg(text, '2026-05-01T09:15:00')).toBe('2026-06-02T09:15:00');
    expect(oneLeg(text, '2026-05-01T09:15 PM')).toBe('2026-06-02T21:15:00');
    expect(oneLeg(text, 'at 7:05 a.m.')).toBe('2026-06-02T07:05:00');
    expect(oneLeg(text, 'at 19:05')).toBe('2026-06-02T19:05:00');
    expect(oneLeg(text, 'at 29:05')).toBe('2026-06-02');
  });

  it('keeps a model day written with a month name when the page prints it too', () => {
    expect(oneLeg('Flight 100\n06/02/2026', 'Jun 2 2026 10:00')).toBeUndefined();
  });

  it('keeps every model value without a printed date or flight number', () => {
    expect(oneLeg('Flight 100 FRA-JFK', '2026-05-01T09:15')).toBeUndefined();
    expect(legDepartureDates('2026-06-02', ['2026-05-01T09:15'], [undefined])).toEqual([undefined]);
  });

  it('takes the date that follows each number when the legs print it below, whatever stands above', () => {
    const text = [
      'Sent 2026-01-09',
      'Flight 100',
      'Depart 2026-06-02 10:00 Frankfurt',
      'Arrive 13:00 New York',
      'Flight 200',
      'Depart 2026-06-09 18:00 New York',
    ].join('\n');
    // The legs come in another order than the text prints them.
    expect(legDepartureDates(text, ['', ''], [at(text, 'Flight 200'), at(text, 'Flight 100')])).toEqual([
      '2026-06-09',
      '2026-06-02',
    ]);
  });

  it('leaves a leg alone that has no date on the side the document uses', () => {
    const text = 'Flight 100\nDepart 2026-06-02 10:00 Frankfurt\nArrive 13:00 New York\nFlight 200 New York';
    expect(legDepartureDates(text, ['', ''], [at(text, 'Flight 100'), at(text, 'Flight 200')])).toEqual([
      '2026-06-02',
      undefined,
    ]);
  });

  it('takes a date printed above the flight number as a heading', () => {
    const text = 'Mon, Jun 1, 2026\nFlight 100 FRA-JFK\nThu, Jun 4, 2026\nFlight 200 JFK-FRA';
    expect(legDepartureDates(text, ['', ''], [at(text, 'Flight 100'), at(text, 'Flight 200')])).toEqual([
      '2026-06-01',
      '2026-06-04',
    ]);
  });
});
