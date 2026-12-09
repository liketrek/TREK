/**
 * A transport in the trip calendar departs in the zone of its first end and
 * arrives in the zone of its last (#1453, #3366), also when its clock lives on
 * the booking rather than on its endpoints, and when the only record of the two
 * zones is the metadata the transport form writes. The service comes out of the
 * container over a snapshot test db and is seeded through the ORM factories.
 */
import { CalendarModule } from '../../../src/nest/calendar/calendar.module';
import { CalendarService } from '../../../src/nest/calendar/calendar.service';
import { createSnapshotTestDb } from '../../helpers/db-mock';
import { makeReservation, makeReservationEndpoint } from '../../helpers/factories/reservations';
import { makeTrip } from '../../helpers/factories/trips';
import { makeUser } from '../../helpers/factories/users';
import { createTestModule, type TestModule } from '../../helpers/test-module';
import { createTestOrm, type TestOrm } from '../../helpers/test-orm';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;
let orm: TestOrm;

beforeAll(async () => {
  t = await createTestModule({ db, imports: [CalendarModule] });
  orm = await createTestOrm(db);
});

afterAll(async () => {
  await orm.close();
  await t.close();
  db.close();
});

const exportIcs = async (tripId: number) => (await t.get(CalendarService).exportICS(tripId)).ics.replace(/\r\n /g, '');

async function flightTrip() {
  const { user } = await makeUser(orm);
  return makeTrip(orm, user.id, { title: 'New York' });
}

describe('transport zones in the trip calendar (#3366)', () => {
  it('CAL-3366a: a flight timed only on the booking takes each side from its airport', async () => {
    const trip = await flightTrip();
    // The airports are known but carry no clock; the times live on the booking.
    // That branch knew no zone for a transport and floated both ends, so a
    // subscriber saw 09:55 to 14:55 in their own zone.
    const flight = await makeReservation(orm, trip.id, {
      title: 'AMS → JFK',
      reservation_time: '2025-06-02T09:55',
      reservation_end_time: '2025-06-02T14:55',
    });
    await makeReservationEndpoint(orm, flight.id, {
      name: 'Amsterdam',
      code: 'AMS',
      lat: 52.31,
      lng: 4.76,
      timezone: 'Europe/Amsterdam',
    });
    await makeReservationEndpoint(orm, flight.id, {
      role: 'to',
      sequence: 1,
      name: 'New York JFK',
      code: 'JFK',
      lat: 40.64,
      lng: -73.78,
    });

    const ics = await exportIcs(trip.id);

    expect(ics).toContain('DTSTART;TZID=Europe/Amsterdam:20250602T095500\r\n');
    expect(ics).toContain('DTEND;TZID=America/New_York:20250602T145500\r\n');
    expect(ics).not.toMatch(/DTEND:\d{8}T/);
  });

  it('CAL-3366b: a flight without airports takes its zones from the metadata the form wrote', async () => {
    const trip = await flightTrip();
    await makeReservation(orm, trip.id, {
      title: 'AMS → JFK',
      reservation_time: '2025-06-02T09:55',
      reservation_end_time: '2025-06-02T14:55',
      metadata: JSON.stringify({ departure_timezone: 'Europe/Amsterdam', arrival_timezone: 'America/New_York' }),
    });

    const ics = await exportIcs(trip.id);

    expect(ics).toContain('DTSTART;TZID=Europe/Amsterdam:20250602T095500\r\n');
    expect(ics).toContain('DTEND;TZID=America/New_York:20250602T145500\r\n');
  });

  it('CAL-3366c: a zone the metadata names wrongly leaves the time floating instead of breaking the feed', async () => {
    const trip = await flightTrip();
    await makeReservation(orm, trip.id, {
      title: 'Somewhere',
      reservation_time: '2025-06-02T09:55',
      metadata: JSON.stringify({ departure_timezone: 'Not/AZone' }),
    });

    const ics = await exportIcs(trip.id);

    expect(ics).toContain('DTSTART:20250602T095500\r\n');
    expect(ics).not.toContain('Not/AZone');
  });
});
