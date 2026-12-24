/**
 * Two members save different fields of one row at the same moment (#3504). On
 * Postgres another request can commit between the read a route answers its 404
 * with and the write that follows, so a field the request leaves out has to
 * keep what stands in the row by then, not what the route read.
 *
 * The other member's write runs right where it would slip in: after the read
 * of the route, or just before the transaction of the update gets the write
 * lock. Real in-memory SQLite over the container.
 */
import { DayAccommodations } from '../../../src/db/entities/DayAccommodations.entity';
import { DayNotes } from '../../../src/db/entities/DayNotes.entity';
import { Days } from '../../../src/db/entities/Days.entity';
import { Reservations } from '../../../src/db/entities/Reservations.entity';
import { Trips } from '../../../src/db/entities/Trips.entity';
import type { McpContext } from '../../../src/nest-mcp';
import { AccommodationsModule } from '../../../src/nest/accommodations/accommodations.module';
import { AccommodationsService } from '../../../src/nest/accommodations/accommodations.service';
import { BudgetModule } from '../../../src/nest/budget/budget.module';
import { BudgetService } from '../../../src/nest/budget/budget.service';
import { UnitOfWork } from '../../../src/nest/database/unit-of-work';
import { DayNotesController } from '../../../src/nest/day-notes/day-notes.controller';
import { DayNotesModule } from '../../../src/nest/day-notes/day-notes.module';
import { DayNotesService } from '../../../src/nest/day-notes/day-notes.service';
import { DaysController } from '../../../src/nest/days/days.controller';
import { DaysModule } from '../../../src/nest/days/days.module';
import { DaysService } from '../../../src/nest/days/days.service';
import { ReservationsMcp } from '../../../src/nest/reservations/reservations.mcp';
import { ReservationsModule } from '../../../src/nest/reservations/reservations.module';
import { ReservationsService } from '../../../src/nest/reservations/reservations.service';
import { TripsModule } from '../../../src/nest/trips/trips.module';
import { TripsService } from '../../../src/nest/trips/trips.service';
import type { User } from '../../../src/types';
import { createSnapshotTestDb } from '../../helpers/db-mock';
import { makePlace } from '../../helpers/factories/places';
import { deleteRows, findRow, insertRow, updateRows } from '../../helpers/factories/rows';
import { makeDay, makeTrip, readTripDays } from '../../helpers/factories/trips';
import { makeUser } from '../../helpers/factories/users';
import { createTestModule, type TestModule } from '../../helpers/test-module';
import { MikroORM } from '@mikro-orm/core';

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;
const orm = () => t.get(MikroORM);

beforeAll(async () => {
  t = await createTestModule({
    db,
    imports: [AccommodationsModule, BudgetModule, DayNotesModule, DaysModule, ReservationsModule, TripsModule],
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await t.close();
  db.close();
});

/** Runs `write` just before the next transaction opens, as a request that got the write lock first. */
function commitBeforeNextTransaction(write: () => Promise<unknown>): void {
  const uow = t.get(UnitOfWork);
  const transactional = uow.transactional.bind(uow);
  vi.spyOn(uow, 'transactional').mockImplementationOnce(async (fn) => {
    await write();
    return transactional(fn);
  });
}

/** An unsaved booking edit starts from what its route read. */
async function bookingOf(tripId: number, id: number) {
  const booking = await t.get(ReservationsService).getReservation(id, tripId);
  if (!booking) throw new Error('the booking was not written');
  return booking;
}

describe('partial updates next to a concurrent edit', () => {
  it('DAY-SVC-090: a new day title keeps the notes another member saved after the route read the day', async () => {
    const { user } = await makeUser(orm());
    const trip = await makeTrip(orm(), user.id);
    const day = await makeDay(orm(), trip.id, { notes: 'old notes' });
    const days = t.get(DaysService);
    const getDay = days.getDay.bind(days);
    vi.spyOn(days, 'getDay').mockImplementationOnce(async (id, tripId) => {
      const read = await getDay(id, tripId);
      await updateRows(orm(), Days, { id: day.id }, { notes: 'new notes' });
      return read;
    });

    const { day: answered } = await t
      .get(DaysController)
      .update(user as unknown as User, String(trip.id), String(day.id), { title: 'Arrival' });

    expect(answered).toMatchObject({ title: 'Arrival', notes: 'new notes' });
    expect(await findRow(orm(), Days, { id: day.id })).toMatchObject({ title: 'Arrival', notes: 'new notes' });
  });

  it('TRIP-SVC-100: a renamed trip keeps the description and the end date saved in the meantime', async () => {
    const { user } = await makeUser(orm());
    const trip = await makeTrip(orm(), user.id, {
      title: 'Alps',
      start_date: '2027-06-01',
      end_date: '2027-06-03',
    });
    const trips = t.get(TripsService);
    commitBeforeNextTransaction(() =>
      trips.updateTrip(trip.id, user.id, { description: 'By train', end_date: '2027-06-05' }, 'user'),
    );

    const { updatedTrip, changes } = await trips.update(trip.id, user.id, { title: 'Dolomites' }, 'user');

    expect(changes).toEqual({ title: 'Dolomites' });
    expect(updatedTrip).toMatchObject({ title: 'Dolomites', description: 'By train', end_date: '2027-06-05' });
    expect(await readTripDays(orm(), trip.id)).toHaveLength(5);
  });

  it('TRIP-SVC-101: a new start date is measured against the end date saved in the meantime', async () => {
    const { user } = await makeUser(orm());
    const trip = await makeTrip(orm(), user.id, { start_date: '2027-06-01', end_date: '2027-06-10' });
    const trips = t.get(TripsService);
    commitBeforeNextTransaction(() => trips.updateTrip(trip.id, user.id, { end_date: '2027-06-04' }, 'user'));

    await expect(trips.updateTrip(trip.id, user.id, { start_date: '2027-06-06' }, 'user')).rejects.toThrow(
      'End date must be after start date',
    );
    expect(await findRow(orm(), Trips, { id: trip.id })).toMatchObject({
      start_date: '2027-06-01',
      end_date: '2027-06-04',
    });
  });

  it('TRIP-SVC-102: a cover upload takes its turn behind an update of the trip that is under way', async () => {
    const { user } = await makeUser(orm());
    const trip = await makeTrip(orm(), user.id);
    const transactional = vi.spyOn(t.get(UnitOfWork), 'transactional');

    await t.get(TripsService).updateCoverImage(trip.id, '/uploads/covers/new.jpg');

    expect(transactional).toHaveBeenCalledTimes(1);
    expect(await findRow(orm(), Trips, { id: trip.id })).toMatchObject({ cover_image: '/uploads/covers/new.jpg' });
  });

  it('RESV-SVC-090: an edited booking keeps the notes and the type saved in the meantime', async () => {
    const { user } = await makeUser(orm());
    const trip = await makeTrip(orm(), user.id);
    const id = Number(
      await insertRow(orm(), Reservations, { trip: trip.id, title: 'Dinner', type: 'other', status: 'pending' }),
    );
    const seen = await bookingOf(trip.id, id);
    const bookings = t.get(ReservationsService);
    const other = () => updateRows(orm(), Reservations, { id }, { notes: 'Window table', type: 'restaurant' });

    commitBeforeNextTransaction(other);
    await bookings.updateWithCost(String(id), String(trip.id), { title: 'Late dinner' }, seen, undefined);
    expect(await findRow(orm(), Reservations, { id })).toMatchObject({
      title: 'Late dinner',
      notes: 'Window table',
      type: 'restaurant',
    });

    // The same row through update(), the write the AirTrail pull uses.
    commitBeforeNextTransaction(() => updateRows(orm(), Reservations, { id }, { notes: 'Garden table' }));
    await bookings.update(id, trip.id, { title: 'Early dinner' }, seen);
    expect(await findRow(orm(), Reservations, { id })).toMatchObject({ title: 'Early dinner', notes: 'Garden table' });
  });

  it('RESV-SVC-091: an edit of a booking deleted in the meantime is a 404 and leaves no stay behind', async () => {
    const { user } = await makeUser(orm());
    const trip = await makeTrip(orm(), user.id);
    const place = await makePlace(orm(), trip.id);
    const day = await makeDay(orm(), trip.id);
    const id = Number(await insertRow(orm(), Reservations, { trip: trip.id, title: 'Inn', type: 'hotel' }));
    const seen = await bookingOf(trip.id, id);
    commitBeforeNextTransaction(() => deleteRows(orm(), Reservations, { id }));

    await expect(
      t.get(ReservationsService).update(
        id,
        trip.id,
        {
          type: 'hotel',
          create_accommodation: { place_id: place.id, start_day_id: day.id, end_day_id: day.id },
        },
        seen,
      ),
    ).rejects.toMatchObject({ message: 'Reservation not found' });
    expect(await findRow(orm(), DayAccommodations, { trip: trip.id })).toBeNull();
  });

  it('DAYNOTE-SVC-090: a dragged note keeps the text another member saved after the route read it', async () => {
    const { user } = await makeUser(orm());
    const trip = await makeTrip(orm(), user.id);
    const day = await makeDay(orm(), trip.id);
    const notes = t.get(DayNotesService);
    const created = await notes.create(day.id, trip.id, 'Lunch');
    const id = Number(created?.id);
    const getNote = notes.getNote.bind(notes);
    vi.spyOn(notes, 'getNote').mockImplementationOnce(async (...ids) => {
      const read = await getNote(...ids);
      await updateRows(orm(), DayNotes, { id }, { text: 'Lunch at the harbour' });
      return read;
    });

    const { note } = await t
      .get(DayNotesController)
      .update(user as unknown as User, String(trip.id), String(day.id), String(id), { sort_order: 3 });

    expect(note).toMatchObject({ text: 'Lunch at the harbour', sort_order: 3 });
  });

  it('ACC-090: a new check-in keeps the check-out and the notes saved in the meantime, on the booking too', async () => {
    const { user } = await makeUser(orm());
    const trip = await makeTrip(orm(), user.id);
    const place = await makePlace(orm(), trip.id);
    const day = await makeDay(orm(), trip.id);
    const stays = t.get(AccommodationsService);
    const booked = await stays.createAccommodation(trip.id, {
      place_id: place.id,
      start_day_id: day.id,
      end_day_id: day.id,
      check_in: '14:00',
      check_out: '10:00',
    });
    const id = Number(booked.accommodation?.id);
    const writer = stays.restWriter(String(trip.id), user as unknown as User, undefined);
    commitBeforeNextTransaction(() =>
      stays.updateStay(trip.id, id, { check_out: '12:00', notes: 'Key at the bar' }, writer),
    );

    await stays.updateStay(trip.id, id, { check_in: '16:00' }, writer);

    expect(await findRow(orm(), DayAccommodations, { id })).toMatchObject({
      check_in: '16:00',
      check_out: '12:00',
      notes: 'Key at the bar',
    });
    const booking = await findRow(orm(), Reservations, { trip: trip.id });
    expect(JSON.parse(String(booking?.metadata))).toEqual({ check_in_time: '16:00', check_out_time: '12:00' });
  });

  it('ACC-091: an edit of a stay deleted in the meantime is a 404', async () => {
    const { user } = await makeUser(orm());
    const trip = await makeTrip(orm(), user.id);
    const place = await makePlace(orm(), trip.id);
    const day = await makeDay(orm(), trip.id);
    const stays = t.get(AccommodationsService);
    const booked = await stays.createAccommodation(trip.id, {
      place_id: place.id,
      start_day_id: day.id,
      end_day_id: day.id,
    });
    const id = Number(booked.accommodation?.id);
    commitBeforeNextTransaction(() => stays.deleteAccommodation(id));

    await expect(
      stays.updateStay(
        trip.id,
        id,
        { check_in: '16:00' },
        stays.restWriter(String(trip.id), user as unknown as User, undefined),
      ),
    ).rejects.toMatchObject({ message: 'Accommodation not found' });
  });

  it('BUDGET-SVC-090: the mirrored price waits for a booking edit that is under way and keeps its details', async () => {
    const { user } = await makeUser(orm());
    const trip = await makeTrip(orm(), user.id);
    const id = Number(
      await insertRow(orm(), Reservations, {
        trip: trip.id,
        title: 'Flight',
        type: 'flight',
        metadata: '{"seat":"1A"}',
      }),
    );
    const budget = t.get(BudgetService);
    const saveSeat = (metadata: string) => () => updateRows(orm(), Reservations, { id }, { metadata });
    const storedMetadata = async () =>
      JSON.parse(String((await findRow(orm(), Reservations, { id }))?.metadata)) as unknown;

    commitBeforeNextTransaction(saveSeat('{"seat":"2B"}'));
    await budget.syncReservationPrice(String(trip.id), id, 250, undefined);
    expect(await storedMetadata()).toEqual({ seat: '2B', price: '250' });

    // No expense is linked, so working the price out again takes it off the booking.
    commitBeforeNextTransaction(saveSeat('{"seat":"3C","price":"250"}'));
    await budget.resyncReservationPrice(trip.id, id);
    expect(await storedMetadata()).toEqual({ seat: '3C' });
  });

  it('MCP: link_hotel_accommodation keeps the status saved in the meantime', async () => {
    const { user } = await makeUser(orm());
    const trip = await makeTrip(orm(), user.id);
    const place = await makePlace(orm(), trip.id);
    const day = await makeDay(orm(), trip.id);
    const id = Number(
      await insertRow(orm(), Reservations, { trip: trip.id, title: 'Inn', type: 'hotel', status: 'pending' }),
    );
    commitBeforeNextTransaction(() => updateRows(orm(), Reservations, { id }, { status: 'confirmed' }));

    await t
      .get(ReservationsMcp)
      .linkHotelAccommodation(
        { tripId: trip.id, reservationId: id, place_id: place.id, start_day_id: day.id, end_day_id: day.id },
        { userId: user.id } as McpContext,
      );

    const booking = await findRow(orm(), Reservations, { id });
    expect(booking?.status).toBe('confirmed');
    expect(booking?.accommodation_id).not.toBeNull();
  });
});
