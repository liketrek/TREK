/**
 * TripsService.copy and the route of a trip's days: a place left out of it
 * stays out in the copy, and so does the trip's default for new places.
 *
 * Real in-memory SQLite over the container: the service comes out of
 * TripsModule, and the rows are seeded and read through the ORM factories.
 */
import { DayAssignments } from '../../../src/db/entities/DayAssignments.entity';
import { Days } from '../../../src/db/entities/Days.entity';
import { Places } from '../../../src/db/entities/Places.entity';
import { Trips } from '../../../src/db/entities/Trips.entity';
import { TripsModule } from '../../../src/nest/trips/trips.module';
import { TripsService } from '../../../src/nest/trips/trips.service';
import { createSnapshotTestDb } from '../../helpers/db-mock';
import { findRow, findRows, insertRow, updateRows } from '../../helpers/factories/rows';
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

describe('copy: places left out of the route', () => {
  it('TRIP-SVC-2191: the copy keeps which places are on the route, and the default for new ones', async () => {
    const { user } = await makeUser(orm());
    const trip = await makeTrip(orm(), user.id, { title: 'Alps' });
    await updateRows(orm(), Trips, { id: trip.id }, { route_excluded_by_default: 1 });
    const day = Number(await insertRow(orm(), Days, { trip: trip.id, day_number: 1 }));
    const addStop = async (order_index: number, route_excluded: number) => {
      const place = Number(await insertRow(orm(), Places, { trip: trip.id, name: `Stop ${order_index}` }));
      await insertRow(orm(), DayAssignments, { day, place, order_index, route_excluded });
    };
    await addStop(0, 1);
    await addStop(1, 0);

    const newTripId = await svc.copy(trip.id, user.id);

    expect(await findRow(orm(), Trips, { id: newTripId })).toMatchObject({ route_excluded_by_default: 1 });
    const copied = await findRow(orm(), Days, { trip: newTripId });
    const visits = await findRows(orm(), DayAssignments, { day: copied?.id }, { order_index: 'asc' });
    expect(visits.map((visit) => visit.route_excluded)).toEqual([1, 0]);
  });
});
