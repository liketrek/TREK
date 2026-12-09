/**
 * Unit tests for the packing MCP surface (PackingMcp, DI-discovered):
 * create_packing_item, update_packing_item, toggle_packing_item,
 * delete_packing_item, set_packing_item_sharing, list_packing_items, plus the two bag fields that
 * drive the fill bar, the registration-time scope/addon gating and the
 * trek://trips/{tripId}/packing + .../packing/bags resources (moved from the
 * legacy registerResources — see resources.test.ts). The advanced tools live
 * in tools-packing-advanced.test.ts.
 *
 * All of it attaches via the nest-mcp registry inside registerTools, so every
 * harness here keeps withTools on (the resources are NOT registered by the
 * legacy registerResources fan-out anymore).
 */
import { ADDON_IDS } from '../../../src/addons';
import { PackingBags } from '../../../src/db/entities/PackingBags.entity';
import { PackingItems } from '../../../src/db/entities/PackingItems.entity';
import { PermissionsService } from '../../../src/nest/permissions/permissions.service';
import { inContext } from '../../helpers/factories/context';
import {
  addPackingBagMembers,
  addPackingItemRecipients,
  makePackingBag,
  makePackingItem,
} from '../../helpers/factories/packing';
import { countRows, findRow, insertRow, updateRows } from '../../helpers/factories/rows';
import { setAddonEnabled, setAppSetting, setTripAddon } from '../../helpers/factories/settings';
import { addTripMember, makeTrip } from '../../helpers/factories/trips';
import { makeUser } from '../../helpers/factories/users';
import { FakeRealtimeService } from '../../helpers/fake-realtime';
import { createMcpHarness, parseToolResult, parseResourceResult, type McpHarness } from '../../helpers/mcp-harness';
import { resetDatabase } from '../../helpers/reset-database';
import { bootTestApp } from '../../helpers/test-app';
import { MikroORM } from '@mikro-orm/core';

import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';

const realtime = new FakeRealtimeService();
const broadcastMock = realtime.broadcastMock;

let orm: MikroORM;

beforeAll(async () => {
  orm = (await bootTestApp(realtime)).get(MikroORM);
});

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

/** The text of a failed call, including the SDK's own schema-validation refusals
 *  (which come back as an error result, not a rejection). */
const errorText = (result: unknown) =>
  ((result as { content?: { text?: string }[] }).content ?? []).map((c) => c.text ?? '').join(' ');

// ---------------------------------------------------------------------------
// create_packing_item
// ---------------------------------------------------------------------------

describe('Tool: create_packing_item', () => {
  it('creates a packing item', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_packing_item',
        arguments: { tripId: trip.id, name: 'Passport', category: 'Documents' },
      });
      const data = parseToolResult(result) as any;
      expect(data.item.name).toBe('Passport');
      expect(data.item.category).toBe('Documents');
      expect(data.item.checked).toBe(0);
    });
  });

  it('defaults category to "General"', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_packing_item',
        arguments: { tripId: trip.id, name: 'Sunscreen' },
      });
      const data = parseToolResult(result) as any;
      expect(data.item.category).toBe('General');
    });
  });

  it('broadcasts packing:created event', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      await h.client.callTool({ name: 'create_packing_item', arguments: { tripId: trip.id, name: 'Hat' } });
      expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'packing:created', expect.any(Object));
    });
  });

  it('returns access denied for non-member', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, other.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_packing_item',
        arguments: { tripId: trip.id, name: 'X' },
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
        name: 'create_packing_item',
        arguments: { tripId: trip.id, name: 'X' },
      });
      expect(result.isError).toBe(true);
    });
  });
});

// ---------------------------------------------------------------------------
// create_packing_item: the sharing tiers and the pre-checked flag (#858)
//
// A tool-made item used to land on the Common list whatever was asked for:
// there was no way to say "this is mine" or "I'm bringing it for these two",
// which is the whole three-tier model the REST route has taken since #858.
// ---------------------------------------------------------------------------

const itemRow = async (id: number) => (await findRow(orm, PackingItems, { id }))!;

/** The id of the item a create call just made, typed rather than cast wide open. */
const createdItemId = (result: Parameters<typeof parseToolResult>[0]) =>
  (parseToolResult(result) as { item: { id: number } }).item.id;

const recipientIds = async (itemId: number) =>
  (await inContext(orm, (em) => em.getRepository(PackingItems).listRecipientsForItems([itemId])))
    .map((r) => r.user_id)
    .sort((a, b) => a - b);

describe('Tool: create_packing_item sharing', () => {
  it("puts a personal item on the caller's own list", async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_packing_item',
        arguments: { tripId: trip.id, name: 'Insulin pens', visibility: 'personal' },
      });
      const row = await itemRow(createdItemId(result));
      expect(row.is_private).toBe(1);
      expect(row.owner_id).toBe(user.id);
    });
  });

  it('records the recipients of a shared item and drops ids off the trip roster', async () => {
    const { user } = await makeUser(orm);
    const { user: mate } = await makeUser(orm);
    const { user: stranger } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await addTripMember(orm, trip.id, mate.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_packing_item',
        arguments: { tripId: trip.id, name: 'Sunscreen', visibility: 'shared', recipient_ids: [mate.id, stranger.id] },
      });
      const itemId = createdItemId(result);
      expect((await itemRow(itemId)).is_private).toBe(1);
      expect(await recipientIds(itemId)).toEqual([mate.id]);
    });
  });

  it('honours the legacy is_private flag', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_packing_item',
        arguments: { tripId: trip.id, name: 'Gift', is_private: true },
      });
      expect((await itemRow(createdItemId(result))).is_private).toBe(1);
    });
  });

  it('creates an already-checked item', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_packing_item',
        arguments: { tripId: trip.id, name: 'Charger', checked: true },
      });
      expect((await itemRow(createdItemId(result))).checked).toBe(1);
    });
  });

  it('keeps a personal item off the rest of the room', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'create_packing_item',
        arguments: { tripId: trip.id, name: 'Insulin pens', visibility: 'personal' },
      });
    });
    expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'packing:created', expect.any(Object), undefined, user.id);
    expect(broadcastMock).not.toHaveBeenCalledWith(trip.id, 'packing:created', expect.any(Object));
  });

  it('refuses a visibility tier that does not exist', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_packing_item',
        arguments: { tripId: trip.id, name: 'X', visibility: 'secret' },
      });
      expect(result.isError).toBe(true);
      expect(errorText(result)).toContain('visibility');
    });
  });
});

// ---------------------------------------------------------------------------
// create_packing_item: bag, quantity, weight in one write (#2154)
//
// The tool used to inherit the create schema's gap: an assistant could not
// give a new item a weight or put it in a bag without a second write.
// ---------------------------------------------------------------------------

describe('Tool: create_packing_item bag, quantity, weight (#2154)', () => {
  it('creates the item with its bag, quantity and weight in one write', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const { id: bagId } = await makePackingBag(orm, trip.id, { name: 'Carry-On' });
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_packing_item',
        arguments: { tripId: trip.id, name: 'Tent', bag_id: bagId, quantity: 3, weight_grams: 250 },
      });
      const row = await itemRow(createdItemId(result));
      expect(row.bag_id).toBe(bagId);
      expect(row.quantity).toBe(3);
      expect(row.weight_grams).toBe(250);
    });
  });

  it('refuses a bag from another trip, inserting nothing', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const otherTrip = await makeTrip(orm, user.id);
    const { id: foreignBag } = await makePackingBag(orm, otherTrip.id, { name: 'Foreign' });
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_packing_item',
        arguments: { tripId: trip.id, name: 'Tent', bag_id: foreignBag },
      });
      expect(result.isError).toBe(true);
      expect(errorText(result)).toContain('Bag not found');
    });
    expect(await countRows(orm, PackingItems, { trip: trip.id })).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// update_packing_item
// ---------------------------------------------------------------------------

describe('Tool: update_packing_item', () => {
  it('updates packing item name and category', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id, { name: 'Old', category: 'Clothes' });
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, name: 'New Name', category: 'Electronics' },
      });
      const data = parseToolResult(result) as any;
      expect(data.item.name).toBe('New Name');
      expect(data.item.category).toBe('Electronics');
    });
  });

  it('counts packed pieces like the REST route does (#2296)', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id, { name: 'Shirts' });
    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, quantity: 4 },
      });
      const partial = parseToolResult(
        await h.client.callTool({
          name: 'update_packing_item',
          arguments: { tripId: trip.id, itemId: item.id, packed_quantity: 3 },
        }),
      ) as any;
      expect(partial.item).toMatchObject({ packed_quantity: 3, checked: 0 });
      const full = parseToolResult(
        await h.client.callTool({
          name: 'update_packing_item',
          arguments: { tripId: trip.id, itemId: item.id, packed_quantity: 4 },
        }),
      ) as any;
      expect(full.item).toMatchObject({ packed_quantity: null, checked: 1 });
    });
  });

  it('broadcasts packing:updated event', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, name: 'Updated' },
      });
      expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'packing:updated', expect.any(Object));
    });
  });

  it('returns error for item not found', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: 99999, name: 'X' },
      });
      expect(result.isError).toBe(true);
    });
  });

  it('returns access denied for non-member', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, other.id);
    const item = await makePackingItem(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, name: 'X' },
      });
      expect(result.isError).toBe(true);
    });
  });
});

// ---------------------------------------------------------------------------
// update_packing_item: bag, quantity, weight and privacy
//
// The tool could only rename and recategorise, so an assistant could not put an
// item in a bag at all once it existed: bag assignment was reachable only at
// bulk_import_packing time, by bag name.
// ---------------------------------------------------------------------------

describe('Tool: update_packing_item bag, quantity, weight, privacy', () => {
  const makeBag = async (tripId: number, name = 'Carry-On') => (await makePackingBag(orm, tripId, { name })).id;

  it('moves an item into a bag', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    const bagId = await makeBag(trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, bag_id: bagId },
      });
      expect(result.isError).toBeFalsy();
      expect((await itemRow(item.id)).bag_id).toBe(bagId);
    });
  });

  it('takes an item out of its bag with an explicit null', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    const bagId = await makeBag(trip.id);
    await updateRows(orm, PackingItems, { id: item.id }, { bag: bagId });
    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, bag_id: null },
      });
      expect((await itemRow(item.id)).bag_id).toBeNull();
    });
  });

  it('sets the quantity', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, quantity: 3 },
      });
      expect((await itemRow(item.id)).quantity).toBe(3);
    });
  });

  it('sets and clears the weight', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, weight_grams: 850 },
      });
      expect((await itemRow(item.id)).weight_grams).toBe(850);

      await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, weight_grams: null },
      });
      expect((await itemRow(item.id)).weight_grams).toBeNull();
    });
  });

  it('leaves the bag alone when the key is omitted', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    const bagId = await makeBag(trip.id);
    await updateRows(orm, PackingItems, { id: item.id }, { bag: bagId });
    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, name: 'Renamed' },
      });
      expect((await itemRow(item.id)).bag_id).toBe(bagId);
    });
  });

  it("takes a common item onto the caller's own list, and off everyone else's screen", async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, is_private: true },
      });
    });
    const row = await itemRow(item.id);
    expect(row.is_private).toBe(1);
    // An unowned item is claimed by whoever privatizes it, or the visibility
    // filter would have nobody to match.
    expect(row.owner_id).toBe(user.id);
    expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'packing:deleted', expect.any(Object));
    expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'packing:created', expect.any(Object), undefined, user.id);
  });

  it('hands a private item back to the room when it goes common again', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    await updateRows(orm, PackingItems, { id: item.id }, { is_private: 1, owner: user.id });
    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, is_private: false },
      });
    });
    expect((await itemRow(item.id)).is_private).toBe(0);
    // Created first: the members who never had the row cannot apply an update to it.
    expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'packing:created', expect.any(Object));
    expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'packing:updated', expect.any(Object));
  });

  it('refuses a bag id that is not a number', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, bag_id: 'carry-on' },
      });
      expect(result.isError).toBe(true);
      expect(errorText(result)).toContain('bag_id');
      expect((await itemRow(item.id)).bag_id).toBeNull();
    });
  });

  it('refuses a bag from another trip (#2154)', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const otherTrip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    const foreignBag = await makeBag(otherTrip.id, 'Foreign');
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, bag_id: foreignBag },
      });
      expect(result.isError).toBe(true);
      expect(errorText(result)).toContain('Bag not found');
      expect((await itemRow(item.id)).bag_id).toBeNull();
    });
  });
});

// ---------------------------------------------------------------------------
// set_packing_item_sharing (#858): the tool the surface never had
// ---------------------------------------------------------------------------

describe('Tool: set_packing_item_sharing', () => {
  it("moves a common item onto the caller's own list", async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'set_packing_item_sharing',
        arguments: { tripId: trip.id, itemId: item.id, visibility: 'personal' },
      });
      expect(result.isError).toBeFalsy();
    });
    const row = await itemRow(item.id);
    expect(row.is_private).toBe(1);
    expect(row.owner_id).toBe(user.id);
  });

  it('shares an item with named members and drops ids off the trip roster', async () => {
    const { user } = await makeUser(orm);
    const { user: mate } = await makeUser(orm);
    const { user: stranger } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await addTripMember(orm, trip.id, mate.id);
    const item = await makePackingItem(orm, trip.id);
    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'set_packing_item_sharing',
        arguments: { tripId: trip.id, itemId: item.id, visibility: 'shared', recipient_ids: [mate.id, stranger.id] },
      });
    });
    expect((await itemRow(item.id)).is_private).toBe(1);
    expect(await recipientIds(item.id)).toEqual([mate.id]);
  });

  it('returns an item to the common list and forgets its recipients', async () => {
    const { user } = await makeUser(orm);
    const { user: mate } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await addTripMember(orm, trip.id, mate.id);
    const item = await makePackingItem(orm, trip.id);
    await updateRows(orm, PackingItems, { id: item.id }, { is_private: 1, owner: user.id });
    await addPackingItemRecipients(orm, item.id, [mate.id]);
    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'set_packing_item_sharing',
        arguments: { tripId: trip.id, itemId: item.id, visibility: 'common' },
      });
    });
    expect((await itemRow(item.id)).is_private).toBe(0);
    expect(await recipientIds(item.id)).toEqual([]);
  });

  it("rebuilds the room's view: gone for everyone, back for the people who may see it", async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'set_packing_item_sharing',
        arguments: { tripId: trip.id, itemId: item.id, visibility: 'personal' },
      });
    });
    expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'packing:deleted', expect.any(Object));
    expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'packing:created', expect.any(Object), undefined, user.id);
    // Exactly what the REST route sends: who sees an item moves no bag weight,
    // so the bag-totals ping the tool used to add is gone.
    expect(broadcastMock.mock.calls.map((c) => c[1])).toEqual(['packing:deleted', 'packing:created']);
  });

  it('lets only the owner change sharing', async () => {
    const { user } = await makeUser(orm);
    const { user: mate } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await addTripMember(orm, trip.id, mate.id);
    const item = await makePackingItem(orm, trip.id);
    await updateRows(orm, PackingItems, { id: item.id }, { owner: mate.id });
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'set_packing_item_sharing',
        arguments: { tripId: trip.id, itemId: item.id, visibility: 'personal' },
      });
      expect(result.isError).toBe(true);
    });
    expect((await itemRow(item.id)).is_private).toBe(0);
  });

  it('returns error for item not found', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'set_packing_item_sharing',
        arguments: { tripId: trip.id, itemId: 99999, visibility: 'personal' },
      });
      expect(result.isError).toBe(true);
    });
  });

  it('returns access denied for non-member', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, other.id);
    const item = await makePackingItem(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'set_packing_item_sharing',
        arguments: { tripId: trip.id, itemId: item.id, visibility: 'personal' },
      });
      expect(result.isError).toBe(true);
    });
    expect((await itemRow(item.id)).is_private).toBe(0);
  });

  it('blocks demo user', async () => {
    process.env.DEMO_MODE = 'true';
    const { user } = await makeUser(orm, { email: 'demo@nomad.app' });
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'set_packing_item_sharing',
        arguments: { tripId: trip.id, itemId: item.id, visibility: 'personal' },
      });
      expect(result.isError).toBe(true);
    });
  });

  it('refuses a visibility tier that does not exist', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'set_packing_item_sharing',
        arguments: { tripId: trip.id, itemId: item.id, visibility: 'nobody' },
      });
      expect(result.isError).toBe(true);
      expect(errorText(result)).toContain('visibility');
      expect((await itemRow(item.id)).is_private).toBe(0);
    });
  });
});

// ---------------------------------------------------------------------------
// update_packing_bag: weight limit and owner (the values behind the fill bar)
// ---------------------------------------------------------------------------

describe('Tool: update_packing_bag limit and owner', () => {
  const bagRow = async (id: number) => (await findRow(orm, PackingBags, { id }))!;

  const makeBag = async (tripId: number) => (await makePackingBag(orm, tripId, { name: 'Carry-On' })).id;

  it('sets a weight limit', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const bagId = await makeBag(trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'update_packing_bag',
        arguments: { tripId: trip.id, bagId, weight_limit_grams: 8000 },
      });
      expect(result.isError).toBeFalsy();
      expect((await bagRow(bagId)).weight_limit_grams).toBe(8000);
    });
  });

  it('lifts the limit with an explicit null', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const bagId = await makeBag(trip.id);
    await updateRows(orm, PackingBags, { id: bagId }, { weight_limit_grams: 8000 });
    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'update_packing_bag',
        arguments: { tripId: trip.id, bagId, weight_limit_grams: null },
      });
      expect((await bagRow(bagId)).weight_limit_grams).toBeNull();
    });
  });

  it('leaves the limit alone when the key is omitted', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const bagId = await makeBag(trip.id);
    await updateRows(orm, PackingBags, { id: bagId }, { weight_limit_grams: 8000 });
    await withHarness(user.id, async (h) => {
      await h.client.callTool({ name: 'update_packing_bag', arguments: { tripId: trip.id, bagId, name: 'Backpack' } });
      const row = await bagRow(bagId);
      expect(row.name).toBe('Backpack');
      expect(row.weight_limit_grams).toBe(8000);
    });
  });

  it('assigns the bag to a trip member', async () => {
    const { user } = await makeUser(orm);
    const { user: mate } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await addTripMember(orm, trip.id, mate.id);
    const bagId = await makeBag(trip.id);
    await withHarness(user.id, async (h) => {
      await h.client.callTool({ name: 'update_packing_bag', arguments: { tripId: trip.id, bagId, user_id: mate.id } });
      expect((await bagRow(bagId)).user_id).toBe(mate.id);
    });
  });

  it('leaves the bag unassigned for an id off the trip roster', async () => {
    const { user } = await makeUser(orm);
    const { user: stranger } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const bagId = await makeBag(trip.id);
    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'update_packing_bag',
        arguments: { tripId: trip.id, bagId, user_id: stranger.id },
      });
      expect((await bagRow(bagId)).user_id).toBeNull();
    });
  });

  it('refuses a weight limit that is not a number', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const bagId = await makeBag(trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'update_packing_bag',
        arguments: { tripId: trip.id, bagId, weight_limit_grams: '8kg' },
      });
      expect(result.isError).toBe(true);
      expect(errorText(result)).toContain('weight_limit_grams');
      expect((await bagRow(bagId)).weight_limit_grams).toBeNull();
    });
  });
});

// ---------------------------------------------------------------------------
// toggle_packing_item
// ---------------------------------------------------------------------------

describe('Tool: toggle_packing_item', () => {
  it('checks a packing item', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'toggle_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, checked: true },
      });
      const data = parseToolResult(result) as any;
      expect(data.item.checked).toBe(1);
    });
  });

  it('unchecks a packing item', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    await updateRows(orm, PackingItems, { id: item.id }, { checked: 1 });
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'toggle_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, checked: false },
      });
      const data = parseToolResult(result) as any;
      expect(data.item.checked).toBe(0);
    });
  });

  it('broadcasts packing:updated event', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'toggle_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, checked: true },
      });
      expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'packing:updated', expect.any(Object));
    });
  });

  it('returns error for item not found', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'toggle_packing_item',
        arguments: { tripId: trip.id, itemId: 99999, checked: true },
      });
      expect(result.isError).toBe(true);
    });
  });

  it('returns access denied for non-member', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, other.id);
    const item = await makePackingItem(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'toggle_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, checked: true },
      });
      expect(result.isError).toBe(true);
    });
  });
});

// ---------------------------------------------------------------------------
// delete_packing_item
// ---------------------------------------------------------------------------

describe('Tool: delete_packing_item', () => {
  it('deletes an existing packing item', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'delete_packing_item',
        arguments: { tripId: trip.id, itemId: item.id },
      });
      const data = parseToolResult(result) as any;
      expect(data.success).toBe(true);
      expect(await findRow(orm, PackingItems, { id: item.id })).toBeNull();
    });
  });

  it('broadcasts packing:deleted event', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    await withHarness(user.id, async (h) => {
      await h.client.callTool({ name: 'delete_packing_item', arguments: { tripId: trip.id, itemId: item.id } });
      expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'packing:deleted', expect.any(Object));
    });
  });

  it('returns error for item not found', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'delete_packing_item',
        arguments: { tripId: trip.id, itemId: 99999 },
      });
      expect(result.isError).toBe(true);
    });
  });

  it('returns access denied for non-member', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, other.id);
    const item = await makePackingItem(orm, trip.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'delete_packing_item',
        arguments: { tripId: trip.id, itemId: item.id },
      });
      expect(result.isError).toBe(true);
    });
  });
});

// ---------------------------------------------------------------------------
// list_packing_items
// ---------------------------------------------------------------------------

describe('Tool: list_packing_items', () => {
  it("PACKMCP-001: hides another member's own items; narrows to a category, a bag, no bag or a status", async () => {
    const { user } = await makeUser(orm);
    const { user: mate } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await addTripMember(orm, trip.id, mate.id);
    const { id: bagId } = await makePackingBag(orm, trip.id, { name: 'Carry-On' });
    const jacket = await makePackingItem(orm, trip.id, { name: 'Jacket', category: 'Clothes' });
    await makePackingItem(orm, trip.id, { name: 'Charger', category: 'Tech' });
    const diary = await makePackingItem(orm, trip.id, { name: 'Diary', category: 'Clothes' });
    await updateRows(orm, PackingItems, { id: jacket.id }, { bag: bagId, checked: 1 });
    await updateRows(orm, PackingItems, { id: diary.id }, { is_private: 1, owner: mate.id });

    await withHarness(user.id, async (h) => {
      const names = async (args: Record<string, unknown>) => {
        const result = await h.client.callTool({ name: 'list_packing_items', arguments: { tripId: trip.id, ...args } });
        const data = parseToolResult(result) as { items: Array<{ name: string }>; bags: Array<{ id: number }> };
        return { names: data.items.map((item) => item.name).sort(), bags: data.bags.map((bag) => bag.id) };
      };
      expect(await names({})).toEqual({ names: ['Charger', 'Jacket'], bags: [bagId] });
      expect((await names({ category: 'Clothes' })).names).toEqual(['Jacket']);
      expect((await names({ bag_id: bagId })).names).toEqual(['Jacket']);
      expect((await names({ bag_id: null })).names).toEqual(['Charger']);
      expect((await names({ status: 'open' })).names).toEqual(['Charger']);
      expect((await names({ status: 'packed' })).names).toEqual(['Jacket']);
    });
  });

  it('PACKMCP-002: answers a trip the user is not part of with the access-denied payload', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, other.id);
    await makePackingItem(orm, trip.id, { name: 'Jacket' });
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'list_packing_items', arguments: { tripId: trip.id } });
      expect(result.isError).toBe(true);
    });
  });
});

describe('Tool: set_packing_item_bringers', () => {
  function setBringers(h: McpHarness, tripId: number, itemId: number, userIds: number[]) {
    return h.client.callTool({
      name: 'set_packing_item_bringers',
      arguments: { tripId, itemId, user_ids: userIds },
    });
  }

  it('replaces the full selection and keeps the Common item and its other fields', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, member.id, owner.id);
    const item = await makePackingItem(orm, trip.id, { owner: owner.id, name: 'Tent', quantity: 2 });

    await withHarness(member.id, async (h) => {
      const both = parseToolResult(await setBringers(h, trip.id, item.id, [owner.id, member.id, member.id]));
      expect(both).toMatchObject({
        item: { owner_id: owner.id, contributors: [{ user_id: member.id }] },
      });
      expect(broadcastMock).toHaveBeenLastCalledWith(
        trip.id,
        'packing:updated',
        expect.objectContaining({ item: expect.objectContaining({ id: item.id }) }),
      );

      const one = parseToolResult(await setBringers(h, trip.id, item.id, [member.id]));
      expect(one).toMatchObject({
        item: {
          name: 'Tent',
          quantity: 2,
          is_private: 0,
          owner_id: null,
          contributors: [{ user_id: member.id }],
          recipients: [],
        },
      });

      const none = parseToolResult(await setBringers(h, trip.id, item.id, []));
      expect(none).toMatchObject({ item: { owner_id: null, contributors: [] } });
    });
  });

  it('serializes competing replacements and removes bringers when the item becomes private', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: first } = await makeUser(orm);
    const { user: second } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, first.id, owner.id);
    await addTripMember(orm, trip.id, second.id, owner.id);
    const item = await makePackingItem(orm, trip.id);

    await withHarness(owner.id, async (h) => {
      const replacements = await Promise.all([
        setBringers(h, trip.id, item.id, [first.id]),
        setBringers(h, trip.id, item.id, [second.id]),
      ]);
      for (const result of replacements) expect(result.isError).not.toBe(true);
      expect(parseToolResult(replacements[0])).toMatchObject({ item: { contributors: [{ user_id: first.id }] } });
      expect(parseToolResult(replacements[1])).toMatchObject({ item: { contributors: [{ user_id: second.id }] } });

      const restricted = await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, is_private: true },
      });
      expect(parseToolResult(restricted)).toMatchObject({ item: { is_private: 1, contributors: [] } });
      expect(broadcastMock).toHaveBeenLastCalledWith(
        trip.id,
        'packing:created',
        expect.objectContaining({ item: expect.objectContaining({ is_private: 1 }) }),
        undefined,
        owner.id,
      );
    });
  });

  it('validates every bringer before changing the current selection', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: outsider } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    const item = await makePackingItem(orm, trip.id, { owner: owner.id });

    await withHarness(owner.id, async (h) => {
      const result = await setBringers(h, trip.id, item.id, [outsider.id]);
      expect(result.isError).toBe(true);
      expect(errorText(result)).toContain('Every bringer must be a trip member');
    });
    expect((await itemRow(item.id)).owner_id).toBe(owner.id);
    expect(broadcastMock).not.toHaveBeenCalled();
  });

  it('keeps a bringer who left the trip when the selection names them again', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: leaver } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const { user: outsider } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, member.id, owner.id);
    const item = await makePackingItem(orm, trip.id, { owner: leaver.id, name: 'Stove' });

    await withHarness(owner.id, async (h) => {
      const kept = parseToolResult(await setBringers(h, trip.id, item.id, [leaver.id, member.id]));
      expect(kept).toMatchObject({ item: { owner_id: leaver.id, contributors: [{ user_id: member.id }] } });
      expect((await setBringers(h, trip.id, item.id, [leaver.id, outsider.id])).isError).toBe(true);
    });
  });

  it('refuses private items and items on a different trip', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const other = await makeTrip(orm, user.id);
    const personal = await makePackingItem(orm, trip.id, { is_private: 1, owner: user.id });
    const outsideTrip = await makePackingItem(orm, other.id, { owner: user.id });

    await withHarness(user.id, async (h) => {
      expect((await setBringers(h, trip.id, personal.id, [])).isError).toBe(true);
      expect((await setBringers(h, trip.id, outsideTrip.id, [])).isError).toBe(true);
    });
    expect(broadcastMock).not.toHaveBeenCalled();
  });

  it('requires the configured packing edit permission', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, member.id, owner.id);
    const item = await makePackingItem(orm, trip.id, { owner: owner.id });
    const permissions = (await bootTestApp(realtime)).get(PermissionsService);
    await setAppSetting(orm, 'perm_packing_edit', 'trip_owner');
    await permissions.invalidatePermissionsCache();

    try {
      await withHarness(member.id, async (h) => {
        const result = await setBringers(h, trip.id, item.id, [member.id]);
        expect(result.isError).toBe(true);
        expect(errorText(result)).toContain('You do not have permission');
      });
      expect(broadcastMock).not.toHaveBeenCalled();
    } finally {
      await setAppSetting(orm, 'perm_packing_edit', 'trip_member');
      await permissions.invalidatePermissionsCache();
    }
  });

  it('respects the target trip addon switch', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id, { owner: user.id });
    await setTripAddon(orm, trip.id, ADDON_IDS.PACKING, false);

    await withHarness(user.id, async (h) => {
      const result = await setBringers(h, trip.id, item.id, []);
      expect(result.isError).toBe(true);
      expect(errorText(result)).toMatch(/Packing addon is not enabled/i);
    });
    expect(broadcastMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// owner_id: who brings an item (#3321)
//
// An item made through MCP always named the token holder as its bringer, so a
// list built for a group trip showed one person bringing everything.
// ---------------------------------------------------------------------------

describe('Packing tools — owner_id (#3321)', () => {
  async function groupTrip() {
    const { user: owner } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const { user: outsider } = await makeUser(orm);
    const trip = await makeTrip(orm, owner.id);
    await addTripMember(orm, trip.id, member.id, owner.id);
    return { owner, member, outsider, trip };
  }

  it('create_packing_item puts a trip member down as the bringer', async () => {
    const { owner, member, trip } = await groupTrip();
    await withHarness(owner.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_packing_item',
        arguments: { tripId: trip.id, name: 'Tent', owner_id: member.id },
      });
      expect(parseToolResult(result)).toMatchObject({
        item: { owner_id: member.id, owner_username: member.username, is_private: 0 },
      });
      expect((await itemRow(createdItemId(result))).owner_id).toBe(member.id);
    });
  });

  it('create_packing_item refuses an owner who is not on the trip and writes nothing', async () => {
    const { owner, outsider, trip } = await groupTrip();
    await withHarness(owner.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_packing_item',
        arguments: { tripId: trip.id, name: 'Tent', owner_id: outsider.id },
      });
      expect(result.isError).toBe(true);
      expect(errorText(result)).toContain('The owner must be a trip member');
    });
    expect(await countRows(orm, PackingItems, { trip: trip.id })).toBe(0);
    expect(broadcastMock).not.toHaveBeenCalled();
  });

  it.each([{ visibility: 'personal' }, { visibility: 'shared', recipient_ids: [] as number[] }, { is_private: true }])(
    'create_packing_item keeps a restricted item to the caller, never another member (%j)',
    async (privacy) => {
      const { owner, member, trip } = await groupTrip();
      await withHarness(owner.id, async (h) => {
        const result = await h.client.callTool({
          name: 'create_packing_item',
          arguments: { tripId: trip.id, name: 'Sunscreen', owner_id: member.id, ...privacy },
        });
        expect(result.isError).toBe(true);
        expect(errorText(result)).toContain('A private item can only be created on your own list');
      });
      expect(await countRows(orm, PackingItems, { trip: trip.id })).toBe(0);
      expect(broadcastMock).not.toHaveBeenCalled();
    },
  );

  it('create_packing_item keeps a shared item off its owner as a recipient', async () => {
    const { owner, member, trip } = await groupTrip();
    await withHarness(owner.id, async (h) => {
      const result = await h.client.callTool({
        name: 'create_packing_item',
        arguments: {
          tripId: trip.id,
          name: 'Sunscreen',
          owner_id: owner.id,
          visibility: 'shared',
          recipient_ids: [owner.id, member.id],
        },
      });
      const itemId = createdItemId(result);
      expect((await itemRow(itemId)).owner_id).toBe(owner.id);
      expect(await recipientIds(itemId)).toEqual([member.id]);
    });
  });

  it('bulk_import_packing sets the bringer per item and defaults to the caller', async () => {
    const { owner, member, trip } = await groupTrip();
    await withHarness(owner.id, async (h) => {
      const result = await h.client.callTool({
        name: 'bulk_import_packing',
        arguments: {
          tripId: trip.id,
          items: [{ name: 'Stove', bag: "Member's bag", owner_id: member.id }, { name: 'Map' }],
        },
      });
      const data = parseToolResult(result) as { items: { name: string; owner_id: number }[] };
      expect(data.items.map((i) => [i.name, i.owner_id])).toEqual([
        ['Stove', member.id],
        ['Map', owner.id],
      ]);
    });
  });

  it('bulk_import_packing refuses an owner off the trip before importing anything', async () => {
    const { owner, outsider, trip } = await groupTrip();
    await withHarness(owner.id, async (h) => {
      const result = await h.client.callTool({
        name: 'bulk_import_packing',
        arguments: { tripId: trip.id, items: [{ name: 'Map' }, { name: 'Stove', owner_id: outsider.id }] },
      });
      expect(result.isError).toBe(true);
      expect(errorText(result)).toContain('The owner must be a trip member');
    });
    expect(await countRows(orm, PackingItems, { trip: trip.id })).toBe(0);
  });

  it('update_packing_item hands a Common item to another member, who stops being a co-bringer', async () => {
    const { owner, member, trip } = await groupTrip();
    const item = await makePackingItem(orm, trip.id, { owner: owner.id, name: 'Tent' });
    await withHarness(owner.id, async (h) => {
      await h.client.callTool({
        name: 'set_packing_item_bringers',
        arguments: { tripId: trip.id, itemId: item.id, user_ids: [owner.id, member.id] },
      });
      const result = await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, owner_id: member.id },
      });
      expect(parseToolResult(result)).toMatchObject({
        item: { name: 'Tent', is_private: 0, owner_id: member.id, contributors: [] },
      });
      expect(broadcastMock).toHaveBeenLastCalledWith(
        trip.id,
        'packing:updated',
        expect.objectContaining({ item: expect.objectContaining({ owner_id: member.id }) }),
      );
    });
  });

  it('update_packing_item refuses an owner off the trip and leaves the item alone', async () => {
    const { owner, outsider, trip } = await groupTrip();
    const item = await makePackingItem(orm, trip.id, { owner: owner.id, name: 'Tent' });
    await withHarness(owner.id, async (h) => {
      const result = await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, name: 'Big tent', owner_id: outsider.id },
      });
      expect(result.isError).toBe(true);
      expect(errorText(result)).toContain('The owner must be a trip member');
    });
    const row = await itemRow(item.id);
    expect(row.owner_id).toBe(owner.id);
    expect(row.name).toBe('Tent');
    expect(broadcastMock).not.toHaveBeenCalled();
  });

  it('update_packing_item hands a personal item over: it leaves the old owner and reaches the new one', async () => {
    const { owner, member, trip } = await groupTrip();
    const item = await makePackingItem(orm, trip.id, { owner: owner.id, is_private: 1, name: 'Charger' });
    await addPackingItemRecipients(orm, item.id, [member.id]);
    await withHarness(owner.id, async (h) => {
      const result = await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, owner_id: member.id },
      });
      expect(parseToolResult(result)).toMatchObject({ item: { is_private: 1, owner_id: member.id, recipients: [] } });
    });
    // Off every screen first, then back for the one person who may see it now.
    expect(broadcastMock.mock.calls.map((c) => [c[1], c[4]])).toEqual([
      ['packing:deleted', undefined],
      ['packing:created', member.id],
    ]);
  });

  it('update_packing_item lets only its owner hand over a restricted item', async () => {
    const { owner, member, trip } = await groupTrip();
    const item = await makePackingItem(orm, trip.id, { owner: owner.id, is_private: 1, name: 'Charger' });
    await addPackingItemRecipients(orm, item.id, [member.id]);
    await withHarness(member.id, async (h) => {
      const result = await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, owner_id: member.id },
      });
      expect(result.isError).toBe(true);
      expect(errorText(result)).toContain('Only the owner can hand over a private item');
    });
    expect((await itemRow(item.id)).owner_id).toBe(owner.id);
    expect(broadcastMock).not.toHaveBeenCalled();
  });

  it('update_packing_item refuses to make a Common item of another member private while handing it over', async () => {
    const { owner, member, trip } = await groupTrip();
    const item = await makePackingItem(orm, trip.id, { owner: owner.id, name: 'Tent' });
    await withHarness(member.id, async (h) => {
      const result = await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, is_private: true, owner_id: member.id },
      });
      expect(result.isError).toBe(true);
      expect(errorText(result)).toContain('Only the owner can hand over a private item');
    });
    const row = await itemRow(item.id);
    expect(row.owner_id).toBe(owner.id);
    expect(row.is_private).toBe(0);
    expect(broadcastMock).not.toHaveBeenCalled();
  });

  it('update_packing_item lets the owner make a Common item private and hand it over in one call', async () => {
    const { owner, member, trip } = await groupTrip();
    const item = await makePackingItem(orm, trip.id, { owner: owner.id, name: 'Tent' });
    await withHarness(owner.id, async (h) => {
      const result = await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, is_private: true, owner_id: member.id },
      });
      expect(parseToolResult(result)).toMatchObject({ item: { is_private: 1, owner_id: member.id } });
    });
  });

  it('update_packing_item refuses to make an unowned Common item private for another member', async () => {
    const { owner, member, trip } = await groupTrip();
    const item = await makePackingItem(orm, trip.id, { name: 'Tent' });
    await withHarness(owner.id, async (h) => {
      const result = await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, is_private: true, owner_id: member.id },
      });
      expect(result.isError).toBe(true);
      expect(errorText(result)).toContain('Only the owner can hand over a private item');
    });
    const row = await itemRow(item.id);
    expect(row.owner_id).toBeNull();
    expect(row.is_private).toBe(0);
    expect(broadcastMock).not.toHaveBeenCalled();
  });

  it("update_packing_item refuses to make another member's Common item private", async () => {
    const { owner, member, trip } = await groupTrip();
    const item = await makePackingItem(orm, trip.id, { owner: owner.id, name: 'Tent' });
    await withHarness(member.id, async (h) => {
      const result = await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, is_private: true },
      });
      expect(result.isError).toBe(true);
      expect(errorText(result)).toContain('Only the owner can make an item private');
    });
    const row = await itemRow(item.id);
    expect(row.owner_id).toBe(owner.id);
    expect(row.is_private).toBe(0);
    expect(broadcastMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Scope gating (packing read/write, registration-time)
// ---------------------------------------------------------------------------

describe('Packing tools — scope gating', () => {
  const READ_TOOLS = [
    'list_packing_items',
    'list_packing_bags',
    'get_packing_category_assignees',
    'list_packing_templates',
  ];
  const WRITE_TOOLS = [
    'create_packing_item',
    'toggle_packing_item',
    'delete_packing_item',
    'update_packing_item',
    'reorder_packing_items',
    'create_packing_bag',
    'update_packing_bag',
    'delete_packing_bag',
    'set_bag_members',
    'set_packing_category_assignees',
    'apply_packing_template',
    'save_packing_template',
    'delete_packing_template',
    'bulk_import_packing',
    'set_packing_item_sharing',
    'set_packing_item_bringers',
  ];

  async function listToolNames(userId: number, scopes: string[] | null): Promise<string[]> {
    const h = await createMcpHarness({ realtime, userId, withResources: false, scopes });
    try {
      return (await h.client.listTools()).tools.map((t) => t.name);
    } finally {
      await h.cleanup();
    }
  }

  it('registers all packing tools with null scopes (full access)', async () => {
    const { user } = await makeUser(orm);
    const names = await listToolNames(user.id, null);
    for (const tool of [...READ_TOOLS, ...WRITE_TOOLS]) expect(names).toContain(tool);
  });

  it('registers only the read tools with packing:read', async () => {
    const { user } = await makeUser(orm);
    const names = await listToolNames(user.id, ['packing:read']);
    for (const tool of READ_TOOLS) expect(names).toContain(tool);
    for (const tool of WRITE_TOOLS) expect(names).not.toContain(tool);
  });

  it('registers no packing tools for an unrelated scope', async () => {
    const { user } = await makeUser(orm);
    const names = await listToolNames(user.id, ['budget:read']);
    for (const tool of [...READ_TOOLS, ...WRITE_TOOLS]) expect(names).not.toContain(tool);
  });
});

// ---------------------------------------------------------------------------
// Addon gating (packing addon, the legacy whole-registrar early return —
// now the `when` predicate on every PackingMcp entry)
// ---------------------------------------------------------------------------

describe('Packing tools — packing addon gating', () => {
  it('registers nothing (tools or resources) when the packing addon is disabled', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await setAddonEnabled(orm, ADDON_IDS.PACKING, false);
    try {
      await withHarness(user.id, async (h) => {
        const names = (await h.client.listTools()).tools.map((t) => t.name);
        expect(names).not.toContain('create_packing_item');
        expect(names).not.toContain('list_packing_bags');
        await expect(h.client.readResource({ uri: `trek://trips/${trip.id}/packing` })).rejects.toThrow();
        await expect(h.client.readResource({ uri: `trek://trips/${trip.id}/packing/bags` })).rejects.toThrow();
      });
    } finally {
      await setAddonEnabled(orm, ADDON_IDS.PACKING, true);
    }
  });
});

// ---------------------------------------------------------------------------
// trek://trips/{tripId}/packing resource (moved from the legacy registerResources)
// ---------------------------------------------------------------------------

describe('Resource: trek://trips/{tripId}/packing', () => {
  it('returns packing items for a trip', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await makePackingItem(orm, trip.id, { name: 'Passport' });
    await withHarness(user.id, async (h) => {
      const result = await h.client.readResource({ uri: `trek://trips/${trip.id}/packing` });
      const items = parseResourceResult(result) as { name: string }[];
      expect(items).toHaveLength(1);
      expect(items[0].name).toBe('Passport');
    });
  });

  it("hides another member's private items from the requesting user (#858)", async () => {
    const { user } = await makeUser(orm);
    const { user: owner } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    await insertRow(orm, PackingItems, {
      trip: trip.id,
      name: 'Secret gift',
      checked: 0,
      sort_order: 0,
      is_private: 1,
      owner: owner.id,
    });
    await withHarness(user.id, async (h) => {
      const result = await h.client.readResource({ uri: `trek://trips/${trip.id}/packing` });
      expect(parseResourceResult(result)).toEqual([]);
    });
  });

  it('returns the access-denied payload for a non-member', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, other.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.readResource({ uri: `trek://trips/${trip.id}/packing` });
      expect(parseResourceResult(result)).toEqual({ error: 'Trip not found or access denied' });
    });
  });

  it('returns the access-denied payload for a malformed trip id', async () => {
    const { user } = await makeUser(orm);
    await withHarness(user.id, async (h) => {
      const result = await h.client.readResource({ uri: 'trek://trips/not-a-number/packing' });
      expect(parseResourceResult(result)).toEqual({ error: 'Trip not found or access denied' });
    });
  });
});

// ---------------------------------------------------------------------------
// trek://trips/{tripId}/packing/bags resource (moved from the legacy registerResources)
// ---------------------------------------------------------------------------

describe('Resource: trek://trips/{tripId}/packing/bags', () => {
  it('returns the bags with their members', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const { id: bagId } = await makePackingBag(orm, trip.id, { name: 'Carry-On' });
    await addPackingBagMembers(orm, bagId, [user.id]);
    await withHarness(user.id, async (h) => {
      const result = await h.client.readResource({ uri: `trek://trips/${trip.id}/packing/bags` });
      const bags = parseResourceResult(result) as { name: string; members: { user_id: number }[] }[];
      expect(bags).toHaveLength(1);
      expect(bags[0].name).toBe('Carry-On');
      expect(bags[0].members.map((m) => m.user_id)).toEqual([user.id]);
    });
  });

  it('returns the access-denied payload for a non-member', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const trip = await makeTrip(orm, other.id);
    await withHarness(user.id, async (h) => {
      const result = await h.client.readResource({ uri: `trek://trips/${trip.id}/packing/bags` });
      expect(parseResourceResult(result)).toEqual({ error: 'Trip not found or access denied' });
    });
  });
});

// ---------------------------------------------------------------------------
// Private items over MCP (#1976)
// ---------------------------------------------------------------------------

/**
 * A restricted packing item, changed through a tool, must reach only the people
 * who may see it.
 *
 * The REST and RPC surfaces have scoped this since #858 — they go through
 * emitToViewers, which hands the event to the owner and the recipients. The MCP
 * tools broadcast to the whole trip room instead, so asking an assistant to
 * tick off something on your own list pushed that row to every other member.
 *
 * It did not stop at the wire either: the client stores what arrives
 * (remoteEventHandler -> putPackingItem -> bulkPut) with no owner check, and the
 * offline read path returns every cached row for the trip. So the leaked item
 * stayed in the other member's IndexedDB and rendered whenever their next read
 * fell back to the cache.
 *
 * These cases pin the wire, which is where it has to be fixed: a room-wide call
 * still takes three arguments, so nothing about a shared item changes.
 */
describe('a restricted packing item over MCP', () => {
  const makePrivate = (itemId: number, ownerId: number) =>
    updateRows(orm, PackingItems, { id: itemId }, { is_private: 1, owner: ownerId });

  it('is ticked off for its owner alone, not for the whole trip', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    await makePrivate(item.id, user.id);

    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'toggle_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, checked: true },
      });
    });

    // The assertion that would have caught the leak: a fifth argument naming
    // the only user this may reach.
    expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'packing:updated', expect.any(Object), undefined, user.id);
    expect(broadcastMock).not.toHaveBeenCalledWith(trip.id, 'packing:updated', expect.any(Object));
  });

  it('is renamed for its owner alone', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    await makePrivate(item.id, user.id);

    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'update_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, name: 'Insulin pens' },
      });
    });

    expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'packing:updated', expect.any(Object), undefined, user.id);
    expect(broadcastMock).not.toHaveBeenCalledWith(trip.id, 'packing:updated', expect.any(Object));
  });

  /*
   * The delete carries only an id, which looks harmless — but it names an id
   * the other members were never told about, and it removes a row from their
   * store that a leak had put there. Scoped the same way, from the row the
   * delete hands back.
   */
  it('is deleted for its owner alone', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);
    await makePrivate(item.id, user.id);

    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'delete_packing_item',
        arguments: { tripId: trip.id, itemId: item.id },
      });
    });

    expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'packing:deleted', expect.any(Object), undefined, user.id);
    expect(broadcastMock).not.toHaveBeenCalledWith(trip.id, 'packing:deleted', expect.any(Object));
  });

  it('still tells the whole room about a shared one, unchanged', async () => {
    const { user } = await makeUser(orm);
    const trip = await makeTrip(orm, user.id);
    const item = await makePackingItem(orm, trip.id);

    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'toggle_packing_item',
        arguments: { tripId: trip.id, itemId: item.id, checked: true },
      });
    });

    // Three arguments exactly, which is what every other packing case asserts.
    expect(broadcastMock).toHaveBeenCalledWith(trip.id, 'packing:updated', expect.any(Object));
  });
});
