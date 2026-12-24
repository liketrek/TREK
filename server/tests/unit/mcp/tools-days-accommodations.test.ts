/**
 * Unit tests for MCP day and accommodation tools:
 * create_day, delete_day,
 * create_accommodation, create_place_accommodation, update_accommodation,
 * delete_accommodation — plus the trek://trips/{tripId}/accommodations
 * resource (moved from resources.test.ts when the legacy registrar was
 * ported to the DI-discovered DaysMcp).
 */
import { AppSettings } from '../../../src/db/entities/AppSettings.entity';
import { DayAccommodations } from '../../../src/db/entities/DayAccommodations.entity';
import { DayAssignments } from '../../../src/db/entities/DayAssignments.entity';
import { Days } from '../../../src/db/entities/Days.entity';
import { Places } from '../../../src/db/entities/Places.entity';
import { Reservations } from '../../../src/db/entities/Reservations.entity';
import { Trips } from '../../../src/db/entities/Trips.entity';
import { legacyBoundIntegerText } from '../../../src/nest/common/row-id';
import { DayRemovalService } from '../../../src/nest/days/day-removal.service';
import { invalidatePermissionsCache } from '../../../src/nest/permissions/permissions-cache';
import { makeDayAccommodation } from '../../helpers/factories/itinerary';
import { makePlace } from '../../helpers/factories/places';
import { makeReservation } from '../../helpers/factories/reservations';
import { countRows, deleteRows, findRow, findRows } from '../../helpers/factories/rows';
import { setAppSetting } from '../../helpers/factories/settings';
import { addTripMember, makeDay, makeTrip } from '../../helpers/factories/trips';
import { makeUser } from '../../helpers/factories/users';
import { FakeRealtimeService } from '../../helpers/fake-realtime';
import { createMcpHarness, parseToolResult, parseResourceResult, type McpHarness } from '../../helpers/mcp-harness';
import { resetDatabase } from '../../helpers/reset-database';
import { bootTestApp } from '../../helpers/test-app';
import { MikroORM } from '@mikro-orm/core';

import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';

const realtime = new FakeRealtimeService();
const broadcastMock = realtime.broadcastMock;

let orm: MikroORM;

beforeAll(async () => {
  orm = (await bootTestApp(realtime)).get(MikroORM);
});

async function placeWebsite(id: number) {
  const row = await findRow(orm, Places, { id });
  return row ? { website: row.website } : undefined;
}

beforeEach(async () => {
  await resetDatabase(orm);
  broadcastMock.mockClear();
  delete process.env.DEMO_MODE;
});

afterAll(async () => {
  await (await bootTestApp(realtime)).close();
});

async function withHarness(userId: number, fn: (h: McpHarness) => Promise<void>) {
  const h = await createMcpHarness({ realtime, userId, withResources: false });
  try {
    await fn(h);
  } finally {
    await h.cleanup();
  }
}

// ---------------------------------------------------------------------------
// create_day
// ---------------------------------------------------------------------------

describe('Tool: create_day', () => {
  it('creates a day with a date', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_day',
        arguments: { tripId: trip.id, date: '2025-06-15', notes: 'Arrival day' },
      });
      const data = parseToolResult(result) as any;
      expect(data.day).toBeDefined();
      expect(data.day.date).toBe('2025-06-15');
      expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'day:created', expect.any(Object));
    });
  });

  it('creates a dateless day', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_day',
        arguments: { tripId: trip.id },
      });
      const data = parseToolResult(result) as any;
      expect(data.day).toBeDefined();
      expect(data.day.date).toBeNull();
    });
  });

  it('reports every bad reference in one message rather than the first', async () => {
    // The validator returns a list and the tool joins it. Without a case that
    // produces more than zero errors, that join is never executed, and a tool
    // that silently created a stay against a foreign place would look fine.
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const day = await makeDay(orm, trip.id, { date: '2025-06-15' });
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_accommodation',
        arguments: { tripId: trip.id, place_id: 999999, start_day_id: 999998, end_day_id: day.id },
      });
      expect(result.isError).toBe(true);
      const text = (result.content as { text: string }[])[0].text;
      expect(text).toContain('Place not found');
      expect(text).toContain('Start day not found');
      expect(text).toContain(', ');
    });
    expect(await countRows(orm, DayAccommodations)).toBe(0);
  });

  it('returns access denied for non-member', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, other.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'create_day', arguments: { tripId: trip.id } });
      expect(result.isError).toBe(true);
    });
  });

  it('blocks demo user', async () => {
    process.env.DEMO_MODE = 'true';
    const { user } = await makeUser(orm, { email: 'demo@nomad.app' });
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'create_day', arguments: { tripId: trip.id } });
      expect(result.isError).toBe(true);
    });
  });
});

// ---------------------------------------------------------------------------
// delete_day
// ---------------------------------------------------------------------------

describe('Tool: delete_day', () => {
  const dayRows = async (tripId: number) =>
    (await findRows(orm, Days, { trip: tripId }, { day_number: 'asc' })).map((d) => ({
      id: d.id,
      day_number: d.day_number,
      date: d.date,
    }));

  it('deletes a day the way REST does: the gap closes, the dates stay on their slots, and every screen hears it', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id, { start_date: '2026-01-01', end_date: '2026-01-03' });
    const [d1, d2, d3] = await dayRows(trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'delete_day',
        arguments: { tripId: trip.id, dayId: d2.id },
      });
      const data = parseToolResult(result) as any;
      expect(data.success).toBe(true);
      expect(await findRow(orm, Days, { id: d2.id })).toBeNull();
      expect(await dayRows(trip.id)).toEqual([
        { id: d1.id, day_number: 1, date: '2026-01-01' },
        { id: d3.id, day_number: 2, date: '2026-01-02' },
      ]);
      expect((await findRow(orm, Trips, { id: trip.id }))!.end_date).toBe('2026-01-02');
      const events = broadcastMock.mock.calls.map((c) => c[1]);
      expect(events).toEqual(['day:deleted', 'day:reordered', 'trip:updated']);
      expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'day:deleted', expect.objectContaining({ dayId: d2.id }));
      expect(broadcastMock).toHaveBeenCalledWith(
        trip.id,
        'day:reordered',
        expect.objectContaining({ orderedIds: [d1.id, d3.id] }),
      );
      expect(broadcastMock).toHaveBeenCalledWith(
        trip.id,
        'trip:updated',
        expect.objectContaining({ trip: expect.objectContaining({ id: trip.id, end_date: '2026-01-02' }) }),
      );
    });
  });

  it('cancels a stay checking in on the day with its booking, and says so', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const d1 = await makeDay(orm, trip.id);
    const d2 = await makeDay(orm, trip.id);
    const place = await makePlace(orm, trip.id, { name: 'Harbour Hotel' });
    const stay = await makeDayAccommodation(orm, trip.id, place.id, d2.id, d2.id);
    const { id: reservationId } = await makeReservation(orm, trip.id, {
      day: d2.id,
      title: 'Harbour Hotel',
      type: 'hotel',
      accommodation_id: legacyBoundIntegerText(stay.id),
    });
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'delete_day', arguments: { tripId: trip.id, dayId: d2.id } });
      expect(result.isError).toBeFalsy();
      expect(await findRow(orm, DayAccommodations, { id: stay.id })).toBeNull();
      expect(await findRow(orm, Reservations, { id: reservationId })).toBeNull();
      expect(broadcastMock).toHaveBeenCalledWith(
        trip.id,
        'reservation:deleted',
        expect.objectContaining({ reservationId }),
      );
      expect(broadcastMock).toHaveBeenCalledWith(
        trip.id,
        'accommodation:deleted',
        expect.objectContaining({ accommodationId: stay.id }),
      );
      expect((await dayRows(trip.id)).map((r) => r.id)).toEqual([d1.id]);
    });
  });

  it('refuses the last day of a trip with the REST sentence and leaves it in place', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const day = await makeDay(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'delete_day', arguments: { tripId: trip.id, dayId: day.id } });
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result.content)).toContain('A trip needs at least one day.');
      expect(await findRow(orm, Days, { id: day.id })).not.toBeNull();
      expect(broadcastMock).not.toHaveBeenCalled();
    });
  });

  it('lets an unexpected failure surface as one, not as the last-day refusal', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const day = await makeDay(orm, trip.id);
    await makeDay(orm, trip.id);
    const boom = vi.spyOn(DayRemovalService.prototype, 'remove').mockImplementation(() => {
      throw new Error('disk full');
    });
    try {
      await withHarness(user.id, async (h) => {
        const result = await h.client.callTool({ name: 'delete_day', arguments: { tripId: trip.id, dayId: day.id } });
        expect(result.isError).toBe(true);
        expect(JSON.stringify(result.content)).not.toContain('A trip needs at least one day.');
        expect(broadcastMock).not.toHaveBeenCalled();
      });
    } finally {
      boom.mockRestore();
    }
  });

  it('reports a day that is not on the trip', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await makeDay(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'delete_day', arguments: { tripId: trip.id, dayId: 999999 } });
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result.content)).toContain('Day not found.');
    });
  });

  it('returns access denied for non-member', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, other.id);
    const day = await makeDay(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'delete_day', arguments: { tripId: trip.id, dayId: day.id } });
      expect(result.isError).toBe(true);
    });
  });

  it('refuses a member without day_edit, the same right the REST route asks for', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, member.id);
    const day = await makeDay(orm, trip.id);
    await makeDay(orm, trip.id);
    await setAppSetting(orm, 'perm_day_edit', 'trip_owner');
    await invalidatePermissionsCache();
    try {
      await withHarness(member.id, async (h) => {
        const result = await h.client.callTool({ name: 'delete_day', arguments: { tripId: trip.id, dayId: day.id } });
        expect(result.isError).toBe(true);
        expect(await findRow(orm, Days, { id: day.id })).not.toBeNull();
      });
    } finally {
      await deleteRows(orm, AppSettings, { key: 'perm_day_edit' });
      await invalidatePermissionsCache();
    }
  });

  it('blocks demo user', async () => {
    process.env.DEMO_MODE = 'true';
    const { user } = await makeUser(orm, { email: 'demo@nomad.app' });
    const trip = await makeTrip(orm, user.id);
    const day = await makeDay(orm, trip.id);
    await makeDay(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'delete_day', arguments: { tripId: trip.id, dayId: day.id } });
      expect(result.isError).toBe(true);
      expect(await findRow(orm, Days, { id: day.id })).not.toBeNull();
    });
  });
});

// ---------------------------------------------------------------------------
// create_accommodation
// ---------------------------------------------------------------------------

describe('Tool: create_accommodation', () => {
  it('creates an accommodation and broadcasts', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const place = await makePlace(orm, trip.id, { name: 'Hotel du Louvre' });
    const day1 = await makeDay(orm, trip.id, { date: '2025-06-15' });
    const day2 = await makeDay(orm, trip.id, { date: '2025-06-17' });
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_accommodation',
        arguments: {
          tripId: trip.id,
          place_id: place.id,
          start_day_id: day1.id,
          end_day_id: day2.id,
          check_in: '15:00',
          check_in_end: '20:00',
          check_out: '11:00',
          confirmation: 'CONF123',
        },
      });
      const data = parseToolResult(result) as any;
      expect(data.accommodation).toBeDefined();
      expect(data.accommodation.check_in_end).toBe('20:00');
      expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'accommodation:created', expect.any(Object));
    });
  });

  it('MCP-ACCOM-EVT-01: announces the partner hotel reservation, as the REST route does', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const place = await makePlace(orm, trip.id);
    const day1 = await makeDay(orm, trip.id);
    const day2 = await makeDay(orm, trip.id);
    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'create_accommodation',
        arguments: { tripId: trip.id, place_id: place.id, start_day_id: day1.id, end_day_id: day2.id },
      });
      const events = broadcastMock.mock.calls.map((c) => c[1]);
      expect(events.slice(0, 2)).toEqual(['accommodation:created', 'reservation:created']);
      expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'reservation:created', { _source: 'mcp' });
    });
  });

  it('MCP-ACCOM-EVT-02: a place from another trip is refused with every miss listed, nothing written', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const otherTrip = await makeTrip(orm, user.id);
    const foreign = await makePlace(orm, otherTrip.id);
    const day = await makeDay(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_accommodation',
        arguments: { tripId: trip.id, place_id: foreign.id, start_day_id: day.id, end_day_id: 99999 },
      });
      expect(result.isError).toBe(true);
      expect((result.content as { text: string }[])[0].text).toBe('Place not found, End day not found');
      expect(await countRows(orm, DayAccommodations, { trip: trip.id })).toBe(0);
    });
  });

  it('returns access denied for non-member', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, other.id);
    const place = await makePlace(orm, trip.id);
    const day = await makeDay(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_accommodation',
        arguments: { tripId: trip.id, place_id: place.id, start_day_id: day.id, end_day_id: day.id },
      });
      expect(result.isError).toBe(true);
      expect((result.content as { text: string }[])[0].text).toBe('Trip not found or access denied.');
    });
  });

  it('blocks demo user', async () => {
    process.env.DEMO_MODE = 'true';
    const { user } = await makeUser(orm, { email: 'demo@nomad.app' });
    const trip = await makeTrip(orm, user.id);
    const place = await makePlace(orm, trip.id);
    const day = await makeDay(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_accommodation',
        arguments: { tripId: trip.id, place_id: place.id, start_day_id: day.id, end_day_id: day.id },
      });
      expect(result.isError).toBe(true);
    });
  });
});

// ---------------------------------------------------------------------------
// update_accommodation
// ---------------------------------------------------------------------------

describe('Tool: update_accommodation', () => {
  it('updates accommodation fields and broadcasts', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const place = await makePlace(orm, trip.id);
    const day1 = await makeDay(orm, trip.id);
    const day2 = await makeDay(orm, trip.id);
    const acc = await makeDayAccommodation(orm, trip.id, place.id, day1.id, day2.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'update_accommodation',
        arguments: { tripId: trip.id, accommodationId: acc.id, confirmation: 'NEW-CONF', check_in: '14:00' },
      });
      const data = parseToolResult(result) as any;
      expect(data.accommodation).toBeDefined();
      expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'accommodation:updated', expect.any(Object));
    });
  });

  it('returns error for non-existent accommodation', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'update_accommodation',
        arguments: { tripId: trip.id, accommodationId: 99999, confirmation: 'X' },
      });
      expect(result.isError).toBe(true);
      expect((result.content as { text: string }[])[0].text).toBe('Accommodation not found.');
    });
  });

  it('MCP-ACCOM-EVT-03: moving a stay onto a place of another trip is refused and changes nothing', async () => {
    // The tool used to write whatever place id it was given; REST has always 404ed it.
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const place = await makePlace(orm, trip.id);
    const foreign = await makePlace(orm, (await makeTrip(orm, user.id)).id);
    const day1 = await makeDay(orm, trip.id);
    const day2 = await makeDay(orm, trip.id);
    const acc = await makeDayAccommodation(orm, trip.id, place.id, day1.id, day2.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'update_accommodation',
        arguments: { tripId: trip.id, accommodationId: acc.id, place_id: foreign.id },
      });
      expect(result.isError).toBe(true);
      expect((result.content as { text: string }[])[0].text).toBe('Place not found');
      expect(await countRows(orm, DayAccommodations, { id: acc.id, place: place.id })).toBe(1);
    });
  });

  it('returns access denied for non-member', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, other.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'update_accommodation',
        arguments: { tripId: trip.id, accommodationId: 1, confirmation: 'X' },
      });
      expect(result.isError).toBe(true);
    });
  });

  it('MCP-ACCOM-REF-01: placeholder codes leave the hotel booking pending, a real one confirms it, clearing reopens it', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const place = await makePlace(orm, trip.id);
    const day = await makeDay(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const created = parseToolResult(
        await h.client.callTool({
          name: 'create_accommodation',
          arguments: {
            tripId: trip.id,
            place_id: place.id,
            start_day_id: day.id,
            end_day_id: day.id,
            confirmation: 'TBA',
          },
        }),
      ) as { accommodation: { id: number } };
      const accommodationId = created.accommodation.id;
      const booking = () => findRow(orm, Reservations, { accommodation_id: legacyBoundIntegerText(accommodationId) });
      expect(await booking()).toMatchObject({ confirmation_number: 'TBA', status: 'pending' });

      // One after another: each placeholder replaces the one before on the same stay.
      await ['pending', 'NONE', '?', 'x', 'Hilton'].reduce(async (before, confirmation) => {
        await before;
        await h.client.callTool({
          name: 'update_accommodation',
          arguments: { tripId: trip.id, accommodationId, confirmation },
        });
        expect(await booking()).toMatchObject({ confirmation_number: confirmation, status: 'pending' });
      }, Promise.resolve());

      await h.client.callTool({
        name: 'update_accommodation',
        arguments: { tripId: trip.id, accommodationId, confirmation: 'HMKZTRQXWP' },
      });
      expect(await booking()).toMatchObject({ confirmation_number: 'HMKZTRQXWP', status: 'confirmed' });

      await h.client.callTool({
        name: 'update_accommodation',
        arguments: { tripId: trip.id, accommodationId, confirmation: null },
      });
      expect(await booking()).toMatchObject({ confirmation_number: null, status: 'pending' });
    });
  });
});

// ---------------------------------------------------------------------------
// delete_accommodation
// ---------------------------------------------------------------------------

describe('Tool: delete_accommodation', () => {
  it('deletes accommodation and broadcasts', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const place = await makePlace(orm, trip.id);
    const day1 = await makeDay(orm, trip.id);
    const day2 = await makeDay(orm, trip.id);
    const acc = await makeDayAccommodation(orm, trip.id, place.id, day1.id, day2.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'delete_accommodation',
        arguments: { tripId: trip.id, accommodationId: acc.id },
      });
      const data = parseToolResult(result) as any;
      expect(data.success).toBe(true);
      expect(broadcastMock).toHaveBeenCalledWith(
        trip.id,
        'accommodation:deleted',
        expect.objectContaining({ id: acc.id }),
      );
      expect(await findRow(orm, DayAccommodations, { id: acc.id })).toBeNull();
    });
  });

  it('MCP-ACCOM-EVT-04: cancelling a booked stay announces the reservation it took along, then the stay', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const place = await makePlace(orm, trip.id);
    const day1 = await makeDay(orm, trip.id);
    const day2 = await makeDay(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const created = parseToolResult(
        await h.client.callTool({
          name: 'create_accommodation',
          arguments: { tripId: trip.id, place_id: place.id, start_day_id: day1.id, end_day_id: day2.id },
        }),
      ) as { accommodation: { id: number } };
      const reservation = await findRow(orm, Reservations, { trip: trip.id, type: 'hotel' });
      expect(reservation).not.toBeNull();
      broadcastMock.mockClear();
      await h.client.callTool({
        name: 'delete_accommodation',
        arguments: { tripId: trip.id, accommodationId: created.accommodation.id },
      });
      const events = broadcastMock.mock.calls.map((c) => c[1]);
      expect(events.slice(-2)).toEqual(['reservation:deleted', 'accommodation:deleted']);
      expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'reservation:deleted', {
        reservationId: reservation?.id,
        _source: 'mcp',
      });
      expect(broadcastMock).toHaveBeenCalledWith(
        trip.id,
        'accommodation:deleted',
        expect.objectContaining({ accommodationId: created.accommodation.id, id: created.accommodation.id }),
      );
    });
  });

  it('returns access denied for non-member', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, other.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'delete_accommodation',
        arguments: { tripId: trip.id, accommodationId: 1 },
      });
      expect(result.isError).toBe(true);
    });
  });
});

// ---------------------------------------------------------------------------
// create_place_accommodation
// ---------------------------------------------------------------------------

describe('Tool: create_place_accommodation', () => {
  // #2483: the place it creates takes its website through the same contract as
  // create_place, so a bare host from search_place lands as https.
  it('MCP-ACCOM-2483-01: a website without a scheme is stored with https', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const day = await makeDay(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const data = parseToolResult(
        await h.client.callTool({
          name: 'create_place_accommodation',
          arguments: {
            tripId: trip.id,
            name: 'Hôtel du Faouët',
            start_day_id: day.id,
            end_day_id: day.id,
            website: 'www.hotel-faouet.example',
          },
        }),
      ) as { place: { id: number } };
      expect(await placeWebsite(data.place.id)).toEqual({ website: 'https://www.hotel-faouet.example' });
    });
  });

  // The tool always took any text as the website. It still does, so no call that
  // went through before fails now; a value the place contract refuses is left
  // off rather than stored, and '' stays "no website" as it is on REST.
  it('MCP-ACCOM-2483-02: a website that is empty, free text or a script link books the stay without one', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const day = await makeDay(orm, trip.id);
    await withHarness(user.id, async (h) => {
      for (const [name, website] of [
        ['Empty', ''],
        ['Words', 'ask at the front desk'],
        ['Hostile', 'javascript:alert(1)'],
      ]) {
        const result = await h.client.callTool({
          name: 'create_place_accommodation',
          arguments: { tripId: trip.id, name, start_day_id: day.id, end_day_id: day.id, website },
        });
        expect(result.isError, name).toBeFalsy();
        const data = parseToolResult(result) as {
          place: { id: number; website: unknown };
          accommodation: { id: number };
        };
        expect(data.place.website, name).toBeNull();
        expect(data.accommodation.id, name).toBeGreaterThan(0);
        expect(await placeWebsite(data.place.id), name).toEqual({ website: null });
      }
    });
  });

  it('creates the place and the accommodation atomically and broadcasts both', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const day = await makeDay(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_place_accommodation',
        arguments: {
          tripId: trip.id,
          name: 'Ryokan Sakura',
          start_day_id: day.id,
          end_day_id: day.id,
          check_in: '15:00',
          accommodation_notes: 'Tatami room',
        },
      });
      const data = parseToolResult(result) as { place: { id: number; name: string }; accommodation: { id: number } };
      expect(data.place.name).toBe('Ryokan Sakura');
      expect(data.accommodation).toMatchObject({
        place_id: data.place.id,
        start_day_id: day.id,
        end_day_id: day.id,
        notes: 'Tatami room',
      });
      expect(broadcastMock).toHaveBeenCalledWith(
        trip.id,
        'place:created',
        expect.objectContaining({ place: expect.anything() }),
      );
      expect(broadcastMock).toHaveBeenCalledWith(
        trip.id,
        'accommodation:created',
        expect.objectContaining({ accommodation: expect.anything() }),
      );
      // The partner hotel reservation rides along.
      const linked = (await findRow(orm, Reservations, {
        accommodation_id: legacyBoundIntegerText(data.accommodation.id),
      }))!;
      expect(linked.type).toBe('hotel');
    });
  });

  it('refuses a member without place_edit, the right create_place asks for, and saves nothing', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, member.id);
    const day = await makeDay(orm, trip.id);
    await setAppSetting(orm, 'perm_place_edit', 'trip_owner');
    await invalidatePermissionsCache();
    try {
      await withHarness(member.id, async (h) => {
        const result = await h.client.callTool({
          name: 'create_place_accommodation',
          arguments: { tripId: trip.id, name: 'Sneaked in', start_day_id: day.id, end_day_id: day.id },
        });
        expect(result.isError).toBe(true);
        expect(await countRows(orm, Places, { trip: trip.id })).toBe(0);
        expect(await countRows(orm, DayAccommodations, { trip: trip.id })).toBe(0);
        expect(await countRows(orm, DayAssignments, { day: day.id })).toBe(0);
      });
    } finally {
      await deleteRows(orm, AppSettings, { key: 'perm_place_edit' });
      await invalidatePermissionsCache();
    }
  });

  it('reports the day-validation errors without creating anything', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_place_accommodation',
        arguments: { tripId: trip.id, name: 'Nowhere Inn', start_day_id: 99999, end_day_id: 99999 },
      });
      expect(result.isError).toBe(true);
      expect(await countRows(orm, Places, { trip: trip.id })).toBe(0);
    });
  });

  it('a write that fails inside the transaction rolls both halves back and says so', async () => {
    // The place, the stay and the day stop the stay implies go in together or not at
    // all. A category that is not there is the cheapest way to make the first insert
    // fail on a foreign key; what matters is that the tool answers with an error
    // instead of a half-written trip.
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const day = await makeDay(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_place_accommodation',
        arguments: {
          tripId: trip.id,
          name: 'Hotel Nirgendwo',
          category_id: 99999,
          start_day_id: day.id,
          end_day_id: day.id,
        },
      });
      expect(result.isError).toBe(true);
      const { content } = result as { content: { type: string; text?: string }[] };
      expect(content[0].text).toContain('Failed to create place and accommodation');
      expect(await countRows(orm, Places, { trip: trip.id })).toBe(0);
      expect(await countRows(orm, DayAccommodations, { trip: trip.id })).toBe(0);
      expect(await countRows(orm, DayAssignments, { day: day.id })).toBe(0);
    });
  });
});

// ---------------------------------------------------------------------------
// trek://trips/{tripId}/accommodations resource (moved from resources.test.ts)
// ---------------------------------------------------------------------------

describe('Resource: trek://trips/{tripId}/accommodations', () => {
  it('returns accommodations for a trip', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const day1 = await makeDay(orm, trip.id, { day_number: 1 });
    const day2 = await makeDay(orm, trip.id, { day_number: 2 });
    const place = await makePlace(orm, trip.id, { name: 'Grand Hotel' });
    await makeDayAccommodation(orm, trip.id, place.id, day1.id, day2.id);

    await withHarness(user.id, async (h) => {
      const result = await h.client.readResource({ uri: `trek://trips/${trip.id}/accommodations` });
      const items = parseResourceResult(result) as any[];
      expect(items).toHaveLength(1);
      expect(items[0].place_name).toBe('Grand Hotel');
    });
  });

  it('returns access denied for unauthorized trip', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, other.id);

    await withHarness(user.id, async (h) => {
      const result = await h.client.readResource({ uri: `trek://trips/${trip.id}/accommodations` });
      const data = parseResourceResult(result) as any;
      expect(data.error).toBeTruthy();
    });
  });
});
