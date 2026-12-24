/**
 * Unit tests for MCP trip member, guest, copy, ICS, and share-link tools:
 * list_trip_members, add_trip_member, remove_trip_member,
 * create_trip_guest, rename_trip_guest, delete_trip_guest,
 * copy_trip, export_trip_ics, get_share_link, create_share_link, delete_share_link.
 */
import { BudgetItems } from '../../../src/db/entities/BudgetItems.entity';
import { Days } from '../../../src/db/entities/Days.entity';
import { ShareTokens } from '../../../src/db/entities/ShareTokens.entity';
import { TripMembers } from '../../../src/db/entities/TripMembers.entity';
import { Trips } from '../../../src/db/entities/Trips.entity';
import { Users } from '../../../src/db/entities/Users.entity';
import { GUEST_HAS_PAYMENTS } from '../../../src/nest/budget/budget-departure.helpers';
import { NotificationsService } from '../../../src/nest/notifications/notifications.service';
import { invalidatePermissionsCache } from '../../../src/nest/permissions/permissions-cache';
import { addBudgetItemMember, addBudgetItemPayer, makeBudgetItem } from '../../helpers/factories/budget';
import { makeDayNote } from '../../helpers/factories/itinerary';
import { makeReservation } from '../../helpers/factories/reservations';
import { countRows, findRow, findRows, updateRows } from '../../helpers/factories/rows';
import { setAppSetting } from '../../helpers/factories/settings';
import { addTripMember, makeShareToken, makeTrip } from '../../helpers/factories/trips';
import { makeAdmin, makeUser } from '../../helpers/factories/users';
import { FakeRealtimeService } from '../../helpers/fake-realtime';
import { createMcpHarness, parseToolResult, type McpHarness } from '../../helpers/mcp-harness';
import { resetDatabase } from '../../helpers/reset-database';
import { bootTestApp } from '../../helpers/test-app';
import { MikroORM } from '@mikro-orm/core';

import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';

const realtime = new FakeRealtimeService();
const broadcastMock = realtime.broadcastMock;

let orm: MikroORM;

beforeAll(async () => {
  orm = (await bootTestApp(realtime)).get(MikroORM);
});

function memberRow(tripId: number, userId: number) {
  return findRow(orm, TripMembers, { trip: tripId, user: userId });
}

async function userRow(id: number) {
  return (await findRow(orm, Users, { id }))!;
}

beforeEach(async () => {
  await resetDatabase(orm);
  broadcastMock.mockClear();
  delete process.env.DEMO_MODE;
  // resetDatabase truncates app_settings, but the permission cache is module-scoped
  // and would keep serving whatever the previous case configured.
  await invalidatePermissionsCache();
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

/** Lower a configurable action the way the admin permission panel does. */
async function setPermission(action: string, level: string): Promise<void> {
  await setAppSetting(orm, `perm_${action}`, level);
  await invalidatePermissionsCache();
}

// ---------------------------------------------------------------------------
// list_trip_members
// ---------------------------------------------------------------------------

describe('Tool: list_trip_members', () => {
  it('returns owner and empty members list for own trip', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'list_trip_members', arguments: { tripId: trip.id } });
      const data = parseToolResult(result) as any;
      expect(data.owner.id).toBe(user.id);
      expect(data.owner.role).toBe('owner');
      expect(Array.isArray(data.members)).toBe(true);
    });
  });

  it('returns access denied for non-member', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, other.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'list_trip_members', arguments: { tripId: trip.id } });
      expect(result.isError).toBe(true);
    });
  });
});

// ---------------------------------------------------------------------------
// add_trip_member
// ---------------------------------------------------------------------------

describe('Tool: add_trip_member', () => {
  it('adds a member by username', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await withHarness(owner.id, async (h) => {
      const result = await h.client.callTool({
        name: 'add_trip_member',
        arguments: { tripId: trip.id, identifier: member.username },
      });
      const data = parseToolResult(result) as any;
      expect(data.member.username).toBe(member.username);
      expect(data.member.role).toBe('member');
    });
  });

  it('broadcasts member:added event', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await withHarness(owner.id, async (h) => {
      await h.client.callTool({
        name: 'add_trip_member',
        arguments: { tripId: trip.id, identifier: member.email },
      });
      expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'member:added', expect.any(Object));
    });
  });

  it('returns error when user not found', async () => {
    const { user: owner } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await withHarness(owner.id, async (h) => {
      const result = await h.client.callTool({
        name: 'add_trip_member',
        arguments: { tripId: trip.id, identifier: 'nonexistent@example.com' },
      });
      expect(result.isError).toBe(true);
    });
  });

  it('returns error when non-owner tries to add', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const { user: outsider } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, member.id);
    await withHarness(member.id, async (h) => {
      const result = await h.client.callTool({
        name: 'add_trip_member',
        arguments: { tripId: trip.id, identifier: outsider.username },
      });
      expect(result.isError).toBe(true);
    });
  });

  it('blocks demo user', async () => {
    process.env.DEMO_MODE = 'true';
    const { user } = await makeUser(orm, { email: 'demo@nomad.app' });
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'add_trip_member',
        arguments: { tripId: trip.id, identifier: 'someone@example.com' },
      });
      expect(result.isError).toBe(true);
    });
  });

  it('lets a collaborator add when member_manage sits at trip_member', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: collaborator } = await makeUser(orm);
    const { user: outsider } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, collaborator.id);
    await setPermission('member_manage', 'trip_member');
    await withHarness(collaborator.id, async (h) => {
      const result = await h.client.callTool({
        name: 'add_trip_member',
        arguments: { tripId: trip.id, identifier: outsider.username },
      });
      expect(result.isError).toBeFalsy();
      const row = await memberRow(trip.id, outsider.id);
      expect(row).toBeTruthy();
      expect(row!.invited_by).toBe(collaborator.id);
    });
  });

  it('lets a site admin on the trip add a member without owning it', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: admin } = await makeAdmin(orm);
    const { user: outsider } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, admin.id);
    await withHarness(admin.id, async (h) => {
      const result = await h.client.callTool({
        name: 'add_trip_member',
        arguments: { tripId: trip.id, identifier: outsider.username },
      });
      expect(result.isError).toBeFalsy();
      expect(await memberRow(trip.id, outsider.id)).toBeTruthy();
    });
  });

  it('still refuses a collaborator while member_manage sits at its trip_owner default', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: collaborator } = await makeUser(orm);
    const { user: outsider } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, collaborator.id);
    await withHarness(collaborator.id, async (h) => {
      const result = await h.client.callTool({
        name: 'add_trip_member',
        arguments: { tripId: trip.id, identifier: outsider.username },
      });
      expect(result.isError).toBe(true);
      expect(await memberRow(trip.id, outsider.id)).toBeNull();
    });
  });
});

// ---------------------------------------------------------------------------
// remove_trip_member
// ---------------------------------------------------------------------------

describe('Tool: remove_trip_member', () => {
  it('removes a member', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, member.id);
    await withHarness(owner.id, async (h) => {
      const result = await h.client.callTool({
        name: 'remove_trip_member',
        arguments: { tripId: trip.id, memberId: member.id },
      });
      const data = parseToolResult(result) as any;
      expect(data.success).toBe(true);
      const row = await memberRow(trip.id, member.id);
      expect(row).toBeNull();
    });
  });

  it('broadcasts member:removed event', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, member.id);
    await withHarness(owner.id, async (h) => {
      await h.client.callTool({ name: 'remove_trip_member', arguments: { tripId: trip.id, memberId: member.id } });
      expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'member:removed', expect.any(Object));
    });
  });

  it('returns error when non-owner tries to remove', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, member.id);
    await withHarness(member.id, async (h) => {
      const result = await h.client.callTool({
        name: 'remove_trip_member',
        arguments: { tripId: trip.id, memberId: owner.id },
      });
      expect(result.isError).toBe(true);
    });
  });

  it('leaves another member in place when a collaborator has no member_manage', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, member.id);
    await addTripMember(orm, trip.id, other.id);
    await withHarness(member.id, async (h) => {
      const result = await h.client.callTool({
        name: 'remove_trip_member',
        arguments: { tripId: trip.id, memberId: other.id },
      });
      expect(result.isError).toBe(true);
      expect(await memberRow(trip.id, other.id)).toBeTruthy();
    });
  });

  it('lets a collaborator remove another member when member_manage sits at trip_member', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, member.id);
    await addTripMember(orm, trip.id, other.id);
    await setPermission('member_manage', 'trip_member');
    await withHarness(member.id, async (h) => {
      const result = await h.client.callTool({
        name: 'remove_trip_member',
        arguments: { tripId: trip.id, memberId: other.id },
      });
      expect(result.isError).toBeFalsy();
      expect(await memberRow(trip.id, other.id)).toBeNull();
    });
  });

  it('lets a site admin on the trip remove a member without owning it', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: admin } = await makeAdmin(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, admin.id);
    await addTripMember(orm, trip.id, other.id);
    await withHarness(admin.id, async (h) => {
      const result = await h.client.callTool({
        name: 'remove_trip_member',
        arguments: { tripId: trip.id, memberId: other.id },
      });
      expect(result.isError).toBeFalsy();
      expect(await memberRow(trip.id, other.id)).toBeNull();
    });
  });

  it('deletes a guest the owner takes off, as delete_trip_guest does (#3401)', async () => {
    const { user: owner } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await withHarness(owner.id, async (h) => {
      const guestId = await makeGuest(h, trip.id, 'Anna');
      const result = await h.client.callTool({
        name: 'remove_trip_member',
        arguments: { tripId: trip.id, memberId: guestId },
      });
      expect((parseToolResult(result) as { success: boolean }).success).toBe(true);
      expect(await findRow(orm, Users, { id: guestId })).toBeNull();
    });
  });

  it('leaves a guest in place for a collaborator with member_manage who is not the owner (#3401)', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, member.id);
    await setPermission('member_manage', 'trip_member');
    let guestId = 0;
    await withHarness(owner.id, async (h) => {
      guestId = await makeGuest(h, trip.id, 'Anna');
    });
    await withHarness(member.id, async (h) => {
      const result = await h.client.callTool({
        name: 'remove_trip_member',
        arguments: { tripId: trip.id, memberId: guestId },
      });
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result.content)).toContain('Only the trip owner can manage guests.');
      expect(await findRow(orm, Users, { id: guestId })).not.toBeNull();
      expect(await memberRow(trip.id, guestId)).toBeTruthy();
    });
  });

  it('lets a member remove themselves without member_manage', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, member.id);
    await withHarness(member.id, async (h) => {
      const result = await h.client.callTool({
        name: 'remove_trip_member',
        arguments: { tripId: trip.id, memberId: member.id },
      });
      expect((parseToolResult(result) as any).success).toBe(true);
      expect(await memberRow(trip.id, member.id)).toBeNull();
    });
  });
});

// ---------------------------------------------------------------------------
// leave_trip
// ---------------------------------------------------------------------------

describe('Tool: leave_trip', () => {
  it('drops the caller from the roster', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, member.id);
    await withHarness(member.id, async (h) => {
      const result = await h.client.callTool({ name: 'leave_trip', arguments: { tripId: trip.id } });
      expect((parseToolResult(result) as any).success).toBe(true);
      expect(await memberRow(trip.id, member.id)).toBeNull();
      expect(await findRow(orm, Trips, { id: trip.id })).toBeTruthy();
    });
  });

  it('broadcasts member:removed for the leaving user', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, member.id);
    await withHarness(member.id, async (h) => {
      await h.client.callTool({ name: 'leave_trip', arguments: { tripId: trip.id } });
      expect(broadcastMock).toHaveBeenCalledWith(
        trip.id,
        'member:removed',
        expect.objectContaining({ userId: member.id }),
      );
    });
  });

  it('leaves the other members alone', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, member.id);
    await addTripMember(orm, trip.id, other.id);
    await withHarness(member.id, async (h) => {
      await h.client.callTool({ name: 'leave_trip', arguments: { tripId: trip.id } });
      expect(await memberRow(trip.id, other.id)).toBeTruthy();
    });
  });

  it('refuses the owner and keeps the trip theirs', async () => {
    const { user: owner } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await withHarness(owner.id, async (h) => {
      const result = await h.client.callTool({ name: 'leave_trip', arguments: { tripId: trip.id } });
      expect(result.isError).toBe(true);
      const row = (await findRow(orm, Trips, { id: trip.id }))!;
      expect(row.user_id).toBe(owner.id);
    });
  });

  it('returns access denied for a non-member', async () => {
    const { user: outsider } = await makeUser(orm);
    const { user: owner } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await withHarness(outsider.id, async (h) => {
      const result = await h.client.callTool({ name: 'leave_trip', arguments: { tripId: trip.id } });
      expect(result.isError).toBe(true);
    });
  });

  it('blocks demo user', async () => {
    process.env.DEMO_MODE = 'true';
    const { user: owner } = await makeUser(orm);
    const { user } = await makeUser(orm, { email: 'demo@nomad.app' });
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'leave_trip', arguments: { tripId: trip.id } });
      expect(result.isError).toBe(true);
      expect(await memberRow(trip.id, user.id)).toBeTruthy();
    });
  });
});

// ---------------------------------------------------------------------------
// copy_trip
// ---------------------------------------------------------------------------

describe('Tool: copy_trip', () => {
  it('duplicates a trip', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id, { title: 'Original', start_date: '2025-01-01', end_date: '2025-01-03' });
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'copy_trip', arguments: { tripId: trip.id } });
      const data = parseToolResult(result) as any;
      expect(data.trip).toBeTruthy();
      // New trip should be a different row
      const count = await countRows(orm, Trips);
      expect(count).toBe(2);
    });
  });

  it('uses custom title when provided', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id, { title: 'Original' });
    await withHarness(user.id, async (h) => {
      await h.client.callTool({ name: 'copy_trip', arguments: { tripId: trip.id, title: 'My Copy' } });
      const newTrip = await findRow(orm, Trips, { title: 'My Copy' });
      expect(newTrip).toBeTruthy();
    });
  });

  it('returns access denied for non-member', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, other.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'copy_trip', arguments: { tripId: trip.id } });
      expect(result.isError).toBe(true);
    });
  });

  it('blocks demo user', async () => {
    process.env.DEMO_MODE = 'true';
    const { user } = await makeUser(orm, { email: 'demo@nomad.app' });
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'copy_trip', arguments: { tripId: trip.id } });
      expect(result.isError).toBe(true);
    });
  });
});

// ---------------------------------------------------------------------------
// export_trip_ics
// ---------------------------------------------------------------------------

describe('Tool: export_trip_ics', () => {
  it('returns ICS content for a trip', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id, {
      title: 'Paris Trip',
      start_date: '2025-06-01',
      end_date: '2025-06-05',
    });
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'export_trip_ics', arguments: { tripId: trip.id } });
      const data = parseToolResult(result) as any;
      expect(data.ics).toContain('BEGIN:VCALENDAR');
      expect(data.ics).toContain('Paris Trip');
      expect(data.filename).toMatch(/\.ics$/);
    });
  });

  it('leaves the per-day summaries out with dayEvents false, like days=0 on the route (#2602)', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id, {
      title: 'Paris Trip',
      start_date: '2025-06-01',
      end_date: '2025-06-05',
    });
    // A dated trip comes with its days; the first one is the 1st of June.
    const [day] = await findRows(orm, Days, { trip: trip.id }, { id: 'asc' });
    await makeDayNote(orm, day.id, trip.id, { text: 'Pick up the museum pass' });
    await withHarness(user.id, async (h) => {
      const call = async (args: Record<string, unknown>) =>
        (
          parseToolResult(
            await h.client.callTool({ name: 'export_trip_ics', arguments: { tripId: trip.id, ...args } }),
          ) as { ics: string }
        ).ics;
      expect(await call({})).toContain('SUMMARY:Day 1');
      const lean = await call({ dayEvents: false });
      expect(lean).not.toContain('SUMMARY:Day 1');
      expect(lean).toContain('SUMMARY:Paris Trip');
    });
  });

  it('leaves the bookings out for a session without reservations:read', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id, {
      title: 'Paris Trip',
      start_date: '2025-06-01',
      end_date: '2025-06-05',
    });
    await makeReservation(orm, trip.id, {
      title: 'Bistro Dinner',
      type: 'restaurant',
      reservation_time: '2025-06-02T19:00',
      confirmation_number: 'CONF-4711',
      notes: 'Window table',
    });
    const exportWith = async (scopes: string[]) => {
      const h = await createMcpHarness({ realtime, userId: user.id, withResources: false, scopes });
      try {
        const result = await h.client.callTool({ name: 'export_trip_ics', arguments: { tripId: trip.id } });
        return (parseToolResult(result) as { ics: string }).ics;
      } finally {
        await h.cleanup();
      }
    };
    const itineraryOnly = await exportWith(['trips:read']);
    expect(itineraryOnly).toContain('SUMMARY:Paris Trip');
    for (const leak of ['CONF-4711', 'Bistro Dinner', 'Window table']) expect(itineraryOnly).not.toContain(leak);
    const withBookings = await exportWith(['trips:read', 'reservations:read']);
    expect(withBookings).toContain('Confirmation: CONF-4711');
    expect(withBookings).toContain('SUMMARY:Bistro Dinner');
  });

  it('returns access denied for non-member', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, other.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'export_trip_ics', arguments: { tripId: trip.id } });
      expect(result.isError).toBe(true);
    });
  });

  // Same calendar filename as the REST route (#2165): U+3000 used to slip
  // through the \s keep-class and crash the header there; it folds to _ now.
  it('folds header-hostile whitespace out of the filename', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id, {
      title: '沖縄　4泊5日',
      start_date: '2025-06-01',
      end_date: '2025-06-05',
    });
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'export_trip_ics', arguments: { tripId: trip.id } });
      const data = parseToolResult(result) as { filename: string };
      expect(data.filename).toBe('___4_5_.ics');
    });
  });
});

// ---------------------------------------------------------------------------
// get_share_link / create_share_link / delete_share_link
// ---------------------------------------------------------------------------

describe('Tool: get_share_link', () => {
  it('returns null when no share link exists', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'get_share_link', arguments: { tripId: trip.id } });
      const data = parseToolResult(result) as any;
      expect(data.link).toBeNull();
    });
  });

  it('returns share link info when it exists', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    // Create a share link directly
    await makeShareToken(orm, trip.id, user.id, {
      token: 'test-token-123',
      share_map: 1,
      share_bookings: 1,
      share_packing: 0,
      share_budget: 0,
      share_collab: 0,
    });
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'get_share_link', arguments: { tripId: trip.id } });
      const data = parseToolResult(result) as any;
      expect(data.link.token).toBe('test-token-123');
      expect(data.link.share_map).toBe(true);
    });
  });
});

describe('Tool: create_share_link', () => {
  it('creates a new share link', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_share_link',
        arguments: { tripId: trip.id, share_map: true, share_bookings: false, share_packing: false },
      });
      const data = parseToolResult(result) as any;
      expect(data.token).toBeTruthy();
      expect(data.created).toBe(true);
    });
  });

  it('updates existing share link permissions', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await makeShareToken(orm, trip.id, user.id, {
      token: 'existing-token',
      share_map: 1,
      share_bookings: 1,
      share_packing: 0,
      share_budget: 0,
      share_collab: 0,
    });
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_share_link',
        arguments: { tripId: trip.id, share_packing: true },
      });
      const data = parseToolResult(result) as any;
      expect(data.created).toBe(false); // updated, not created
    });
  });

  it('blocks demo user', async () => {
    process.env.DEMO_MODE = 'true';
    const { user } = await makeUser(orm, { email: 'demo@nomad.app' });
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'create_share_link', arguments: { tripId: trip.id } });
      expect(result.isError).toBe(true);
    });
  });
});

describe('Tool: delete_share_link', () => {
  it('revokes the share link', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await makeShareToken(orm, trip.id, user.id, {
      token: 'to-delete',
      share_map: 1,
      share_bookings: 1,
      share_packing: 0,
      share_budget: 0,
      share_collab: 0,
    });
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'delete_share_link', arguments: { tripId: trip.id } });
      const data = parseToolResult(result) as any;
      expect(data.success).toBe(true);
      const row = await findRow(orm, ShareTokens, { trip: trip.id });
      expect(row).toBeNull();
    });
  });
});

// ---------------------------------------------------------------------------
// Guests (#1362)
//
// add_trip_member resolves an existing account, so these cover the companion who
// has none: created, renamed and deleted through the assistant, owner-gated the
// same way the /guests routes are, and trip-scoped so one trip's owner cannot
// reach another trip's guest.
// ---------------------------------------------------------------------------

/** The guest id the tool reports back, for the rename/delete cases. */
async function makeGuest(h: McpHarness, tripId: number, name: string): Promise<number> {
  const result = await h.client.callTool({ name: 'create_trip_guest', arguments: { tripId, name } });
  return (parseToolResult(result) as any).member.id;
}

describe('Tool: create_trip_guest', () => {
  it('creates a credential-less guest and returns the display name', async () => {
    const { user: owner } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await withHarness(owner.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_trip_guest',
        arguments: { tripId: trip.id, name: 'Anna' },
      });
      const data = parseToolResult(result) as any;
      expect(data.member.username).toBe('Anna');
      expect(data.member.role).toBe('member');
      expect(data.member.is_guest).toBe(true);

      const row = await userRow(data.member.id);
      expect(row.is_guest).toBe(1);
      expect(row.password_hash).toBe('');
      expect(row.display_name).toBe('Anna');
      // A synthetic address on an undeliverable domain: a guest is never emailed.
      expect(row.email).toMatch(/@guests\.invalid$/);
    });
  });

  it('joins the guest into the trip roster', async () => {
    const { user: owner } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await withHarness(owner.id, async (h) => {
      await makeGuest(h, trip.id, 'Jake');
      const listed = await h.client.callTool({ name: 'list_trip_members', arguments: { tripId: trip.id } });
      const data = parseToolResult(listed) as any;
      expect(data.members.map((m: any) => m.username)).toContain('Jake');
    });
  });

  it('broadcasts member:added event', async () => {
    const { user: owner } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await withHarness(owner.id, async (h) => {
      await makeGuest(h, trip.id, 'Anna');
      expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'member:added', expect.any(Object));
    });
  });

  it('rejects a whitespace-only name', async () => {
    const { user: owner } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await withHarness(owner.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_trip_guest',
        arguments: { tripId: trip.id, name: '   ' },
      });
      expect(result.isError).toBe(true);
      expect(await countRows(orm, Users, { is_guest: 1 })).toBe(0);
    });
  });

  it('returns error when a member who is not the owner tries to add a guest', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: collaborator } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, collaborator.id);
    await withHarness(collaborator.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_trip_guest',
        arguments: { tripId: trip.id, name: 'Anna' },
      });
      expect(result.isError).toBe(true);
    });
  });

  it('returns access denied for a non-member', async () => {
    const { user: outsider } = await makeUser(orm);
    const { user: owner } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await withHarness(outsider.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_trip_guest',
        arguments: { tripId: trip.id, name: 'Anna' },
      });
      expect(result.isError).toBe(true);
    });
  });

  it('blocks demo user', async () => {
    process.env.DEMO_MODE = 'true';
    const { user } = await makeUser(orm, { email: 'demo@nomad.app' });
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_trip_guest',
        arguments: { tripId: trip.id, name: 'Anna' },
      });
      expect(result.isError).toBe(true);
    });
  });
});

describe('Tool: rename_trip_guest', () => {
  it('renames the guest', async () => {
    const { user: owner } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await withHarness(owner.id, async (h) => {
      const guestId = await makeGuest(h, trip.id, 'Anna');
      const result = await h.client.callTool({
        name: 'rename_trip_guest',
        arguments: { tripId: trip.id, guestId, name: 'Anna B.' },
      });
      expect((parseToolResult(result) as any).success).toBe(true);
      const row = await userRow(guestId);
      expect(row.display_name).toBe('Anna B.');
    });
  });

  it('rejects a whitespace-only name', async () => {
    const { user: owner } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await withHarness(owner.id, async (h) => {
      const guestId = await makeGuest(h, trip.id, 'Anna');
      const result = await h.client.callTool({
        name: 'rename_trip_guest',
        arguments: { tripId: trip.id, guestId, name: '  ' },
      });
      expect(result.isError).toBe(true);
      const row = await userRow(guestId);
      expect(row.display_name).toBe('Anna');
    });
  });

  it('will not rename a guest of another trip', async () => {
    const { user: owner } = await makeUser(orm);
    const ownTrip = await makeTrip(orm, owner.id);
    const otherTrip = await makeTrip(orm, owner.id);
    await withHarness(owner.id, async (h) => {
      const guestId = await makeGuest(h, otherTrip.id, 'Anna');
      broadcastMock.mockClear();
      const result = await h.client.callTool({
        name: 'rename_trip_guest',
        arguments: { tripId: ownTrip.id, guestId, name: 'Renamed' },
      });
      expect(result.isError).toBe(true);
      const row = await userRow(guestId);
      expect(row.display_name).toBe('Anna');
      // A refused rename announces nothing, on either trip.
      expect(broadcastMock).not.toHaveBeenCalledWith(expect.anything(), 'member:updated', expect.anything());
    });
  });

  it('returns error when a member who is not the owner tries to rename', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: collaborator } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, collaborator.id);
    let guestId = 0;
    await withHarness(owner.id, async (h) => {
      guestId = await makeGuest(h, trip.id, 'Anna');
    });
    await withHarness(collaborator.id, async (h) => {
      const result = await h.client.callTool({
        name: 'rename_trip_guest',
        arguments: { tripId: trip.id, guestId, name: 'Renamed' },
      });
      expect(result.isError).toBe(true);
    });
  });

  it('blocks demo user', async () => {
    process.env.DEMO_MODE = 'true';
    const { user } = await makeUser(orm, { email: 'demo@nomad.app' });
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'rename_trip_guest',
        arguments: { tripId: trip.id, guestId: 1, name: 'Anna' },
      });
      expect(result.isError).toBe(true);
    });
  });
});

describe('Tool: delete_trip_guest', () => {
  it('deletes the guest outright', async () => {
    const { user: owner } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await withHarness(owner.id, async (h) => {
      const guestId = await makeGuest(h, trip.id, 'Anna');
      const result = await h.client.callTool({
        name: 'delete_trip_guest',
        arguments: { tripId: trip.id, guestId },
      });
      expect((parseToolResult(result) as any).success).toBe(true);
      expect(await findRow(orm, Users, { id: guestId })).toBeNull();
      expect(await findRow(orm, TripMembers, { user: guestId })).toBeNull();
    });
  });

  it('broadcasts member:removed event', async () => {
    const { user: owner } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await withHarness(owner.id, async (h) => {
      const guestId = await makeGuest(h, trip.id, 'Anna');
      broadcastMock.mockClear();
      await h.client.callTool({ name: 'delete_trip_guest', arguments: { tripId: trip.id, guestId } });
      expect(broadcastMock).toHaveBeenCalledWith(
        trip.id,
        'member:removed',
        expect.objectContaining({ userId: guestId }),
      );
    });
  });

  it('refuses a guest who paid an expense, with the same text REST answers (#2604)', async () => {
    const { user: owner } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await withHarness(owner.id, async (h) => {
      const guestId = await makeGuest(h, trip.id, 'Anna');
      const item = await makeBudgetItem(orm, trip.id, { total_price: 60 });
      await addBudgetItemPayer(orm, item.id, guestId, 60);
      broadcastMock.mockClear();
      const result = await h.client.callTool({ name: 'delete_trip_guest', arguments: { tripId: trip.id, guestId } });
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result.content)).toContain(GUEST_HAS_PAYMENTS);
      expect(await findRow(orm, Users, { id: guestId })).not.toBeNull();
      expect(broadcastMock).not.toHaveBeenCalledWith(trip.id, 'member:removed', expect.anything());
      expect(broadcastMock).not.toHaveBeenCalledWith(trip.id, 'budget:updated', expect.anything());
    });
  });

  it('will not delete a guest of another trip', async () => {
    const { user: owner } = await makeUser(orm);
    const ownTrip = await makeTrip(orm, owner.id);
    const otherTrip = await makeTrip(orm, owner.id);
    await withHarness(owner.id, async (h) => {
      const guestId = await makeGuest(h, otherTrip.id, 'Anna');
      const result = await h.client.callTool({
        name: 'delete_trip_guest',
        arguments: { tripId: ownTrip.id, guestId },
      });
      expect(result.isError).toBe(true);
      expect(await findRow(orm, Users, { id: guestId })).not.toBeNull();
    });
  });

  it('will not delete a real member through the guest route', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: collaborator } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, collaborator.id);
    await withHarness(owner.id, async (h) => {
      const result = await h.client.callTool({
        name: 'delete_trip_guest',
        arguments: { tripId: trip.id, guestId: collaborator.id },
      });
      expect(result.isError).toBe(true);
      expect(await findRow(orm, Users, { id: collaborator.id })).not.toBeNull();
    });
  });

  it('returns error when a member who is not the owner tries to delete', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: collaborator } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, collaborator.id);
    let guestId = 0;
    await withHarness(owner.id, async (h) => {
      guestId = await makeGuest(h, trip.id, 'Anna');
    });
    await withHarness(collaborator.id, async (h) => {
      const result = await h.client.callTool({
        name: 'delete_trip_guest',
        arguments: { tripId: trip.id, guestId },
      });
      expect(result.isError).toBe(true);
      expect(await findRow(orm, Users, { id: guestId })).not.toBeNull();
    });
  });

  it('blocks demo user', async () => {
    process.env.DEMO_MODE = 'true';
    const { user } = await makeUser(orm, { email: 'demo@nomad.app' });
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'delete_trip_guest',
        arguments: { tripId: trip.id, guestId: 1 },
      });
      expect(result.isError).toBe(true);
    });
  });
});

// ---------------------------------------------------------------------------
// The guest routes carry TripOwnerGuard, which deliberately does NOT consult the
// permission matrix: handing a trip over and creating or deleting guests are the
// things a collaborator must never do, however generously the trip is configured.
// Lowering member_manage moves add/remove_trip_member and must move nothing here.
// ---------------------------------------------------------------------------

describe('Guest tools stay owner-only', () => {
  it('refuses a collaborator all three guest tools even with member_manage at trip_member', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: collaborator } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, collaborator.id);
    let guestId = 0;
    await withHarness(owner.id, async (h) => {
      guestId = await makeGuest(h, trip.id, 'Anna');
    });

    await setPermission('member_manage', 'trip_member');
    await withHarness(collaborator.id, async (h) => {
      expect(
        (
          await h.client.callTool({
            name: 'create_trip_guest',
            arguments: { tripId: trip.id, name: 'Bea' },
          })
        ).isError,
      ).toBe(true);
      expect(
        (
          await h.client.callTool({
            name: 'rename_trip_guest',
            arguments: { tripId: trip.id, guestId, name: 'Renamed' },
          })
        ).isError,
      ).toBe(true);
      expect(
        (
          await h.client.callTool({
            name: 'delete_trip_guest',
            arguments: { tripId: trip.id, guestId },
          })
        ).isError,
      ).toBe(true);
    });

    const row = await userRow(guestId);
    expect(row.display_name).toBe('Anna');
    expect(await countRows(orm, Users, { is_guest: 1 })).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// The roster use cases REST shares (TripMemberWritesService): what each tool
// sends besides its member event.
// ---------------------------------------------------------------------------

describe('Roster writes, as REST makes them', () => {
  it('MCP-MEMBERS-001: add_trip_member sends the invitation the planner sends, naming the inviter by name', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: invitee } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    const send = vi
      .spyOn((await bootTestApp(realtime)).get(NotificationsService), 'send')
      .mockResolvedValue({ attempted: 0, delivered: 0 });
    try {
      await withHarness(owner.id, async (h) => {
        await h.client.callTool({ name: 'add_trip_member', arguments: { tripId: trip.id, identifier: invitee.email } });
      });
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'trip_invite',
          actorId: owner.id,
          scope: 'user',
          targetId: invitee.id,
          params: expect.objectContaining({ actor: owner.username, invitee: invitee.email, tripId: String(trip.id) }),
        }),
      );
    } finally {
      send.mockRestore();
    }
  });

  it('MCP-MEMBERS-002: rename_trip_guest tells the room the new name, and nothing else of the row', async () => {
    const { user: owner } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await withHarness(owner.id, async (h) => {
      const guestId = await makeGuest(h, trip.id, 'Anna');
      broadcastMock.mockClear();
      await h.client.callTool({
        name: 'rename_trip_guest',
        arguments: { tripId: trip.id, guestId, name: ' Anna B. ' },
      });
      expect(broadcastMock.mock.calls).toEqual([
        [trip.id, 'member:updated', { member: { id: guestId, username: 'Anna B.' }, _source: 'mcp' }],
      ]);
    });
  });

  it('MCP-MEMBERS-003: delete_trip_guest sends each expense the guest shared again, split among the rest, after the member', async () => {
    const { user: owner } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await withHarness(owner.id, async (h) => {
      const guestId = await makeGuest(h, trip.id, 'Anna');
      const shared = await makeBudgetItem(orm, trip.id, { total_price: 60 });
      await addBudgetItemMember(orm, shared.id, owner.id);
      await addBudgetItemMember(orm, shared.id, guestId);
      await makeBudgetItem(orm, trip.id, { total_price: 10 });
      broadcastMock.mockClear();
      await h.client.callTool({ name: 'delete_trip_guest', arguments: { tripId: trip.id, guestId } });
      expect(broadcastMock.mock.calls.map((call) => call[1])).toEqual(['member:removed', 'budget:updated']);
      const [, , payload] = broadcastMock.mock.calls[1];
      const item = payload.item as { id: number; members: { user_id: number }[] };
      expect(item.id).toBe(shared.id);
      expect(item.members.map((m) => m.user_id)).toEqual([owner.id]);
    });
  });

  it('MCP-MEMBERS-004: delete_trip_guest also sends an expense the guest was only the legacy payer of, cleared', async () => {
    const { user: owner } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await withHarness(owner.id, async (h) => {
      const guestId = await makeGuest(h, trip.id, 'Anna');
      const legacy = await makeBudgetItem(orm, trip.id, { total_price: 40 });
      await updateRows(orm, BudgetItems, { id: legacy.id }, { paidByUser: guestId });
      broadcastMock.mockClear();
      await h.client.callTool({ name: 'delete_trip_guest', arguments: { tripId: trip.id, guestId } });
      expect(broadcastMock.mock.calls.map((call) => call[1])).toEqual(['member:removed', 'budget:updated']);
      const item = broadcastMock.mock.calls[1][2].item as { id: number; paid_by_user_id: number | null };
      expect(item.id).toBe(legacy.id);
      expect(item.paid_by_user_id).toBeNull();
    });
  });
});
