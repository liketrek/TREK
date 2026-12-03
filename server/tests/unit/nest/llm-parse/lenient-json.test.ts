import { parseLenientJson, toReservationList, trimKeys } from '../../../../src/nest/llm-parse/lenient-json';

import { describe, it, expect } from 'vitest';

describe('parseLenientJson', () => {
  it('parses strict JSON', () => {
    expect(parseLenientJson('{"a":1,"b":"x"}')).toEqual({ a: 1, b: 'x' });
  });

  it('strips a ```json code fence', () => {
    expect(parseLenientJson('```json\n[{"@type":"FlightReservation"}]\n```')).toEqual([
      { '@type': 'FlightReservation' },
    ]);
  });

  it('reads fenced booking JSON followed by explanatory text', () => {
    const booking = {
      bookings: [
        { kind: 'new_booking', reservations: [{ '@type': 'LodgingReservation', reservationNumber: 'TREK42' }] },
      ],
    };
    const fence = '```';
    const response = [fence + 'json', JSON.stringify(booking), fence, 'I found one booking.'].join('\n');
    expect(parseLenientJson(response)).toEqual(booking);
    expect(parseLenientJson('Extracted from the email:\r\n' + response.replaceAll('\n', '\r\n'))).toEqual(booking);
    expect(parseLenientJson(response.replace(`${fence}\nI found`, `${fence} I found`))).toEqual(booking);
    expect(
      parseLenientJson(response.replace(`${fence}\nI found one booking.`, `${fence} I found \`TREK42\`.`)),
    ).toEqual(booking);
    const unrelatedCode = [fence + 'text', JSON.stringify({ example: true }), fence].join('\n');
    expect(parseLenientJson(`${unrelatedCode}\n\n${response}`)).toEqual(booking);
    expect(parseLenientJson(`${unrelatedCode}\n\nI found no bookings.`)).toBeNull();
  });

  it('parses single-quoted, unquoted-key, trailing-comma output (Gemini, #1638)', () => {
    const gemini = `[
      {
        '@type': 'LodgingReservation',
        checkinTime: '2026-08-28T00:00:00',
        checkoutTime: '2026-08-30T11:00:00',
        price: 146.25,
        priceCurrency: 'EUR',
      }
    ]`;
    expect(parseLenientJson(gemini)).toEqual([
      {
        '@type': 'LodgingReservation',
        checkinTime: '2026-08-28T00:00:00',
        checkoutTime: '2026-08-30T11:00:00',
        price: 146.25,
        priceCurrency: 'EUR',
      },
    ]);
  });

  it('parses a code-fenced non-strict object', () => {
    expect(parseLenientJson("```\n{ reservations: [{ '@type': 'TrainReservation' }] }\n```")).toEqual({
      reservations: [{ '@type': 'TrainReservation' }],
    });
  });

  it('returns null on empty or truly unparseable input', () => {
    expect(parseLenientJson('')).toBeNull();
    expect(parseLenientJson(null)).toBeNull();
    expect(parseLenientJson(undefined)).toBeNull();
    expect(parseLenientJson('this is prose, not json')).toBeNull();
  });
});

/**
 * The shapes a forced tool call actually comes back in (#1968).
 *
 * The tool declares `reservations` as an array and the call forces the tool, so
 * the answer should be an array and usually is. Anthropic sometimes serialises
 * its tool input as a JSON-encoded string instead, and the check that only
 * accepted arrays dropped those extractions silently: no error, no log, and an
 * import that reported "no reservations found" — indistinguishable from a
 * document that really had none. Because it depends on how the model serialises
 * that particular call, the same file imported fine one minute and empty the
 * next.
 */
describe('toReservationList', () => {
  const node = { '@type': 'LodgingReservation', reservationNumber: 'ABC123' };

  it('passes an array straight through, which is the ordinary case', () => {
    expect(toReservationList([node])).toEqual([node]);
  });

  it('unwraps the object shape the OpenAI-compatible path produces', () => {
    expect(toReservationList({ reservations: [node] })).toEqual([node]);
  });

  it('parses a stringified array', () => {
    expect(toReservationList(JSON.stringify([node]))).toEqual([node]);
  });

  it('parses a stringified object that wraps the list again', () => {
    expect(toReservationList(JSON.stringify({ reservations: [node] }))).toEqual([node]);
  });

  /*
   * A single booking answered on its own, with no array and no wrapper. The
   * check only knew the two list shapes, so a perfectly good extraction was
   * dropped without a word — the same silent empty preview as #1968, from a
   * different direction (#2375).
   */
  it('takes a single reservation answered on its own', () => {
    expect(toReservationList(node)).toEqual([node]);
    expect(toReservationList(JSON.stringify(node))).toEqual([node]);
  });

  it('takes the relaxed JSON a model might emit inside that string', () => {
    expect(toReservationList("[{'@type': 'FlightReservation', flightNumber: 'LH400',}]")).toEqual([
      { '@type': 'FlightReservation', flightNumber: 'LH400' },
    ]);
  });

  /*
   * The other half of the fix: it must not reach so far that prose starts
   * counting as a booking. Anything that is not a list after one unwrap is not
   * a list.
   */
  it('answers empty for something that is genuinely not a list', () => {
    expect(toReservationList(undefined)).toEqual([]);
    expect(toReservationList(null)).toEqual([]);
    expect(toReservationList('there are no reservations in this document')).toEqual([]);
    expect(toReservationList({ hotel: 'Grand' })).toEqual([]);
    expect(toReservationList(42)).toEqual([]);
  });

  it('does not unwrap twice, so a doubly-encoded string stays refused', () => {
    expect(toReservationList(JSON.stringify(JSON.stringify([node])))).toEqual([]);
  });

  it('keeps an empty list an empty list', () => {
    expect(toReservationList([])).toEqual([]);
    expect(toReservationList('{"reservations":[]}')).toEqual([]);
  });
});

/*
 * A small local model wrote `'departureTime '` for `departureTime` (#3260);
 * the mapper reads fields by their exact name, so the value was lost.
 */
describe('trimKeys', () => {
  it('trims every key, in nested objects and in arrays, and leaves the values as they are', () => {
    expect(
      trimKeys([
        {
          ' @type': 'BusReservation',
          'reservationFor ': { 'departureTime ': ' 13:30 ', stops: [{ '\tname\n': 'A ' }] },
        },
      ]),
    ).toEqual([{ '@type': 'BusReservation', reservationFor: { departureTime: ' 13:30 ', stops: [{ name: 'A ' }] } }]);
  });

  it('lets a key that was already exact win over one that only trims to it, wherever it stands', () => {
    expect(trimKeys({ 'price ': 1, price: 2 })).toEqual({ price: 2 });
    expect(trimKeys({ price: 2, ' price': 1 })).toEqual({ price: 2 });
  });

  it('keeps the first of two keys that both had to be trimmed', () => {
    expect(trimKeys({ 'seat ': '12A', ' seat': '14C' })).toEqual({ seat: '12A' });
  });

  it('keeps the key order of an answer that needed no trimming', () => {
    expect(Object.keys(trimKeys({ b: 1, a: 2, ' c': 3 }) as object)).toEqual(['b', 'a', 'c']);
  });

  it('keeps a key that trims to __proto__ a plain field', () => {
    const out = trimKeys(JSON.parse('{"__proto__ ": {"polluted": true}}')) as Record<string, unknown>;
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(Object.prototype.hasOwnProperty.call(out, '__proto__')).toBe(true);
    expect((out as { polluted?: unknown }).polluted).toBeUndefined();
  });

  it('passes scalars and null through', () => {
    expect(trimKeys(' x ')).toBe(' x ');
    expect(trimKeys(3)).toBe(3);
    expect(trimKeys(null)).toBeNull();
  });

  it('runs on what parseLenientJson and toReservationList hand on', () => {
    expect(parseLenientJson("{ 'departureTime ': '2026-10-21T13:30:00' }")).toEqual({
      departureTime: '2026-10-21T13:30:00',
    });
    expect(toReservationList({ 'reservations ': [{ '@type ': 'BusReservation' }] })).toEqual([
      { '@type': 'BusReservation' },
    ]);
    expect(toReservationList({ '@type ': 'BusReservation' })).toEqual([{ '@type': 'BusReservation' }]);
  });
});
