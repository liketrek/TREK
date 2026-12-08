import { detectFlightNumbers, routeExtraction } from '../../../../src/nest/llm-parse/router/extraction-router';
import { FLAT_SCHEMA_BY_TYPE, FLIGHTS_ARRAY_SCHEMA } from '../../../../src/nest/llm-parse/router/flat-schemas';

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Round trips whose itinerary prints the flight number without an airline code and the
// dates as M/DD/YYYY (#3327). The model call and the mapper are mocked, as in
// extraction-router.test.ts: the tests drive the model's answer and read the flat legs.
const { extractEnforced, mapToKi } = vi.hoisted(() => ({ extractEnforced: vi.fn(), mapToKi: vi.fn() }));
vi.mock('../../../../src/nest/llm-parse/router/ollama-format.client', () => ({ extractEnforced }));
vi.mock('../../../../src/nest/llm-parse/clients/nuextract', () => ({ nuExtractToKiReservations: mapToKi }));

const CTX = { baseUrl: 'http://ollama:11434/v1', model: 'llama3.1:8b' };

/** A sanitized itinerary in the shape the reporter's PDF text had. */
const ITINERARY = [
  'Thu, Apr 9, 2026 at 3:12 PM',
  'Your trip confirmation number: QX7K2M',
  'Passenger: JANE DOE',
  '',
  'Departing Flight',
  'Flight 1234',
  'Depart: 5/04/2026 6:05 AM',
  'Denver, CO (DEN)',
  'Arrive: 5/04/2026 7:40 AM',
  'Las Vegas, NV (LAS)',
  'Seat: 12A',
  '',
  'Returning Flight',
  'Flight 5678',
  'Depart: 5/07/2026 8:30 PM',
  'Las Vegas, NV (LAS)',
  'Arrive: 5/07/2026 11:55 PM',
  'Denver, CO (DEN)',
  'Seat: 14C',
  '',
  'Total: $189.40',
  'Need a place to stay? Book a hotel in Las Vegas and save.',
].join('\n');

/** Both legs on the return date, as the reporter's import showed them. */
const ONE_DATE_FOR_BOTH = {
  flights: [
    {
      vehicle_number: '1234',
      operator: 'Frontier Airlines',
      from_code: 'DEN',
      to_code: 'LAS',
      departure_time: '2026-05-07T06:05:00',
      arrival_time: '2026-05-07T07:40:00',
      seat: '12A',
    },
    {
      vehicle_number: '5678',
      operator: 'Frontier Airlines',
      from_code: 'LAS',
      to_code: 'DEN',
      departure_time: '2026-05-07T20:30:00',
      arrival_time: '2026-05-07T23:55:00',
      seat: '14C',
    },
  ],
};

const legs = () => mapToKi.mock.calls[0][0] as Record<string, unknown>[];

beforeEach(() => {
  vi.clearAllMocks();
  mapToKi.mockReturnValue([{ '@type': 'Mock' }]);
});

describe('flight numbers printed without an airline code (#3327)', () => {
  it.each([
    ['Flight 1234', ['1234', '5678']],
    ['Flight #1234', ['1234', '5678']],
    ['Flight No. 1234', ['1234', '5678']],
    ['Flight Number: 1234', ['1234', '5678']],
    ['Flt 1234', ['1234', '5678']],
    ['F9 1234', ['F91234', '5678']],
  ])('finds %j beside its airports', (printed, expected) => {
    expect(detectFlightNumbers(ITINERARY.replace('Flight 1234', printed))).toEqual(expected);
  });

  it.each([
    ['Flug 4711\nAbflug Frankfurt (FRA)\nAnkunft Palma (PMI)', ['4711']],
    ['Vol 6210\nParis (CDG) 07:10\nNice (NCE) 08:35', ['6210']],
    ['Vuelo 3178\nMadrid (MAD)\nLisboa (LIS)', ['3178']],
    ['U2 8412 LGW-GVA', ['U28412']],
  ])('finds the number in %j', (text, expected) => {
    expect(detectFlightNumbers(text)).toEqual(expected);
  });

  it.each([
    ['digits beside airports but with no flight label', 'Room 1234\nShuttle from Denver (DEN) to Las Vegas (LAS)'],
    ['a flight label but no airports around it', 'Flight 1234 is not part of this booking.'],
    ['a booking reference with a flight label far before it', 'Flight\nConfirmation #: 1234\nDenver (DEN) - (LAS)'],
    ['one airport only', 'Flight 1234\nDenver (DEN)'],
    ['the same airport twice', 'Flight 1234\nDenver (DEN)\nDenver (DEN)'],
    ['codes that are no airport', 'Flight 1234\nPrice (USD) (XQZ)'],
  ])('does not read %s as a flight number', (_case, text) => {
    expect(detectFlightNumbers(text)).toEqual([]);
  });

  it('sends the itinerary down the flight path and keeps every leg', async () => {
    extractEnforced.mockResolvedValue(ONE_DATE_FOR_BOTH);
    await routeExtraction(ITINERARY, CTX);
    expect(extractEnforced).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ schema: FLIGHTS_ARRAY_SCHEMA }));
    expect(legs().map((leg) => [leg.type, leg.vehicle_number, leg.seat])).toEqual([
      ['flight', '1234', '12A'],
      ['flight', '5678', '14C'],
    ]);
  });

  it('keeps a hotel booking with a trip ID on the hotel schema (#3271)', async () => {
    extractEnforced.mockResolvedValue({ name: 'Hotel Rio' });
    await routeExtraction('Hotel Rio\nTrip ID: 1234\nAirport shuttle Denver (DEN) and Las Vegas (LAS)', CTX);
    expect(extractEnforced).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ schema: FLAT_SCHEMA_BY_TYPE.hotel }),
    );
  });
});

describe('the date of each leg (#3327)', () => {
  it('takes each leg its own printed date when the model gave both legs one', async () => {
    extractEnforced.mockResolvedValue(ONE_DATE_FOR_BOTH);
    await routeExtraction(ITINERARY, CTX);
    expect(legs().map((leg) => [leg.departure_time, leg.arrival_time])).toEqual([
      ['2026-05-04T06:05:00', '2026-05-04T07:40:00'],
      ['2026-05-07T20:30:00', '2026-05-07T23:55:00'],
    ]);
  });

  it('reads a numeric date the model copied from the page in the order the document uses', async () => {
    extractEnforced.mockResolvedValue({
      flights: [{ vehicle_number: '1234', departure_time: '5/04/2026 6:05 AM', arrival_time: '7:40 AM' }],
    });
    await routeExtraction(ITINERARY, CTX);
    expect(legs()[0]).toMatchObject({ departure_time: '2026-05-04T06:05:00', arrival_time: '2026-05-04T07:40:00' });
  });

  it('gives a leg the model left without a date the printed one', async () => {
    extractEnforced.mockResolvedValue({
      flights: [
        { vehicle_number: 'F9 1234', departure_time: '6:05 AM', arrival_time: '7:40 AM' },
        { vehicle_number: '5678', departure_time: '', arrival_time: '' },
      ],
    });
    await routeExtraction(ITINERARY, CTX);
    expect(legs().map((leg) => leg.departure_time)).toEqual(['2026-05-04T06:05:00', '2026-05-07']);
  });

  it('keeps the model day when the printed date can mean it, either way round', async () => {
    const british = 'Flight BA 2490\nDepart: 04/05/2026 10:00\nLondon (LGW) - Venice (VCE)';
    extractEnforced.mockResolvedValue({ flights: [{ vehicle_number: 'BA2490', departure_time: '2026-04-05T10:00' }] });
    await routeExtraction(british, CTX);
    expect(legs()[0].departure_time).toBe('2026-04-05T10:00');
  });

  it('leaves the model date alone where the leg prints no date or no flight number', async () => {
    extractEnforced.mockResolvedValue({
      flights: [
        { vehicle_number: 'LH400', departure_time: '2026-08-23T10:00:00' },
        { vehicle_number: 'LH999', departure_time: '2026-08-30T18:00:00' },
      ],
    });
    await routeExtraction('Lufthansa LH 400 FRA-JFK\nLH 401 JFK-FRA', CTX);
    expect(legs().map((leg) => leg.departure_time)).toEqual(['2026-08-23T10:00:00', '2026-08-30T18:00:00']);
  });
});

describe('a flight the keywords could not place (#3327)', () => {
  const NO_NUMBERS = 'Your trip\nDepart: 5/04/2026 6:05 AM Denver (DEN)\nArrive: 7:40 AM Las Vegas (LAS)';

  it('reads it again as a flight itinerary when the model says it is a flight', async () => {
    extractEnforced.mockResolvedValueOnce({ type: 'flight', departure_time: '6:05 AM' }).mockResolvedValueOnce({
      flights: [{ vehicle_number: '1234', from_code: 'DEN', to_code: 'LAS', departure_time: '2026-05-04T06:05' }],
    });
    await routeExtraction(NO_NUMBERS, CTX);
    expect(extractEnforced).toHaveBeenCalledTimes(2);
    expect(extractEnforced.mock.calls[1][0].schema).toBe(FLIGHTS_ARRAY_SCHEMA);
    expect(legs()).toHaveLength(1);
    expect(legs()[0]).toMatchObject({ type: 'flight', vehicle_number: '1234', from_code: 'DEN' });
  });

  it('keeps the single reading when the second call finds no leg', async () => {
    extractEnforced.mockResolvedValueOnce({ type: 'flight', from_code: 'DEN' }).mockResolvedValueOnce({ flights: [] });
    await routeExtraction(NO_NUMBERS, CTX);
    expect(legs()).toEqual([expect.objectContaining({ type: 'flight', from_code: 'DEN' })]);
  });

  it('does not call twice for a reservation of another type', async () => {
    extractEnforced.mockResolvedValue({ type: 'event', name: 'Concert' });
    await routeExtraction('A document with no obvious type keywords', CTX);
    expect(extractEnforced).toHaveBeenCalledTimes(1);
  });
});
