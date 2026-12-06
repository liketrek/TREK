/**
 * AtlasFlightsService: the Atlas flight map read through the user's own flight
 * endpoints, and the folding rules of aggregateFlights the older
 * atlas-flights.test.ts leaves open (airports without a code, endpoints without
 * coordinates, dates on either end of a leg, the order of routes and airports).
 */
import { ReservationEndpoints } from '../../../src/db/entities/ReservationEndpoints.entity';
import { AtlasFlightsService, aggregateFlights, greatCircleKm } from '../../../src/nest/atlas/atlas-flights.service';
import { createSnapshotTestDb } from '../../helpers/db-mock';
import { createTestModule, type TestModule } from '../../helpers/test-module';
import { getRepositoryToken } from '@mikro-orm/nestjs';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

type Row = Parameters<typeof aggregateFlights>[0][number];

const FRA = { code: 'FRA', name: 'Frankfurt', lat: 50.033, lng: 8.57 };
const JFK = { code: 'JFK', name: 'New York JFK', lat: 40.641, lng: -73.778 };
const LHR = { code: 'LHR', name: 'London Heathrow', lat: 51.47, lng: -0.4543 };

const row = (
  reservation_id: number,
  at: Omit<Row, 'reservation_id' | 'local_date'>,
  local_date: string | null = null,
) => ({
  reservation_id,
  ...at,
  local_date,
});

function endpoint(
  reservation: number,
  at: typeof FRA,
  sequence: number,
  localDate: string | null,
  status = 'confirmed',
  time: string | null = null,
  zone: string | null = null,
) {
  return { ...row(reservation, at, localDate), sequence, status, local_time: time, timezone: zone };
}

const db = createSnapshotTestDb();
let t: TestModule;
let service: AtlasFlightsService;
const endpoints = {
  listOwnedFlightRoutesForUser: vi.fn(async () => [endpoint(1, FRA, 0, '2024-05-01'), endpoint(1, JFK, 1, null)]),
};

beforeAll(async () => {
  t = await createTestModule({
    db,
    imports: [],
    providers: [AtlasFlightsService, { provide: getRepositoryToken(ReservationEndpoints), useValue: endpoints }],
  });
  service = t.get(AtlasFlightsService);
});

afterAll(async () => {
  await t.close();
  db.close();
});

describe('AtlasFlightsService', () => {
  it('counts only elapsed and confirmed legs, using the destination time zone on the day of arrival', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-03-08T11:00:00Z'));
    endpoints.listOwnedFlightRoutesForUser.mockResolvedValueOnce([
      endpoint(1, FRA, 0, '2025-01-03'),
      endpoint(1, JFK, 1, null),
      endpoint(2, FRA, 0, '2025-01-03', 'pending'),
      endpoint(2, JFK, 1, '2025-01-03', 'pending'),
      endpoint(3, FRA, 0, '2026-03-08'),
      endpoint(3, JFK, 1, '2026-03-08', 'confirmed', '10:30', 'America/New_York'),
      endpoint(4, LHR, 0, '2026-03-08'),
      endpoint(4, FRA, 1, '2026-03-08', 'confirmed', '11:30', 'Europe/Berlin'),
      endpoint(5, FRA, 0, '2026-03-09'),
      endpoint(5, LHR, 1, '2026-03-09'),
      endpoint(6, LHR, 0, null),
      endpoint(6, JFK, 1, null),
    ]);
    try {
      const map = await service.flights(9);
      expect(map.routes.map(({ a, b, count }) => [a.code, b.code, count])).toEqual([
        ['FRA', 'JFK', 1],
        ['FRA', 'LHR', 1],
      ]);
      expect(map.totals).toMatchObject({ flights: 2, airports: 3 });
    } finally {
      now.mockRestore();
    }
  });

  it("ATLAS2-REST-020: reads the user's own flight endpoints and folds them into the map", async () => {
    const map = await service.flights(9);
    expect(endpoints.listOwnedFlightRoutesForUser).toHaveBeenCalledWith(9);
    expect(map.routes).toHaveLength(1);
    expect(map.routes[0]).toMatchObject({
      a: { code: 'FRA' },
      b: { code: 'JFK' },
      count: 1,
      firstDate: '2024-05-01',
      lastDate: '2024-05-01',
      km: Math.round(greatCircleKm(FRA, JFK)),
    });
    expect(map.totals).toEqual({
      flights: 1,
      km: Math.round(greatCircleKm(FRA, JFK)),
      airports: 2,
      longestKm: Math.round(greatCircleKm(FRA, JFK)),
    });
  });
});

describe('aggregateFlights', () => {
  it('ATLAS2-REST-021: nothing to fold is an empty map', () => {
    expect(aggregateFlights([])).toEqual({
      routes: [],
      airports: [],
      totals: { flights: 0, km: 0, airports: 0, longestKm: 0 },
    });
  });

  it('ATLAS2-REST-022: an airport without a code is known by its rounded position, the same spot twice is one airport', () => {
    const field = { code: null, name: 'Airstrip', lat: 47.123, lng: 11.456 };
    const sameField = { code: null, name: 'Airstrip (again)', lat: 47.1249, lng: 11.4551 };
    const r = aggregateFlights([row(1, FRA), row(1, field), row(2, sameField), row(2, FRA)]);
    expect(r.routes).toHaveLength(1);
    expect(r.routes[0].count).toBe(2);
    expect(r.airports).toHaveLength(2);
    expect(r.airports.find((a) => a.code === null)).toMatchObject({ name: 'Airstrip', count: 2 });
    // A lowercase code is the same airport as its uppercase spelling.
    const lower = aggregateFlights([row(3, { ...FRA, code: 'fra' }), row(3, JFK), row(4, JFK), row(4, FRA)]);
    expect(lower.routes).toHaveLength(1);
    expect(lower.airports).toHaveLength(2);
  });

  it('ATLAS2-REST-023: skips a leg with an endpoint that has no coordinates', () => {
    const nowhere = { code: 'XXX', name: 'Unknown', lat: Number.NaN, lng: Number.NaN };
    expect(aggregateFlights([row(1, FRA), row(1, nowhere)]).totals.flights).toBe(0);
    expect(aggregateFlights([row(1, nowhere), row(1, FRA)]).totals.flights).toBe(0);
  });

  it('ATLAS2-REST-024: a leg dated only on its arrival takes that date, an undated leg leaves the dates as they are', () => {
    const r = aggregateFlights([
      row(1, FRA, null),
      row(1, LHR, '2021-07-04'),
      row(2, LHR, null),
      row(2, FRA, null),
      row(3, FRA, '2020-01-01'),
      row(3, LHR, null),
    ]);
    expect(r.routes).toHaveLength(1);
    expect(r.routes[0]).toMatchObject({ count: 3, firstDate: '2020-01-01', lastDate: '2021-07-04' });
  });

  it('ATLAS2-REST-025: an undated first leg takes the first date a later leg brings', () => {
    const r = aggregateFlights([row(1, FRA), row(1, LHR), row(2, LHR, '2022-02-02'), row(2, FRA)]);
    expect(r.routes[0]).toMatchObject({ firstDate: '2022-02-02', lastDate: '2022-02-02', count: 2 });
  });

  it('ATLAS2-REST-026: routes and airports come busiest first, the totals sum every leg', () => {
    const r = aggregateFlights([
      row(1, FRA),
      row(1, LHR),
      row(2, FRA),
      row(2, JFK),
      row(3, JFK),
      row(3, FRA),
      row(4, FRA),
      row(4, JFK),
    ]);
    expect(r.routes.map((x) => `${x.a.code}-${x.b.code}:${x.count}`)).toEqual(['FRA-JFK:3', 'FRA-LHR:1']);
    expect(r.airports.map((a) => `${a.code}:${a.count}`)).toEqual(['FRA:4', 'JFK:3', 'LHR:1']);
    expect(r.totals.flights).toBe(4);
    expect(r.totals.airports).toBe(3);
    expect(r.totals.km).toBe(Math.round(3 * greatCircleKm(FRA, JFK) + greatCircleKm(FRA, LHR)));
  });
});
