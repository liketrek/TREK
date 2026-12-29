// FE-PLANNER-TRANSPORTEP-001 to -026: the transport booking form both the desktop
// TransportModal and the phone's transport sheet save through.
import { describe, expect, it } from 'vitest';

import { buildDay, buildReservation } from '../../../tests/helpers/factories';
import type { Reservation, ReservationEndpoint } from '../../types';
import type { Airport } from './AirportSelect';
import type { BookingReviewDraft } from './parsedItemToDraft';
import {
  EMPTY_TRANSPORT_FIELDS,
  TRANSPORT_TYPE_OPTIONS,
  airportFromEndpoint,
  blankTransportRoute,
  buildTransportPayload,
  emptyStationWaypoint,
  emptyWaypoint,
  endpointFromAirport,
  endpointFromLocation,
  locationFromEndpoint,
  readTransportMeta,
  seedTransportRoute,
  transportDayOptions,
  transportFieldsFrom,
  transportTypeOf,
  type RouteSeedOptions,
  type TransportDraft,
  type TransportPayloadOptions,
} from './transportEndpoints';

const d1 = buildDay({ id: 1, date: '2026-05-01', day_number: 1 });
const d2 = buildDay({ id: 2, date: '2026-05-02', day_number: 2 });
const d3 = buildDay({ id: 3, date: '2026-05-03', day_number: 3, title: 'Coast' });
const days = [d1, d2, d3];

function ep(
  role: 'from' | 'to' | 'stop',
  sequence: number,
  extra: Partial<ReservationEndpoint> = {}
): ReservationEndpoint {
  return {
    role,
    sequence,
    name: `${role}-${sequence}`,
    code: null,
    lat: 10 + sequence,
    lng: 20 + sequence,
    timezone: null,
    local_time: null,
    local_date: null,
    ...extra,
  };
}

const airport = (iata: string, city = 'City'): Airport => ({
  iata,
  icao: null,
  name: `${iata} Airport`,
  city,
  country: 'X',
  lat: 1,
  lng: 2,
  tz: 'Europe/Berlin',
});

const DESKTOP: RouteSeedOptions = { isEdit: true, stopDaysFromEndpoints: false };
const PHONE: RouteSeedOptions = { isEdit: true, stopDaysFromEndpoints: true };

function draft(overrides: Partial<TransportDraft> = {}): TransportDraft {
  return {
    form: { ...EMPTY_TRANSPORT_FIELDS, title: 'Trip' },
    waypoints: [emptyWaypoint(), emptyWaypoint()],
    trainWaypoints: [emptyStationWaypoint(), emptyStationWaypoint()],
    fromPick: {},
    toPick: {},
    carStops: [],
    ...overrides,
  };
}

const DESKTOP_SAVE: TransportPayloadOptions = {
  reservation: null,
  prefill: null,
  budgetEnabled: false,
  anchorOnStations: false,
  url: '',
};
const PHONE_SAVE: TransportPayloadOptions = {
  reservation: null,
  prefill: null,
  budgetEnabled: false,
  anchorOnStations: true,
};

describe('transport types and endpoints', () => {
  it('FE-PLANNER-TRANSPORTEP-001: the picker offers every type but transit, and an unknown type falls back', () => {
    expect(TRANSPORT_TYPE_OPTIONS.map((o) => o.value)).not.toContain('transit');
    expect(TRANSPORT_TYPE_OPTIONS).toHaveLength(10);
    expect(transportTypeOf('ferry', 'flight')).toBe('ferry');
    expect(transportTypeOf('hotel', 'flight')).toBe('flight');
    expect(transportTypeOf('hotel', 'transport_other')).toBe('transport_other');
  });

  it('FE-PLANNER-TRANSPORTEP-002: an airport and a place become endpoints and back', () => {
    const a = endpointFromAirport(airport('MUC', 'Munich'), 'from', 0, '2026-05-01', '09:00');
    expect(a).toEqual({
      role: 'from',
      sequence: 0,
      name: 'Munich (MUC)',
      code: 'MUC',
      lat: 1,
      lng: 2,
      timezone: 'Europe/Berlin',
      local_date: '2026-05-01',
      local_time: '09:00',
    });
    expect(endpointFromAirport(airport('XXX', ''), 'to', 1, null, null).name).toBe('XXX Airport');
    expect(endpointFromLocation({ name: 'Station', lat: 3, lng: 4 }, 'stop', 2, null, '10:00')).toEqual({
      role: 'stop',
      sequence: 2,
      name: 'Station',
      code: null,
      lat: 3,
      lng: 4,
      timezone: null,
      local_date: null,
      local_time: '10:00',
    });
    expect(airportFromEndpoint(ep('from', 0, { code: 'MUC', name: 'Munich (MUC)', timezone: null }))).toEqual({
      iata: 'MUC',
      icao: null,
      name: 'Munich (MUC)',
      city: 'Munich',
      country: '',
      lat: 10,
      lng: 20,
      tz: '',
    });
    expect(airportFromEndpoint(ep('from', 0))).toBeNull();
    expect(airportFromEndpoint(undefined)).toBeNull();
    expect(locationFromEndpoint(ep('to', 1))).toEqual({ name: 'to-1', lat: 11, lng: 21, address: null });
    expect(locationFromEndpoint(undefined)).toBeNull();
  });

  it('FE-PLANNER-TRANSPORTEP-003: metadata is read from a string or an object, and broken JSON throws', () => {
    expect(readTransportMeta({ metadata: '{"airline":"LH"}' } as Reservation)).toEqual({ airline: 'LH' });
    expect(readTransportMeta({ metadata: '' } as Reservation)).toEqual({});
    expect(readTransportMeta({ metadata: null } as Reservation)).toEqual({});
    expect(readTransportMeta({ metadata: { seat: '1A' } } as unknown as Reservation)).toEqual({ seat: '1A' });
    expect(() => readTransportMeta({ metadata: '{' } as Reservation)).toThrow();
  });

  it('FE-PLANNER-TRANSPORTEP-004: the fields keep a saved day and resolve an import from its dates', () => {
    const saved = buildReservation({
      type: 'bus',
      status: 'confirmed',
      day_id: 2,
      end_day_id: 3,
      reservation_time: '2026-05-01T08:15',
      reservation_end_time: '2026-05-01T10:00',
      confirmation_number: 'ABC',
      notes: 'n',
    });
    expect(transportFieldsFrom(saved, days, 'bus')).toEqual({
      title: saved.title,
      type: 'bus',
      status: 'confirmed',
      start_day_id: 2,
      end_day_id: 3,
      departure_time: '08:15',
      arrival_time: '10:00',
      confirmation_number: 'ABC',
      notes: 'n',
    });
    const imported = buildReservation({
      title: '',
      status: 'pending',
      reservation_time: '2026-05-03T07:00',
      reservation_end_time: null,
    });
    const fields = transportFieldsFrom(imported, days, 'car');
    expect(fields).toMatchObject({ title: '', status: 'pending', start_day_id: 3, end_day_id: '', arrival_time: '' });
  });
});

describe('seedTransportRoute', () => {
  const flight = buildReservation({
    type: 'flight',
    day_id: 1,
    end_day_id: 3,
    endpoints: [
      ep('from', 0, { code: 'MUC', name: 'Munich (MUC)', local_time: '08:00' }),
      ep('stop', 1, { code: 'FRA', name: 'Frankfurt (FRA)', local_time: '12:00', local_date: '2026-05-02' }),
      ep('to', 2, { code: 'JFK', name: 'New York (JFK)', local_time: '15:00' }),
    ],
  });
  const meta = { airline: 'LH', flight_number: 'LH1', seat: '3C' };

  it('FE-PLANNER-TRANSPORTEP-005: a flight seeds its airports; only the phone reads a stopover day from its endpoint', () => {
    const desktop = seedTransportRoute(flight, meta, 'flight', days, DESKTOP);
    expect(desktop.fromPick).toEqual({});
    expect(desktop.toPick).toEqual({});
    expect(desktop.carStops).toEqual([]);
    expect(desktop.trainWaypoints).toEqual([emptyStationWaypoint(), emptyStationWaypoint()]);
    const [first, stop, last] = desktop.waypoints!;
    expect(first).toMatchObject({ depDayId: 1, depTime: '08:00', arrTime: '', airline: 'LH', seat: '3C' });
    expect(first.airport?.iata).toBe('MUC');
    expect(stop).toMatchObject({ arrDayId: '', depDayId: '', arrTime: '12:00', depTime: '12:00', airline: '' });
    expect(last).toMatchObject({ arrDayId: 3, arrTime: '15:00', depTime: '' });

    const phone = seedTransportRoute(flight, meta, 'flight', days, PHONE);
    expect(phone.fromPick).toEqual({});
    expect(phone.toPick).toEqual({});
    expect(phone.waypoints![1]).toMatchObject({ arrDayId: 2, depDayId: 2 });
  });

  it('FE-PLANNER-TRANSPORTEP-006: saved legs win over the endpoints, the booking code stays off the legs', () => {
    const withLegs = {
      ...meta,
      legs: [
        {
          dep_day_id: 1,
          dep_time: '07:00',
          arr_day_id: 1,
          arr_time: '09:30',
          airline: 'OS',
          confirmation_number: 'L1',
        },
        { arr_day_id: 2, arr_time: '11:00', dep_day_id: 2, dep_time: '13:00', flight_number: 'UA9' },
      ],
    };
    const [first, stop, last] = seedTransportRoute(
      { ...flight, confirmation_number: 'BOOK' },
      withLegs,
      'flight',
      days,
      DESKTOP
    ).waypoints!;
    expect(first).toMatchObject({ depTime: '07:00', airline: 'OS', confirmation_number: 'L1', flight_number: 'LH1' });
    expect(stop).toMatchObject({ arrDayId: 1, arrTime: '09:30', depDayId: 2, depTime: '13:00', flight_number: 'UA9' });
    expect(last).toMatchObject({ arrDayId: 2, arrTime: '11:00', confirmation_number: '' });
  });

  it('FE-PLANNER-TRANSPORTEP-007: an import resolves each airport day from its own date, an edit does not', () => {
    const imported = {
      ...flight,
      day_id: null,
      end_day_id: null,
      endpoints: [
        ep('from', 0, { code: 'MUC', local_date: '2026-05-01' }),
        ep('to', 1, { code: 'JFK', local_date: '2026-05-03' }),
      ],
    };
    const review = seedTransportRoute(imported, {}, 'flight', days, { ...DESKTOP, isEdit: false }).waypoints!;
    expect(review.map((w) => [w.depDayId, w.arrDayId])).toEqual([
      [1, 1],
      [3, 3],
    ]);
    const edit = seedTransportRoute(imported, {}, 'flight', days, DESKTOP).waypoints!;
    expect(edit.map((w) => [w.depDayId, w.arrDayId])).toEqual([
      ['', ''],
      ['', ''],
    ]);
  });

  it('FE-PLANNER-TRANSPORTEP-008: a legacy flight without both endpoints seeds two rows from the flat fields', () => {
    const legacy = buildReservation({
      type: 'flight',
      day_id: 1,
      end_day_id: null,
      reservation_time: '2026-05-01T06:30',
      reservation_end_time: '2026-05-01T09:45',
      endpoints: [ep('from', 0, { code: 'MUC' })],
    });
    const [dep, arr] = seedTransportRoute(legacy, meta, 'flight', days, DESKTOP).waypoints!;
    expect(dep).toMatchObject({ depDayId: 1, depTime: '06:30', airline: 'LH', flight_number: 'LH1', seat: '3C' });
    expect(dep.airport?.iata).toBe('MUC');
    expect(arr).toMatchObject({ arrDayId: 1, arrTime: '09:45', airport: null });
  });

  it('FE-PLANNER-TRANSPORTEP-009: a train seeds its stations and clears the plain endpoints on both shells', () => {
    const train = buildReservation({
      type: 'train',
      day_id: 2,
      end_day_id: 2,
      endpoints: [ep('from', 0, { local_time: '09:00' }), ep('to', 1, { local_time: '11:00' })],
    });
    const route = seedTransportRoute(
      train,
      { train_number: 'ICE 1', platform: '4', seat: '22' },
      'train',
      days,
      DESKTOP
    );
    expect(route.fromPick).toEqual({});
    expect(route.toPick).toEqual({});
    expect(route.trainWaypoints![0]).toMatchObject({ depDayId: 2, train_number: 'ICE 1', platform: '4', seat: '22' });
    expect(route.trainWaypoints![0].location?.name).toBe('from-0');
    expect(route.trainWaypoints![1]).toMatchObject({ arrDayId: 2, arrTime: '11:00' });

    const legacy = { ...train, endpoints: [] };
    const [dep, arr] = seedTransportRoute(legacy, { train_number: 'RE' }, 'train', days, DESKTOP).trainWaypoints!;
    expect(dep).toMatchObject({ location: null, depDayId: 2, train_number: 'RE' });
    expect(arr).toMatchObject({ location: null, arrDayId: 2 });
  });

  it('FE-PLANNER-TRANSPORTEP-010: a car reads its stops in order; another type keeps none; the rest is reset', () => {
    const car = buildReservation({
      type: 'car',
      endpoints: [ep('from', 0), ep('stop', 2, { local_time: '14:00' }), ep('stop', 1), ep('to', 3)],
    });
    const desktop = seedTransportRoute(car, {}, 'car', days, DESKTOP);
    expect(desktop.fromPick?.location?.name).toBe('from-0');
    expect(desktop.toPick?.location?.name).toBe('to-3');
    expect(desktop.carStops).toEqual([
      { location: { name: 'stop-1', lat: 11, lng: 21, address: null }, time: '' },
      { location: { name: 'stop-2', lat: 12, lng: 22, address: null }, time: '14:00' },
    ]);
    expect(desktop.waypoints).toEqual([emptyWaypoint(), emptyWaypoint()]);
    expect(desktop.trainWaypoints).toEqual([emptyStationWaypoint(), emptyStationWaypoint()]);

    const phone = seedTransportRoute(car, {}, 'car', days, PHONE);
    expect(phone.waypoints).toEqual([emptyWaypoint(), emptyWaypoint()]);
    expect(phone.trainWaypoints).toEqual([emptyStationWaypoint(), emptyStationWaypoint()]);

    const bus = seedTransportRoute({ ...car, type: 'bus', endpoints: [] }, {}, 'bus', days, DESKTOP);
    expect(bus).toEqual({
      fromPick: { location: undefined },
      toPick: { location: undefined },
      waypoints: [emptyWaypoint(), emptyWaypoint()],
      trainWaypoints: [emptyStationWaypoint(), emptyStationWaypoint()],
      carStops: [],
    });
  });

  it('FE-PLANNER-TRANSPORTEP-011: a new booking starts every row on the given day', () => {
    expect(blankTransportRoute(2)).toEqual({
      fromPick: {},
      toPick: {},
      waypoints: [emptyWaypoint(2), emptyWaypoint(2)],
      trainWaypoints: [emptyStationWaypoint(2), emptyStationWaypoint(2)],
      carStops: [],
    });
  });

  it('FE-PLANNER-TRANSPORTEP-012: the day options lead with a dash and badge each day with its date or number', () => {
    const t = (key: string, params?: Record<string, string | number>) => `${key}:${params?.n}`;
    const options = transportDayOptions(
      [d1, d3, buildDay({ id: 9, date: null, title: 'Spare', day_number: 4 })],
      t,
      'en-US'
    );
    expect(options[0]).toEqual({ value: '', label: '—' });
    expect(options[1]).toMatchObject({ value: 1, label: 'dayplan.dayN:1' });
    expect(options[1]).toHaveProperty('badge', expect.stringContaining('May'));
    expect(options[2]).toMatchObject({ value: 3, label: 'Coast' });
    expect(options[3]).toEqual({ value: 9, label: 'Spare', badge: 'dayplan.dayN:4' });
  });
});

describe('buildTransportPayload', () => {
  it('FE-PLANNER-TRANSPORTEP-013: a plain booking saves its own days, times and endpoints', () => {
    const payload = buildTransportPayload(
      draft({
        form: {
          ...EMPTY_TRANSPORT_FIELDS,
          title: 'Bus',
          type: 'bus',
          status: 'confirmed',
          start_day_id: 1,
          end_day_id: '',
          departure_time: '09:00',
          arrival_time: '12:00',
          confirmation_number: '',
          notes: '',
        },
        fromPick: { location: { name: 'A', lat: 1, lng: 2 } },
        toPick: { location: { name: 'B', lat: 3, lng: 4 } },
      }),
      days,
      DESKTOP_SAVE
    );
    expect(payload).toEqual({
      title: 'Bus',
      type: 'bus',
      status: 'confirmed',
      day_id: 1,
      end_day_id: null,
      reservation_time: '2026-05-01T09:00',
      reservation_end_time: '2026-05-01T12:00',
      location: null,
      confirmation_number: null,
      notes: null,
      url: null,
      metadata: {},
      endpoints: [
        endpointFromLocation({ name: 'A', lat: 1, lng: 2 }, 'from', 0, '2026-05-01', '09:00'),
        endpointFromLocation({ name: 'B', lat: 3, lng: 4 }, 'to', 1, '2026-05-01', '12:00'),
      ],
      needs_review: false,
    });
  });

  it('FE-PLANNER-TRANSPORTEP-014: the phone sends no url and an empty metadata as an empty object; a url is sent when given', () => {
    const phone = buildTransportPayload(draft(), days, PHONE_SAVE);
    expect(phone).not.toHaveProperty('url');
    expect(phone.metadata).toEqual({});
    expect(buildTransportPayload(draft(), days, { ...DESKTOP_SAVE, url: 'https://x.test' }).url).toBe('https://x.test');
  });

  it('FE-PLANNER-TRANSPORTEP-015: a flight with a stopover writes its legs and keeps the planner positions', () => {
    const reservation = buildReservation({
      type: 'flight',
      metadata: JSON.stringify({ legs: [{ day_positions: { 1: 0.5 } }, {}] }),
    });
    const waypoints = [
      {
        ...emptyWaypoint(1),
        airport: airport('MUC'),
        depTime: '08:00',
        airline: 'LH',
        flight_number: 'LH1',
        seat: '1A',
      },
      { ...emptyWaypoint(), airport: null },
      {
        ...emptyWaypoint(2),
        airport: airport('FRA'),
        arrTime: '09:00',
        depTime: '10:00',
        confirmation_number: 'SEG',
      },
      { ...emptyWaypoint(3), airport: airport('JFK'), arrTime: '14:00' },
    ];
    const payload = buildTransportPayload(
      draft({ form: { ...EMPTY_TRANSPORT_FIELDS, title: 'Fly', type: 'flight' }, waypoints }),
      days,
      { ...DESKTOP_SAVE, reservation }
    );
    expect(payload).toMatchObject({
      day_id: 1,
      end_day_id: 3,
      reservation_time: '2026-05-01T08:00',
      reservation_end_time: '2026-05-03T14:00',
    });
    expect(payload.metadata).toEqual({
      airline: 'LH',
      flight_number: 'LH1',
      departure_airport: 'MUC',
      departure_timezone: 'Europe/Berlin',
      arrival_airport: 'JFK',
      arrival_timezone: 'Europe/Berlin',
      legs: [
        {
          from: 'MUC',
          to: 'FRA',
          airline: 'LH',
          flight_number: 'LH1',
          seat: '1A',
          dep_day_id: 1,
          dep_time: '08:00',
          arr_day_id: 2,
          arr_time: '09:00',
          day_positions: { 1: 0.5 },
        },
        {
          from: 'FRA',
          to: 'JFK',
          confirmation_number: 'SEG',
          dep_day_id: 2,
          dep_time: '10:00',
          arr_day_id: 3,
          arr_time: '14:00',
        },
      ],
      seat: '1A',
    });
    expect(
      (payload.endpoints as { role: string; local_date: string | null }[]).map((e) => [e.role, e.local_date])
    ).toEqual([
      ['from', '2026-05-01'],
      ['stop', '2026-05-02'],
      ['to', '2026-05-03'],
    ]);
  });

  it('FE-PLANNER-TRANSPORTEP-016: a two-airport flight keeps the flat metadata with no legs', () => {
    const payload = buildTransportPayload(
      draft({
        form: { ...EMPTY_TRANSPORT_FIELDS, title: 'Fly', type: 'flight' },
        waypoints: [
          { ...emptyWaypoint(1), airport: airport('MUC') },
          { ...emptyWaypoint(1), airport: airport('BER') },
        ],
      }),
      days,
      DESKTOP_SAVE
    );
    expect(payload.metadata).not.toHaveProperty('legs');
    expect(payload.reservation_time).toBeNull();
  });

  it('FE-PLANNER-TRANSPORTEP-022: a flight without airports keeps its day, times and flight details on save (#3070)', () => {
    const payload = buildTransportPayload(
      draft({
        form: { ...EMPTY_TRANSPORT_FIELDS, title: 'Fly', type: 'flight', notes: 'only the notes changed' },
        waypoints: [
          { ...emptyWaypoint(1), depTime: '09:40', airline: 'Lufthansa', flight_number: 'LH 400', seat: '12A' },
          { ...emptyWaypoint(2), arrTime: '11:30' },
        ],
      }),
      days,
      DESKTOP_SAVE
    );
    expect(payload).toMatchObject({
      day_id: 1,
      end_day_id: 2,
      reservation_time: '2026-05-01T09:40',
      reservation_end_time: '2026-05-02T11:30',
      endpoints: [],
    });
    expect(payload.metadata).toEqual({ airline: 'Lufthansa', flight_number: 'LH 400', seat: '12A' });
  });

  it('FE-PLANNER-TRANSPORTEP-017: the desktop anchors a train on its raw rows, the phone on the picked stations', () => {
    const station = (name: string) => ({ name, lat: 1, lng: 1 });
    const trainWaypoints = [
      { ...emptyStationWaypoint(1), depTime: '07:00', train_number: 'RAW' },
      { ...emptyStationWaypoint(2), location: station('A'), depTime: '09:00', train_number: 'ICE' },
      { ...emptyStationWaypoint(3), location: station('B'), arrTime: '12:00' },
    ];
    const form = { ...EMPTY_TRANSPORT_FIELDS, title: 'Rail', type: 'train' as const };
    const desktop = buildTransportPayload(draft({ form, trainWaypoints }), days, DESKTOP_SAVE);
    expect(desktop).toMatchObject({ day_id: 1, end_day_id: 3, reservation_time: '2026-05-01T07:00' });
    expect(desktop.metadata).toEqual({ train_number: 'RAW' });
    const phone = buildTransportPayload(draft({ form, trainWaypoints }), days, PHONE_SAVE);
    expect(phone).toMatchObject({ day_id: 2, end_day_id: 3, reservation_time: '2026-05-02T09:00' });
    expect(phone.metadata).toEqual({ train_number: 'ICE' });
    // A train without a single picked station still keeps its day and time.
    const bare = [{ ...emptyStationWaypoint(1), depTime: '06:00' }, emptyStationWaypoint(1)];
    expect(buildTransportPayload(draft({ form, trainWaypoints: bare }), days, PHONE_SAVE)).toMatchObject({
      day_id: 1,
      reservation_time: '2026-05-01T06:00',
      endpoints: [],
    });
  });

  it('FE-PLANNER-TRANSPORTEP-018: a train with three stations writes legs and dates the last stop from the first', () => {
    const station = (name: string) => ({ name, lat: 1, lng: 1 });
    const trainWaypoints = [
      { ...emptyStationWaypoint(1), location: station('A'), depTime: '07:00', platform: '3' },
      { ...emptyStationWaypoint(''), location: station('B'), depTime: '08:00' },
      { ...emptyStationWaypoint(''), location: station('C'), arrTime: '09:00' },
    ];
    const payload = buildTransportPayload(
      draft({ form: { ...EMPTY_TRANSPORT_FIELDS, title: 'Rail', type: 'train' }, trainWaypoints }),
      days,
      DESKTOP_SAVE
    );
    expect((payload.metadata as { legs: unknown[] }).legs).toHaveLength(2);
    expect((payload.endpoints as { local_date: string | null }[]).map((e) => e.local_date)).toEqual([
      '2026-05-01',
      null,
      '2026-05-01',
    ]);
    expect(payload.reservation_end_time).toBe('2026-05-01T09:00');
  });

  it('FE-PLANNER-TRANSPORTEP-019: a car writes its picked stops between pick-up and return', () => {
    const payload = buildTransportPayload(
      draft({
        form: { ...EMPTY_TRANSPORT_FIELDS, title: 'Car', type: 'car', start_day_id: 2 },
        fromPick: { location: { name: 'Pick', lat: 1, lng: 1 } },
        toPick: { location: { name: 'Drop', lat: 2, lng: 2 } },
        carStops: [
          { location: { name: 'S1', lat: 5, lng: 5 }, time: '11:00' },
          { location: null, time: '12:00' },
          { location: { name: 'S2', lat: 6, lng: 6 }, time: '' },
        ],
      }),
      days,
      DESKTOP_SAVE
    );
    expect((payload.endpoints as ReservationEndpoint[]).map((e) => [e.role, e.sequence, e.name, e.local_time])).toEqual(
      [
        ['from', 0, 'Pick', null],
        ['stop', 1, 'S1', '11:00'],
        ['stop', 2, 'S2', null],
        ['to', 3, 'Drop', null],
      ]
    );
  });

  it('FE-PLANNER-TRANSPORTEP-040: a re-save keeps the airline code of a flight while its airline stays (#3463)', () => {
    const reservation = buildReservation({
      type: 'flight',
      metadata: { airline: 'LATAM Brasil', airline_code: 'TAM', flight_number: 'LA3001' } as unknown as string,
    });
    const wps = [
      { ...emptyWaypoint(1), airport: airport('GRU'), airline: 'LATAM Brasil', flight_number: 'LA3001' },
      { ...emptyWaypoint(1), airport: airport('SDU') },
    ];
    const save = (waypoints: typeof wps) =>
      buildTransportPayload(
        draft({ form: { ...EMPTY_TRANSPORT_FIELDS, title: 'LA3001', type: 'flight' }, waypoints }),
        days,
        { ...DESKTOP_SAVE, reservation }
      ).metadata as Record<string, unknown>;

    expect(save(wps).airline_code).toBe('TAM');
    // Another airline is not the one the code was stored for.
    expect(save([{ ...wps[0], airline: 'Lufthansa' }, wps[1]])).not.toHaveProperty('airline_code');
  });

  it('FE-PLANNER-TRANSPORTEP-041: a re-save keeps the airline code of every leg (#3463)', () => {
    const reservation = buildReservation({
      type: 'flight',
      metadata: {
        airline: 'LATAM Brasil',
        airline_code: 'TAM',
        legs: [
          { airline: 'LATAM Brasil', airline_code: 'TAM', flight_number: 'LA3001' },
          { airline: 'LATAM Chile', airline_code: 'LAN', flight_number: 'LA800' },
        ],
      } as unknown as string,
    });
    const payload = buildTransportPayload(
      draft({
        form: { ...EMPTY_TRANSPORT_FIELDS, title: 'Chain', type: 'flight' },
        waypoints: [
          { ...emptyWaypoint(1), airport: airport('SDU'), airline: 'LATAM Brasil', flight_number: 'LA3001' },
          { ...emptyWaypoint(1), airport: airport('GRU'), airline: 'LATAM Chile', flight_number: 'LA800' },
          { ...emptyWaypoint(1), airport: airport('SCL') },
        ],
      }),
      days,
      { ...DESKTOP_SAVE, reservation }
    );
    const metadata = payload.metadata as { airline_code?: string; legs: { airline_code?: string }[] };
    expect(metadata.airline_code).toBe('TAM');
    expect(metadata.legs.map((leg) => leg.airline_code)).toEqual(['TAM', 'LAN']);
  });

  it('FE-PLANNER-TRANSPORTEP-020: a transit itinerary and AirTrail ids survive a re-save while from and to stay put', () => {
    const reservation = buildReservation({
      type: 'bus',
      metadata: { transit: { legs: [1] }, airtrail_ids: [7] } as unknown as string,
      endpoints: [ep('from', 0), ep('stop', 1, { name: 'Change' }), ep('to', 2)],
    });
    const same = draft({
      form: { ...EMPTY_TRANSPORT_FIELDS, title: 'Bus', type: 'bus' },
      fromPick: { location: { name: 'from-0', lat: 10, lng: 20 } },
      toPick: { location: { name: 'to-2', lat: 12, lng: 22 } },
    });
    const kept = buildTransportPayload(same, days, { ...DESKTOP_SAVE, reservation });
    expect(kept.metadata).toEqual({ transit: { legs: [1] }, airtrail_ids: [7] });
    expect((kept.endpoints as ReservationEndpoint[]).map((e) => e.name)).toEqual(['from-0', 'Change', 'to-2']);

    const moved = buildTransportPayload({ ...same, toPick: { location: { name: 'Else', lat: 0, lng: 0 } } }, days, {
      ...DESKTOP_SAVE,
      reservation,
    });
    expect(moved.metadata).toEqual({ airtrail_ids: [7] });
    expect((moved.endpoints as ReservationEndpoint[]).map((e) => e.name)).toEqual(['from-0', 'Else']);
  });

  it('FE-PLANNER-TRANSPORTEP-021: a reviewed import with a price creates its cost, only on create and with the budget on', () => {
    const prefill = { title: 'Fly', metadata: { price: 120, priceCurrency: 'eur' } } as BookingReviewDraft;
    const opts = { ...DESKTOP_SAVE, prefill, budgetEnabled: true };
    expect(buildTransportPayload(draft(), days, opts).create_budget_entry).toEqual(
      expect.objectContaining({ total_price: 120, currency: 'EUR' })
    );
    expect(buildTransportPayload(draft(), days, { ...opts, budgetEnabled: false })).not.toHaveProperty(
      'create_budget_entry'
    );
    expect(buildTransportPayload(draft(), days, { ...opts, reservation: buildReservation() })).not.toHaveProperty(
      'create_budget_entry'
    );
  });
});

// A date the trip has no day for cannot be picked in the form: the booking sits on the
// nearest day, and a plain re-save must not rewrite its own date to that day (#3445).
describe('a booking dated outside the trip', () => {
  const nrtEp = (extra: Partial<ReservationEndpoint> = {}) =>
    ep('from', 0, {
      name: 'NRT Airport',
      code: 'NRT',
      lat: 1,
      lng: 2,
      local_date: '2026-05-03',
      local_time: '19:00',
      ...extra,
    });
  const sydEp = (extra: Partial<ReservationEndpoint> = {}) =>
    ep('to', 1, {
      name: 'SYD Airport',
      code: 'SYD',
      lat: 1,
      lng: 2,
      local_date: '2026-05-04',
      local_time: '07:00',
      ...extra,
    });

  /** Seeds the form from the booking exactly as a shell does, then saves it untouched. */
  function resave(src: Reservation, seedOpts: RouteSeedOptions, saveOpts: TransportPayloadOptions) {
    const meta = readTransportMeta(src);
    const type = transportTypeOf(src.type, 'transport_other');
    const form = { ...transportFieldsFrom(src, days, type), notes: 'changed' };
    return buildTransportPayload({ form, ...seedTransportRoute(src, meta, type, days, seedOpts) }, days, saveOpts);
  }

  const overnight = (extra: Partial<Reservation> = {}) =>
    buildReservation({
      type: 'flight',
      day_id: 3,
      // The server clamps a landing after the last day onto that day.
      end_day_id: 3,
      reservation_time: '2026-05-03T19:00',
      reservation_end_time: '2026-05-04T07:00',
      metadata: { airline: 'QF', flight_number: 'QF22' } as unknown as string,
      endpoints: [nrtEp(), sydEp()],
      ...extra,
    });

  it('FE-PLANNER-TRANSPORTEP-023: an edited overnight flight landing after the last day keeps its arrival date', () => {
    for (const [seedOpts, saveOpts] of [
      [DESKTOP, DESKTOP_SAVE],
      [PHONE, PHONE_SAVE],
    ] as const) {
      const reservation = overnight();
      const payload = resave(reservation, seedOpts, { ...saveOpts, reservation });
      expect(payload.day_id).toBe(3);
      expect(payload.end_day_id).toBe(3);
      expect(payload.reservation_time).toBe('2026-05-03T19:00');
      expect(payload.reservation_end_time).toBe('2026-05-04T07:00');
      const eps = payload.endpoints as ReservationEndpoint[];
      expect(eps.map((e) => [e.code, e.local_date, e.local_time])).toEqual([
        ['NRT', '2026-05-03', '19:00'],
        ['SYD', '2026-05-04', '07:00'],
      ]);
    }
  });

  it('FE-PLANNER-TRANSPORTEP-024: an imported overnight flight keeps the arrival date the mail names', () => {
    const prefill = {
      title: 'QF22',
      type: 'flight',
      reservation_time: '2026-05-03T19:00',
      reservation_end_time: '2026-05-04T07:00',
      metadata: { airline: 'QF', flight_number: 'QF22' },
      endpoints: [nrtEp(), sydEp()],
    } as BookingReviewDraft;
    const src = prefill as unknown as Reservation;
    const payload = resave(src, { ...DESKTOP, isEdit: false }, { ...DESKTOP_SAVE, prefill });
    expect(payload.reservation_end_time).toBe('2026-05-04T07:00');
    expect((payload.endpoints as ReservationEndpoint[])[1].local_date).toBe('2026-05-04');
  });

  it('FE-PLANNER-TRANSPORTEP-025: a departure before the first day and an overnight train or bus keep their dates', () => {
    const early = overnight({
      day_id: 1,
      end_day_id: 1,
      reservation_time: '2026-04-30T23:00',
      reservation_end_time: '2026-05-01T06:00',
      endpoints: [
        nrtEp({ local_date: '2026-04-30', local_time: '23:00' }),
        sydEp({ local_date: '2026-05-01', local_time: '06:00' }),
      ],
    });
    const earlyPayload = resave(early, DESKTOP, { ...DESKTOP_SAVE, reservation: early });
    expect(earlyPayload.reservation_time).toBe('2026-04-30T23:00');
    expect(earlyPayload.reservation_end_time).toBe('2026-05-01T06:00');
    expect((earlyPayload.endpoints as ReservationEndpoint[]).map((e) => e.local_date)).toEqual([
      '2026-04-30',
      '2026-05-01',
    ]);

    for (const type of ['train', 'bus', 'car'] as const) {
      const reservation = overnight({ type, metadata: null as unknown as string });
      for (const [seedOpts, saveOpts] of [
        [DESKTOP, DESKTOP_SAVE],
        [PHONE, PHONE_SAVE],
      ] as const) {
        const payload = resave(reservation, seedOpts, { ...saveOpts, reservation });
        expect(payload.reservation_end_time, type).toBe('2026-05-04T07:00');
        const eps = payload.endpoints as ReservationEndpoint[];
        expect(eps.find((e) => e.role === 'to')?.local_date, type).toBe('2026-05-04');
      }
    }
  });

  it('FE-PLANNER-TRANSPORTEP-037: a departure before the trip without any arrival keeps its date, imported or saved', () => {
    const shells = [
      [DESKTOP, DESKTOP_SAVE],
      [PHONE, PHONE_SAVE],
    ] as const;
    for (const type of ['flight', 'train', 'bus', 'car', 'taxi'] as const) {
      const src = overnight({
        type,
        day_id: null,
        end_day_id: null,
        reservation_time: '2026-04-30T23:00',
        reservation_end_time: null,
        endpoints: [
          nrtEp({ local_date: '2026-04-30', local_time: '23:00' }),
          sydEp({ local_date: null, local_time: null }),
        ],
      });
      for (const [seedOpts, saveOpts] of shells) {
        const imported = resave(
          src,
          { ...seedOpts, isEdit: false },
          { ...saveOpts, prefill: src as unknown as BookingReviewDraft }
        );
        const edited = resave(src, seedOpts, { ...saveOpts, reservation: src });
        for (const payload of [imported, edited]) {
          expect(payload.reservation_time, type).toBe('2026-04-30T23:00');
          expect((payload.endpoints as ReservationEndpoint[])[0].local_date, type).toBe('2026-04-30');
        }
      }
    }
  });

  it('FE-PLANNER-TRANSPORTEP-026: picking another day for the arrival still moves it there', () => {
    const reservation = overnight();
    const meta = readTransportMeta(reservation);
    const route = seedTransportRoute(reservation, meta, 'flight', days, DESKTOP);
    route.waypoints[1] = { ...route.waypoints[1], arrDayId: 2 };
    const payload = buildTransportPayload({ form: transportFieldsFrom(reservation, days, 'flight'), ...route }, days, {
      ...DESKTOP_SAVE,
      reservation,
    });
    expect(payload.end_day_id).toBe(2);
    expect(payload.reservation_end_time).toBe('2026-05-02T07:00');
    expect((payload.endpoints as ReservationEndpoint[])[1].local_date).toBe('2026-05-02');
  });

  it('FE-PLANNER-TRANSPORTEP-027: a date left weeks away by a moved trip gives way to the day the form shows', () => {
    // The trip moved from March to May and kept its bookings, so the flight still names March.
    const flight = overnight({
      day_id: 2,
      end_day_id: 2,
      reservation_time: '2026-03-02T10:00',
      reservation_end_time: '2026-03-02T12:00',
      endpoints: [nrtEp({ local_date: '2026-03-02' }), sydEp({ local_date: '2026-03-02' })],
    });
    for (const type of ['flight', 'train', 'bus', 'car'] as const) {
      const reservation = { ...flight, type };
      for (const [seedOpts, saveOpts] of [
        [DESKTOP, DESKTOP_SAVE],
        [PHONE, PHONE_SAVE],
      ] as const) {
        const payload = resave(reservation, seedOpts, { ...saveOpts, reservation });
        expect(String(payload.reservation_time), type).toMatch(/^2026-05-02T/);
        expect(String(payload.reservation_end_time), type).toMatch(/^2026-05-02T/);
        const dates = (payload.endpoints as ReservationEndpoint[]).map((e) => e.local_date);
        expect(dates, type).toEqual(['2026-05-02', '2026-05-02']);
      }
    }
  });

  it('FE-PLANNER-TRANSPORTEP-028: a booking that starts in the trip keeps its end however far behind it lies', () => {
    for (const date of ['2026-05-05', '2026-05-12']) {
      const reservation = overnight({
        type: 'car',
        reservation_end_time: `${date}T07:00`,
        endpoints: [nrtEp(), sydEp({ local_date: date })],
      });
      const payload = resave(reservation, DESKTOP, { ...DESKTOP_SAVE, reservation });
      expect(payload.reservation_end_time).toBe(`${date}T07:00`);
      expect((payload.endpoints as ReservationEndpoint[])[1].local_date).toBe(date);
    }
  });

  it('FE-PLANNER-TRANSPORTEP-031: an import keeps the dates the mail names, far outside the trip too', () => {
    const prefill = {
      title: 'QF22',
      type: 'flight',
      reservation_time: '2026-05-10T19:00',
      reservation_end_time: '2026-05-11T07:00',
      metadata: { airline: 'QF', flight_number: 'QF22' },
      endpoints: [nrtEp({ local_date: '2026-05-10' }), sydEp({ local_date: '2026-05-11' })],
    } as BookingReviewDraft;
    const src = prefill as unknown as Reservation;
    const payload = resave(src, { ...DESKTOP, isEdit: false }, { ...DESKTOP_SAVE, prefill });
    expect(payload.reservation_time).toBe('2026-05-10T19:00');
    expect(payload.reservation_end_time).toBe('2026-05-11T07:00');
  });

  it('FE-PLANNER-TRANSPORTEP-029: a booking straddling that limit moves as a whole, never landing before takeoff', () => {
    const reservation = overnight({
      day_id: 1,
      end_day_id: 1,
      reservation_time: '2026-04-28T19:00',
      reservation_end_time: '2026-04-29T21:00',
      endpoints: [nrtEp({ local_date: '2026-04-28' }), sydEp({ local_date: '2026-04-29', local_time: '21:00' })],
    });
    const payload = resave(reservation, DESKTOP, { ...DESKTOP_SAVE, reservation });
    expect(payload.reservation_time).toBe('2026-05-01T19:00');
    expect(payload.reservation_end_time).toBe('2026-05-01T21:00');
    expect((payload.endpoints as ReservationEndpoint[]).map((e) => e.local_date)).toEqual(['2026-05-01', '2026-05-01']);
  });

  describe('with one end moved to another day', () => {
    type Ends = Partial<Record<'depDayId' | 'arrDayId', number> & Record<'depTime' | 'arrTime', string>>;

    /** Opens the booking in the form, changes its two ends and saves: its dates as [departure, arrival, endpoints]. */
    function reschedule(src: Reservation, ends: Ends, onPhone = false) {
      const type = transportTypeOf(src.type, 'transport_other');
      const form = transportFieldsFrom(src, days, type);
      const route = seedTransportRoute(src, readTransportMeta(src), type, days, onPhone ? PHONE : DESKTOP);
      if (ends.depDayId) form.start_day_id = ends.depDayId;
      if (ends.arrDayId) form.end_day_id = ends.arrDayId;
      if (ends.depTime) form.departure_time = ends.depTime;
      if (ends.arrTime) form.arrival_time = ends.arrTime;
      const { depDayId, depTime, arrDayId, arrTime } = ends;
      for (const rows of [route.waypoints, route.trainWaypoints]) {
        if (!rows?.length) continue;
        Object.assign(rows[0], depDayId && { depDayId }, depTime && { depTime });
        Object.assign(rows[rows.length - 1], arrDayId && { arrDayId }, arrTime && { arrTime });
      }
      const saveOpts = { ...(onPhone ? PHONE_SAVE : DESKTOP_SAVE), reservation: src };
      const payload = buildTransportPayload({ form, ...route }, days, saveOpts);
      const eps = payload.endpoints as ReservationEndpoint[];
      return [payload.reservation_time, payload.reservation_end_time, eps.map((e) => e.local_date)];
    }

    it('FE-PLANNER-TRANSPORTEP-032: moving the departure earlier saves the arrival on the day the form shows', () => {
      for (const type of ['flight', 'train', 'bus', 'car'] as const) {
        for (const onPhone of [false, true]) {
          expect(reschedule(overnight({ type }), { depDayId: 2 }, onPhone), type).toEqual([
            '2026-05-02T19:00',
            '2026-05-03T07:00',
            ['2026-05-02', '2026-05-03'],
          ]);
        }
      }
    });

    it('FE-PLANNER-TRANSPORTEP-033: moving the arrival later saves the departure on the day the form shows', () => {
      const early = overnight({
        day_id: 1,
        end_day_id: 1,
        reservation_time: '2026-04-30T23:00',
        reservation_end_time: '2026-05-01T06:00',
        endpoints: [
          nrtEp({ local_date: '2026-04-30', local_time: '23:00' }),
          sydEp({ local_date: '2026-05-01', local_time: '06:00' }),
        ],
      });
      expect(reschedule(early, { arrDayId: 2 })).toEqual([
        '2026-05-01T23:00',
        '2026-05-02T06:00',
        ['2026-05-01', '2026-05-02'],
      ]);
    });

    it('FE-PLANNER-TRANSPORTEP-038: a return moved onto the pick-up day counts as moved without saved days', () => {
      const car = overnight({
        type: 'car',
        day_id: null,
        end_day_id: null,
        reservation_time: '2026-04-30T09:00',
        reservation_end_time: '2026-05-03T18:00',
        endpoints: [
          nrtEp({ local_date: '2026-04-30', local_time: '09:00' }),
          sydEp({ local_date: '2026-05-03', local_time: '18:00' }),
        ],
      });
      expect(reschedule(car, { arrDayId: 1 })).toEqual([
        '2026-05-01T09:00',
        '2026-05-01T18:00',
        ['2026-05-01', '2026-05-01'],
      ]);
    });

    it('FE-PLANNER-TRANSPORTEP-034: a date the shown day would put before the departure stays', () => {
      const saved = overnight({
        day_id: 2,
        reservation_time: '2026-05-02T19:00',
        endpoints: [nrtEp({ local_date: '2026-05-02' }), sydEp()],
      });
      expect(reschedule(saved, { depDayId: 3 })).toEqual([
        '2026-05-03T19:00',
        '2026-05-04T07:00',
        ['2026-05-03', '2026-05-04'],
      ]);
    });

    it('FE-PLANNER-TRANSPORTEP-035: new times alone move no end, with or without a saved arrival day', () => {
      for (const end_day_id of [3, null]) {
        expect(reschedule(overnight({ end_day_id }), { depTime: '20:30', arrTime: '08:15' })).toEqual([
          '2026-05-03T20:30',
          '2026-05-04T08:15',
          ['2026-05-03', '2026-05-04'],
        ]);
      }
    });

    it('FE-PLANNER-TRANSPORTEP-036: a flight with a stopover is measured by the days of its legs', () => {
      const legs = [
        { from: 'NRT', to: 'SIN', dep_day_id: 3, dep_time: '19:00', arr_day_id: 3, arr_time: '23:00' },
        { from: 'SIN', to: 'SYD', dep_day_id: 3, dep_time: '23:50', arr_day_id: 3, arr_time: '07:00' },
      ];
      const stop = ep('stop', 1, { code: 'SIN' });
      const flight = overnight({
        metadata: { legs } as unknown as string,
        endpoints: [nrtEp(), stop, sydEp({ sequence: 2 })],
      });
      expect(reschedule(flight, {})[1]).toBe('2026-05-04T07:00');
      expect(reschedule(flight, { depDayId: 2 })[1]).toBe('2026-05-03T07:00');
    });
  });

  it('FE-PLANNER-TRANSPORTEP-030: without dated days there is no other date to take, so the saved one stays', () => {
    const undated = [buildDay({ id: 1, date: null as unknown as string, day_number: 1 })];
    const reservation = overnight({ day_id: 1, end_day_id: 1 });
    const route = seedTransportRoute(reservation, readTransportMeta(reservation), 'flight', undated, DESKTOP);
    const form = transportFieldsFrom(reservation, undated, 'flight');
    const payload = buildTransportPayload({ form, ...route }, undated, { ...DESKTOP_SAVE, reservation });
    expect(payload.reservation_time).toBe('2026-05-03T19:00');
    expect(payload.reservation_end_time).toBe('2026-05-04T07:00');
  });
});
