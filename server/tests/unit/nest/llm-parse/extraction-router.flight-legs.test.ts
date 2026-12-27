import { mailReadText } from '../../../../src/nest/llm-parse/mail-read';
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
    ['Frontier Airlines 1234\nDenver, CO (DEN) to Las Vegas, NV (LAS)', ['1234']],
    ['Flight: Frontier 1234\nDenver, CO (DEN) to Las Vegas, NV (LAS)', ['1234']],
    ['Flight 1234\nDEN Denver 6:05 AM\nLAS Las Vegas 7:40 AM', ['1234']],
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
    ['a clock and a number on the next line', 'Arrive 7:40 AM\n5678 points earned'],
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

  it("lets the model choose when a hotel prints the guest's arrival flight (#3271)", async () => {
    extractEnforced.mockResolvedValue({ type: 'hotel', name: 'Hotel Rio' });
    await routeExtraction(
      'Hotel Rio\nConfirmation: 88231\nArrival flight 1234 from Denver (DEN) into Las Vegas (LAS)',
      CTX,
    );
    expect(extractEnforced).toHaveBeenCalledOnce();
    const { schema } = extractEnforced.mock.calls[0][0];
    expect(schema).not.toBe(FLIGHTS_ARRAY_SCHEMA);
    expect(schema.properties.type.enum).toEqual(['hotel', 'flight']);
    expect(legs()).toEqual([expect.objectContaining({ type: 'hotel', name: 'Hotel Rio' })]);
  });

  it('offers the flight to the model beside a rental car upsell and reads its legs', async () => {
    const upsell = `${ITINERARY}\nNeed a rental car? Book with Hertz.`;
    extractEnforced
      .mockResolvedValueOnce({ type: 'flight', vehicle_number: '1234' })
      .mockResolvedValueOnce(ONE_DATE_FOR_BOTH);
    await routeExtraction(upsell, CTX);
    expect(extractEnforced.mock.calls[0][0].schema.properties.type.enum).toEqual(['car', 'hotel', 'flight']);
    expect(extractEnforced.mock.calls[1][0].schema).toBe(FLIGHTS_ARRAY_SCHEMA);
    expect(legs().map((leg) => [leg.vehicle_number, leg.departure_time])).toEqual([
      ['1234', '2026-05-04T06:05:00'],
      ['5678', '2026-05-07T20:30:00'],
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

/** The legs the model read right: the outbound on May 4, the return on May 7. */
const RIGHT_DAYS = {
  flights: ONE_DATE_FOR_BOTH.flights.map((leg, i) =>
    i === 0 ? { ...leg, departure_time: '2026-05-04T06:05:00', arrival_time: '2026-05-04T07:40:00' } : leg,
  ),
};

describe('layouts that print more than the legs (#3327)', () => {
  const departures = () => legs().map((leg) => leg.departure_time);

  /** The flight number below its Depart and Arrive lines. */
  const NUMBER_LAST = (outbound: string, inbound: string) =>
    [
      'Thu, Apr 9, 2026 at 3:12 PM',
      'Departing',
      'Depart: 5/04/2026 6:05 AM Denver, CO (DEN)',
      'Arrive: 5/04/2026 7:40 AM Las Vegas, NV (LAS)',
      outbound,
      '',
      'Returning',
      'Depart: 5/07/2026 8:30 PM Las Vegas, NV (LAS)',
      'Arrive: 5/07/2026 11:55 PM Denver, CO (DEN)',
      inbound,
    ].join('\n');

  const SUMMARY_FIRST = ITINERARY.replace(
    'Passenger: JANE DOE',
    'Your flights: Flight 1234 DEN-LAS, Flight 5678 LAS-DEN',
  );

  it.each([
    ['the number below its dates', NUMBER_LAST('Flight 1234', 'Flight 5678')],
    ['an airline code below its dates', NUMBER_LAST('Flight UA 1234', 'Flight UA 5678')],
    ['a summary line above the legs', SUMMARY_FIRST],
  ])('keeps the right days of the model with %s', async (_case, text) => {
    extractEnforced.mockResolvedValue(RIGHT_DAYS);
    await routeExtraction(text, CTX);
    expect(departures()).toEqual(['2026-05-04T06:05:00', '2026-05-07T20:30:00']);
  });

  it.each([
    ['the number below its dates', NUMBER_LAST('Flight 1234', 'Flight 5678')],
    ['a summary line above the legs', SUMMARY_FIRST],
    ['dates without a year', ITINERARY.replaceAll(/(\d)\/0(\d)\/2026/g, 'Mon, May $2')],
    ['a two-digit year', ITINERARY.replaceAll('/2026', '/26')],
  ])('dates each leg apart with %s when the model gave both one day', async (_case, text) => {
    extractEnforced.mockResolvedValue(ONE_DATE_FOR_BOTH);
    await routeExtraction(text, CTX);
    expect(departures()).toEqual(['2026-05-04T06:05:00', '2026-05-07T20:30:00']);
  });

  it('keeps right model days for letter-coded legs under a summary and a booking date', async () => {
    const text = [
      'Booking date: 12 March 2026',
      'Your itinerary: LH 400 FRA-JFK, LH 401 JFK-FRA',
      'Outbound LH 400 Departure 23 August 2026 10:00 Frankfurt (FRA)',
      'Return LH 401 Departure 30 August 2026 18:00 New York (JFK)',
    ].join('\n');
    extractEnforced.mockResolvedValue({
      flights: [
        { vehicle_number: 'LH400', from_code: 'FRA', to_code: 'JFK', departure_time: '2026-08-23T10:00' },
        { vehicle_number: 'LH401', from_code: 'JFK', to_code: 'FRA', departure_time: '2026-08-30T18:00' },
      ],
    });
    await routeExtraction(text, CTX);
    expect(departures()).toEqual(['2026-08-23T10:00', '2026-08-30T18:00']);
  });
});

describe('an airline that prints its name before the flight number (#3271)', () => {
  /** A shortened Delta e-receipt: a hotel and car upsell, legs as "DELTA 1294", the route only in the bag table. */
  const RECEIPT = [
    'Subject: Your Flight Receipt, JANE DOE 13DEC26',
    'Delta Air Lines',
    'Confirmation Number',
    'QX7K2M',
    'Sun, 13DEC  DEPART  ARRIVE',
    'DELTA 1294',
    'Delta Main Basic (E)',
    'DETROIT  12:35PM  FT LAUDERDALE  03:45PM',
    'Tue, 15DEC  DEPART  ARRIVE',
    'DELTA 1378',
    'FT LAUDERDALE  02:11PM  DETROIT  05:15PM',
    'TICKET AMOUNT $236.79 USD',
    'Checked Bag Allowance',
    'Sun 13 Dec 2026 DTW-FLL',
    'Tue 15 Dec 2026 FLL-DTW',
    'Book Delta Stays And Car Rentals',
    'Earn miles by booking your travel accommodations with our hotel and car rental partners.',
  ].join('\n');

  it('lets the model weigh a flight beside the hotel upsell and reads both legs', async () => {
    expect(detectFlightNumbers(RECEIPT)).toEqual([]);
    extractEnforced.mockResolvedValueOnce({ type: 'flight', vehicle_number: 'DL1294' }).mockResolvedValueOnce({
      flights: [
        { vehicle_number: 'DL1294', from_code: 'DTW', to_code: 'FLL', departure_time: '2026-12-13T12:35:00' },
        { vehicle_number: 'DL1378', from_code: 'FLL', to_code: 'DTW', departure_time: '2026-12-15T14:11:00' },
      ],
    });
    await routeExtraction(RECEIPT, CTX);
    expect(extractEnforced.mock.calls[0][0].schema.properties.type.enum).toEqual(['hotel', 'flight']);
    expect(extractEnforced.mock.calls[1][0].schema).toBe(FLIGHTS_ARRAY_SCHEMA);
    expect(legs().map((leg) => [leg.type, leg.from_code, leg.to_code])).toEqual([
      ['flight', 'DTW', 'FLL'],
      ['flight', 'FLL', 'DTW'],
    ]);
  });

  it('keeps a hotel on its own schema when its opening hours read like a route', async () => {
    extractEnforced.mockResolvedValue({ name: 'Hotel Rio' });
    const text = 'Hotel Rio\nConfirmation: 88231\nAirport shuttle MON-FRI, tell us your flight';
    await routeExtraction(text, CTX);
    expect(extractEnforced).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ schema: FLAT_SCHEMA_BY_TYPE.hotel }),
    );
  });

  it('keeps a hotel on its own schema when it names an airport route but no flight', async () => {
    extractEnforced.mockResolvedValue({ name: 'Hotel Rio' });
    await routeExtraction('Hotel Rio\nConfirmation: 88231\nShuttle DEN-LAS every hour', CTX);
    expect(extractEnforced).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ schema: FLAT_SCHEMA_BY_TYPE.hotel }),
    );
  });
});

describe('a receipt for seats bought for a booking (#3446)', () => {
  const RECEIPT = [
    'Subject: Seat Selection Receipt',
    'Booking reference: TEST42',
    'Passenger A | QF11 | 10 Jun 2027 | Seat 40A | AUD 50',
    'Passenger A | QF12 | 20 Jun 2027 | Seat 41A | AUD 50',
    'Passenger B | QF11 | 10 Jun 2027 | Seat 40B | AUD 50',
    'Passenger B | QF12 | 20 Jun 2027 | Seat 41B | AUD 50',
    'Total: 200.00 AUD',
  ].join('\n');

  it('keeps the fee total off the flights', async () => {
    extractEnforced.mockResolvedValueOnce({
      flights: [
        { vehicle_number: 'QF11', from_code: 'SYD', to_code: 'LAX', departure_time: '2027-06-10T10:00:00' },
        { vehicle_number: 'QF12', from_code: 'LAX', to_code: 'SYD', departure_time: '2027-06-20T22:00:00' },
      ],
    });
    await routeExtraction(RECEIPT, CTX);
    expect(legs().map((leg) => [leg.vehicle_number, leg.price ?? null, leg.booking_reference])).toEqual([
      ['QF11', null, 'TEST42'],
      ['QF12', null, 'TEST42'],
    ]);
  });

  it('knows a forwarded receipt by its subject, wherever the subject stands', async () => {
    extractEnforced.mockResolvedValueOnce({ flights: [{ vehicle_number: 'QF11' }] });
    const intro = Array.from({ length: 12 }, (_, i) => `Note ${i}`);
    await routeExtraction([...intro, RECEIPT].join('\n'), CTX);
    expect(legs()[0].price ?? null).toBeNull();
  });

  /** The receipt as its own document, under its title and without a mail's subject. */
  const RECEIPT_PDF = RECEIPT.replace('Subject: ', '');
  const BODY = [
    'Hi Jane,',
    'thank you for choosing us.',
    'Your documents for the trip are attached.',
    'Please keep them for your records.',
    'Kind regards',
    'Customer Care',
  ].join('\n');
  const mail = (body: string, attachments: { fileName: string; text: string }[] = []) =>
    mailReadText({ subject: 'Your documents', date: '2026-12-20', body }, attachments);

  it.each([
    ['attached to a mail', mail(BODY, [{ fileName: 'seats.pdf', text: RECEIPT_PDF }])],
    [
      'attached behind another file',
      mail(BODY, [
        { fileName: 'terms.pdf', text: BODY },
        { fileName: 'seats.pdf', text: RECEIPT_PDF },
      ]),
    ],
    ['forwarded as a quote', mail(`${BODY}\n\n${RECEIPT.replace(/^/gm, '> ')}`)],
    ['forwarded as a quote in a quote', mail(`${BODY}\n\n${RECEIPT.replace(/^/gm, '> > ')}`)],
  ])('keeps the fee total off the flights when the receipt is %s', async (_case, text) => {
    extractEnforced.mockResolvedValueOnce({ flights: [{ vehicle_number: 'QF11', price: '' }] });
    await routeExtraction(text, CTX);
    expect(legs()[0].price || null).toBeNull();
  });

  const CONFIRMATION = [
    'Your flight is booked',
    'Booking reference: TEST42',
    'Passenger: JANE DOE',
    'QF11 10 Jun 2027',
    'Sydney (SYD) 10:00',
    'Los Angeles (LAX) 06:30',
    'Seat 40A',
    'Total: 420.00 EUR',
    'Bag purchase is possible until 24 hours before departure.',
    'Your upgrade purchase is non-refundable.',
  ].join('\n');

  it('keeps the fare of a confirmation that only offers a bag or an upgrade', async () => {
    extractEnforced.mockResolvedValueOnce({ flights: [{ vehicle_number: 'QF11', price: '' }] });
    await routeExtraction(CONFIRMATION, CTX);
    expect(legs()[0]).toMatchObject({ price: '420.00' });
  });

  it('keeps the fare of such a confirmation attached to a mail', async () => {
    extractEnforced.mockResolvedValueOnce({ flights: [{ vehicle_number: 'QF11', price: '' }] });
    await routeExtraction(mail(BODY, [{ fileName: 'booking.pdf', text: CONFIRMATION }]), CTX);
    expect(legs()[0]).toMatchObject({ price: '420.00' });
  });

  it('keeps the total of a booking that is no flight', async () => {
    extractEnforced.mockResolvedValueOnce({ property_name: 'Hotel Test' });
    await routeExtraction('Hotel booking\nUpgrade purchase included\nCheck-in: 10 Jun 2027\nTotal: 200.00 AUD', CTX);
    expect(legs()[0]).toMatchObject({ type: 'hotel', price: '200.00' });
  });

  it('corrects the currency of a price the model did read on a receipt', async () => {
    extractEnforced.mockResolvedValueOnce({ flights: [{ vehicle_number: 'QF11', price: '50', currency: 'USD' }] });
    await routeExtraction(RECEIPT.replace('200.00 AUD', '200.00 GBP'), CTX);
    expect(legs()[0]).toMatchObject({ price: '50', currency: 'GBP' });
  });
});
