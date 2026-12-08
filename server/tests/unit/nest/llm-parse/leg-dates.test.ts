import { legDepartureDates } from '../../../../src/nest/llm-parse/router/leg-dates';

import { describe, it, expect } from 'vitest';

/** One leg whose flight number stands at the start of the text. */
const at = (text: string, number: string) => {
  const index = text.indexOf(number);
  return { index, end: index + number.length };
};
/** Every place a flight number is printed. */
const every = (text: string, number: string) =>
  [...text.matchAll(new RegExp(number, 'g'))].map((m) => ({ index: m.index, end: m.index + number.length }));
const leg = (text: string, departure: unknown, number: string) => ({ departure, mentions: [at(text, number)] });
const oneLeg = (text: string, departure: unknown, number = 'Flight 100') =>
  legDepartureDates(text, [leg(text, departure, number)])[0];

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
    expect(legDepartureDates('2026-06-02', [{ departure: '2026-05-01T09:15', mentions: [] }])).toEqual([undefined]);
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
    expect(legDepartureDates(text, [leg(text, '', 'Flight 200'), leg(text, '', 'Flight 100')])).toEqual([
      '2026-06-09',
      '2026-06-02',
    ]);
  });

  it('leaves a leg alone that has no date on the side the document uses', () => {
    const text = 'Flight 100\nDepart 2026-06-02 10:00 Frankfurt\nArrive 13:00 New York\nFlight 200 New York';
    expect(legDepartureDates(text, [leg(text, '', 'Flight 100'), leg(text, '', 'Flight 200')])).toEqual([
      '2026-06-02',
      undefined,
    ]);
  });

  it('takes a date printed above the flight number as a heading', () => {
    const text = 'Mon, Jun 1, 2026\nFlight 100 FRA-JFK\nThu, Jun 4, 2026\nFlight 200 JFK-FRA';
    expect(legDepartureDates(text, [leg(text, '', 'Flight 100'), leg(text, '', 'Flight 200')])).toEqual([
      '2026-06-01',
      '2026-06-04',
    ]);
  });

  it.each([
    ['a two-digit year', 'Flight 100\nDepart 5/04/26 6:05 AM', '2026-05-04'],
    ['a two-digit year with dots', 'Flight 100\nAbflug 04.05.26 06:05', '2026-05-04'],
    ['a month name without a year', 'Flight 100\nDepart: Mon, May 4 6:05 AM', '2026-05-04'],
    ['a day first without a year', 'Flug 100\nAbflug: Mo., 4. Mai 06:05', '2026-05-04'],
  ])('reads %s, the year taken from the model', (_case, text, day) => {
    expect(oneLeg(text, '2026-05-07T06:05:00', text.split('\n')[0])).toBe(`${day}T06:05:00`);
  });

  it('takes the year of a date without one from the first full date when the model wrote none', () => {
    expect(oneLeg('Booked Apr 9, 2026\nFlight 100\nDepart: May 4 6:05 AM', '6:05 AM')).toBe('2026-05-04T06:05:00');
  });

  it('does not read a month word in prose or a clock as a day', () => {
    expect(oneLeg('Flight 100\nyou may 2 bags\nMay 6:05', '2026-05-07T06:05')).toBeUndefined();
  });

  it('keeps model days that differ and are printed, even where a date stands nearer', () => {
    const text = [
      'Booking date: 12 March 2026',
      'Your itinerary: LH 400 FRA-JFK, LH 401 JFK-FRA',
      'Outbound LH 400',
      'Departure 23 August 2026 10:00 Frankfurt (FRA)',
      'Return LH 401',
      'Departure 30 August 2026 18:00 New York (JFK)',
    ].join('\n');
    const legs = [
      { departure: '2026-08-23T10:00', mentions: every(text, 'LH 400') },
      { departure: '2026-08-30T18:00', mentions: every(text, 'LH 401') },
    ];
    expect(legDepartureDates(text, legs)).toEqual([undefined, undefined]);
    // A model that gave both legs the outbound day: the line with each clock tells them apart.
    legs[1].departure = '2026-08-23T18:00';
    expect(legDepartureDates(text, legs)).toEqual([undefined, '2026-08-30T18:00:00']);
  });

  it('skips a summary line that prints every leg and reads the leg lines below it', () => {
    const text = 'Sent 2026-01-09\nYour trip: Flight 100, Flight 200\nFlight 100 2026-06-02\nFlight 200 2026-06-09';
    const legs = ['Flight 100', 'Flight 200'].map((code) => ({ departure: '', mentions: every(text, code) }));
    expect(legDepartureDates(text, legs)).toEqual(['2026-06-02', '2026-06-09']);
  });

  it('trusts no clock that stands beside two different days', () => {
    const text = 'Flight 100\nDepart 2026-06-02 10:00\nFlight 200\nDepart 2026-06-09 10:00';
    const legs = [leg(text, '2026-06-09T10:00', 'Flight 100'), leg(text, '2026-06-09T10:00', 'Flight 200')];
    // The clock proves nothing, but both legs share one model day, so the line below each number decides.
    expect(legDepartureDates(text, legs)).toEqual(['2026-06-02T10:00:00', undefined]);
  });

  it('replaces a printed model day with the one beside its own clock', () => {
    expect(oneLeg('Sent 2026-01-09\nFlight 100\nDepart 2026-06-02 10:00', '2026-01-09T10:00')).toBe(
      '2026-06-02T10:00:00',
    );
  });
});
