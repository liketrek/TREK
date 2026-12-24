/**
 * TripsService.copy and the stays of a trip: one booked without a place comes
 * along like any other, and its booking stays linked to it (#3495).
 *
 * Real in-memory SQLite over the container: the service comes out of
 * TripsModule, and the rows are seeded and read through the ORM factories.
 */
import { DayAccommodations } from '../../../src/db/entities/DayAccommodations.entity';
import { Days } from '../../../src/db/entities/Days.entity';
import { Reservations } from '../../../src/db/entities/Reservations.entity';
import { legacyBoundIntegerText } from '../../../src/nest/common/row-id';
import { TripsModule } from '../../../src/nest/trips/trips.module';
import { TripsService } from '../../../src/nest/trips/trips.service';
import { createSnapshotTestDb } from '../../helpers/db-mock';
import { findRow, insertRow } from '../../helpers/factories/rows';
import { makeTrip } from '../../helpers/factories/trips';
import { makeUser } from '../../helpers/factories/users';
import { createTestModule, type TestModule } from '../../helpers/test-module';
import { MikroORM } from '@mikro-orm/core';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;
let svc: TripsService;
const orm = () => t.get(MikroORM);

beforeAll(async () => {
  t = await createTestModule({ db, imports: [TripsModule] });
  svc = t.get(TripsService);
});

afterAll(async () => {
  await t.close();
  db.close();
});

describe('copy: a stay without a place', () => {
  it('TRIP-SVC-098: the stay is copied without one and its booking keeps the link', async () => {
    const { user } = await makeUser(orm());
    const trip = await makeTrip(orm(), user.id, { title: 'Porto' });
    const first = Number(await insertRow(orm(), Days, { trip: trip.id, day_number: 1 }));
    const last = Number(await insertRow(orm(), Days, { trip: trip.id, day_number: 2 }));
    const stay = Number(
      await insertRow(orm(), DayAccommodations, {
        trip: trip.id,
        place: null,
        startDay: first,
        endDay: last,
        check_in: '15:00',
        confirmation: 'ABC123',
      }),
    );
    await insertRow(orm(), Reservations, {
      trip: trip.id,
      title: 'Guest house',
      type: 'hotel',
      accommodation_id: legacyBoundIntegerText(stay),
    });

    const newTripId = await svc.copy(trip.id, user.id);

    const copied = await findRow(orm(), DayAccommodations, { trip: newTripId });
    expect(copied).toMatchObject({ place_id: null, check_in: '15:00', confirmation: 'ABC123' });
    expect([first, last]).not.toContain(copied?.start_day_id);
    const booking = await findRow(orm(), Reservations, { trip: newTripId });
    expect(Number(booking?.accommodation_id)).toBe(copied?.id);
  });
});
