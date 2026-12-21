/**
 * Unit tests for the collections MCP surface (CollectionsMcp, DI-discovered):
 * the 25 tools ported 1:1 from the legacy src/mcp/tools/collections.ts
 * registrar, plus the two later additions that closed the gap to REST
 * (find_place_in_collections, set_collection_place_status_from_trip) and the
 * assistant's lookup of saved places and labels by id (get_collection_items).
 * New with the DI fold: the legacy registrar had no tool-level
 * suite — so this is a characterization of the ported behavior: payload
 * shapes, error texts (the service's thrown httpError messages surfaced via
 * fail()), the owner-only available-users gate, demo denial on writes, the
 * collections read/write scope gating, and — since the post-fold quirk pass —
 * the collections-addon `when:` gate (the legacy registrar registered
 * unconditionally while REST and the plugin host gated; the port fixed that).
 */
import { ADDON_IDS } from '../../../src/addons';
import { Addons } from '../../../src/db/entities/Addons.entity';
import { CollectionLabels } from '../../../src/db/entities/CollectionLabels.entity';
import { CollectionMembers } from '../../../src/db/entities/CollectionMembers.entity';
import { CollectionPlaces } from '../../../src/db/entities/CollectionPlaces.entity';
import { Collections } from '../../../src/db/entities/Collections.entity';
import { Places } from '../../../src/db/entities/Places.entity';
import { addCollectionMember } from '../../helpers/factories/collections';
import { makeCategory, makePlace } from '../../helpers/factories/places';
import { countRows, findRow, findRows, insertRow, updateRows } from '../../helpers/factories/rows';
import { makeTrip } from '../../helpers/factories/trips';
import { makeUser } from '../../helpers/factories/users';
import { FakeRealtimeService } from '../../helpers/fake-realtime';
import { createMcpHarness, parseToolResult, type McpHarness } from '../../helpers/mcp-harness';
import { resetDatabase } from '../../helpers/reset-database';
import { bootTestApp } from '../../helpers/test-app';
import { MikroORM } from '@mikro-orm/core';

import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';

const { notifSend } = vi.hoisted(() => ({ notifSend: vi.fn().mockResolvedValue(undefined) }));

const realtime = new FakeRealtimeService();
const broadcastToUser = realtime.broadcastToUserMock;

beforeAll(async () => {
  // The collections addon is seeded DISABLED by default and every tool rides
  // the `when:` addon gate (post-fold quirk fix) — enable it for the suite.
  orm = (await bootTestApp(realtime)).get(MikroORM);
  await updateRows(orm, Addons, { id: ADDON_IDS.COLLECTIONS }, { enabled: true });
});

beforeEach(async () => {
  await resetDatabase(orm);
  broadcastToUser.mockClear();
  notifSend.mockClear();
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

function errorText(result: Awaited<ReturnType<McpHarness['client']['callTool']>>): string {
  const text = (result.content as { type: string; text?: string }[]).find((c) => c.type === 'text');
  return text?.text ?? '';
}

// The booted container's own ORM, the one the tools write through.
let orm: MikroORM;

/** Seed a collection directly (owner_id row only — no service round trip). */
function seedCollection(ownerId: number, name = 'List'): Promise<number> {
  return insertRow(orm, Collections, { owner: ownerId, name, sort_order: 0 });
}

async function addMember(
  colId: number,
  userId: number,
  role: 'viewer' | 'editor' | 'admin' = 'editor',
  status: 'accepted' | 'pending' = 'accepted',
) {
  await addCollectionMember(orm, colId, userId, { status, role });
}

interface SeedPlaceExtra {
  lat?: number | null;
  lng?: number | null;
  status?: string;
  google_place_id?: string | null;
  source_trip_id?: number | null;
  source_place_id?: number | null;
}

function seedPlace(colId: number, ownerId: number, name: string, extra: SeedPlaceExtra = {}): Promise<number> {
  return insertRow(orm, CollectionPlaces, {
    collection: colId,
    owner: ownerId,
    savedByRef: ownerId,
    name,
    lat: extra.lat ?? null,
    lng: extra.lng ?? null,
    status: extra.status ?? 'idea',
    google_place_id: extra.google_place_id ?? null,
    source_trip_id: extra.source_trip_id ?? null,
    source_place_id: extra.source_place_id ?? null,
  });
}

async function statusOf(placeId: number): Promise<string | undefined> {
  return (await findRow(orm, CollectionPlaces, { id: placeId }))?.status;
}

// ---------------------------------------------------------------------------
// Read tools
// ---------------------------------------------------------------------------

describe('Tool: list_collections', () => {
  it('lists owned collections plus incoming invites', async () => {
    const { user } = await makeUser(orm);
    const { user: inviter } = await makeUser(orm);
    await seedCollection(user.id, 'Mine');
    const invitedTo = await seedCollection(inviter.id, 'Theirs');
    await addMember(invitedTo, user.id, 'editor', 'pending');
    await withHarness(user.id, async (h) => {
      const data = parseToolResult(await h.client.callTool({ name: 'list_collections', arguments: {} })) as {
        collections: { name: string }[];
        incomingInvites: { collection_id: number }[];
      };
      expect(data.collections.map((c) => c.name)).toEqual(['Mine']);
      expect(data.incomingInvites.map((i) => i.collection_id)).toEqual([invitedTo]);
    });
  });
});

describe('Tool: get_collection', () => {
  it('returns the detail with places, labels and members', async () => {
    const { user } = await makeUser(orm);
    const col = await seedCollection(user.id, 'Detail');
    await seedPlace(col, user.id, 'Louvre');
    await withHarness(user.id, async (h) => {
      const data = parseToolResult(
        await h.client.callTool({ name: 'get_collection', arguments: { collectionId: col } }),
      ) as {
        collection: { id: number; labels: unknown[] };
        places: { name: string }[];
      };
      expect(data.collection.id).toBe(col);
      expect(data.places.map((p) => p.name)).toEqual(['Louvre']);
    });
  });

  it('surfaces the 404 error text for an inaccessible collection', async () => {
    const { user } = await makeUser(orm);
    const { user: owner } = await makeUser(orm);
    const col = await seedCollection(owner.id, 'Hidden');
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'get_collection', arguments: { collectionId: col } });
      expect(result.isError).toBe(true);
      expect(errorText(result)).toBe('Collection not found');
    });
  });
});

describe('Tool: available_collection_users', () => {
  it('is owner-only: owner 200, accepted member gets the bespoke error, stranger a 404 text', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const { user: stranger } = await makeUser(orm);
    const { user: invitable } = await makeUser(orm);
    const col = await seedCollection(owner.id, 'Members');
    await addMember(col, member.id);

    await withHarness(owner.id, async (h) => {
      const data = parseToolResult(
        await h.client.callTool({ name: 'available_collection_users', arguments: { collectionId: col } }),
      ) as { users: { id: number }[] };
      const ids = data.users.map((u) => u.id);
      expect(ids).toContain(invitable.id);
      expect(ids).not.toContain(owner.id);
      expect(ids).not.toContain(member.id);
    });
    await withHarness(member.id, async (h) => {
      const result = await h.client.callTool({ name: 'available_collection_users', arguments: { collectionId: col } });
      expect(result.isError).toBe(true);
      expect(errorText(result)).toBe('Only the collection owner can view invitable users.');
    });
    await withHarness(stranger.id, async (h) => {
      const result = await h.client.callTool({ name: 'available_collection_users', arguments: { collectionId: col } });
      expect(result.isError).toBe(true);
      expect(errorText(result)).toBe('Collection not found');
    });
  });
});

// ---------------------------------------------------------------------------
// Library-wide membership rollup
//
// The inspector's "already saved" lookup (GET /addons/collections/membership)
// had no tool behind it, and walking get_collection cannot stand in for it: the
// match runs on provider ids and a coordinate tolerance, not on the names a
// caller could compare itself. The cases below pin the signals, not just the
// payload shape.
// ---------------------------------------------------------------------------

describe('Tool: find_place_in_collections', () => {
  it('names every visible list holding the place, with its per-list status and edit right', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const mine = await seedCollection(user.id, 'Paris');
    const shared = await seedCollection(other.id, 'Their museums');
    const hidden = await seedCollection(other.id, 'Not shared');
    await addMember(shared, user.id, 'viewer');
    await seedPlace(mine, user.id, 'Louvre', { google_place_id: 'g-louvre', status: 'want' });
    await seedPlace(shared, other.id, 'Louvre', { google_place_id: 'g-louvre' });
    await seedPlace(hidden, other.id, 'Louvre', { google_place_id: 'g-louvre' });

    await withHarness(user.id, async (h) => {
      const data = parseToolResult(
        await h.client.callTool({
          name: 'find_place_in_collections',
          arguments: { google_place_id: 'g-louvre' },
        }),
      ) as { saved: boolean; lists: { collection_id: number; name: string; status: string; can_edit: boolean }[] };

      expect(data.saved).toBe(true);
      const byId = new Map(data.lists.map((l) => [l.collection_id, l]));
      expect([...byId.keys()].sort((a, b) => a - b)).toEqual([mine, shared].sort((a, b) => a - b));
      expect(byId.get(mine)).toMatchObject({ name: 'Paris', status: 'want', can_edit: true });
      expect(byId.get(shared)).toMatchObject({ name: 'Their museums', status: 'idea', can_edit: false });
    });
  });

  it('matches by coordinates within the dedup tolerance and not outside it', async () => {
    const { user } = await makeUser(orm);
    const col = await seedCollection(user.id, 'Rome');
    await seedPlace(col, user.id, 'Pantheon', { lat: 41.8986, lng: 12.4769 });

    await withHarness(user.id, async (h) => {
      const near = parseToolResult(
        await h.client.callTool({
          name: 'find_place_in_collections',
          arguments: { lat: 41.89865, lng: 12.4769 },
        }),
      ) as { saved: boolean; lists: unknown[] };
      expect(near.saved).toBe(true);
      expect(near.lists).toHaveLength(1);

      const far = parseToolResult(
        await h.client.callTool({
          name: 'find_place_in_collections',
          arguments: { lat: 41.899, lng: 12.4769 },
        }),
      ) as { saved: boolean; lists: unknown[] };
      expect(far.saved).toBe(false);
      expect(far.lists).toEqual([]);
    });
  });

  it('reports nothing for a name-only query, since a repeated name is not a match signal', async () => {
    const { user } = await makeUser(orm);
    const col = await seedCollection(user.id, 'Coffee');
    await seedPlace(col, user.id, 'Starbucks', { lat: 47.6062, lng: -122.3321 });

    await withHarness(user.id, async (h) => {
      const data = parseToolResult(
        await h.client.callTool({
          name: 'find_place_in_collections',
          arguments: { name: 'Starbucks' },
        }),
      ) as { saved: boolean; lists: unknown[] };
      expect(data).toEqual({ saved: false, lists: [] });
    });
  });
});

describe('Tool: get_collection_items', () => {
  it('MCP-COLL-ITEMS-001: reads saved places and labels by their ids with their lists, leaving out what the user cannot see', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const mine = await seedCollection(user.id, 'Paris');
    const shared = await seedCollection(other.id, 'Shared with me');
    const hidden = await seedCollection(other.id, 'Not shared');
    await addMember(shared, user.id, 'viewer');
    const { user: invited } = await makeUser(orm);
    await addMember(shared, invited.id, 'editor', 'pending');
    const louvre = await seedPlace(mine, user.id, 'Louvre', { status: 'want' });
    await seedPlace(mine, user.id, 'Not asked for');
    const orsay = await seedPlace(shared, other.id, 'Orsay');
    const secret = await seedPlace(hidden, other.id, 'Secret');
    const dinner = await insertRow(orm, CollectionLabels, { collection: mine, name: 'Dinner', color: '#2563eb' });
    const theirs = await insertRow(orm, CollectionLabels, { collection: hidden, name: 'Theirs' });

    await withHarness(user.id, async (h) => {
      const data = parseToolResult(
        await h.client.callTool({
          name: 'get_collection_items',
          arguments: { placeIds: [louvre, orsay, secret, 999999], labelIds: [dinner, theirs] },
        }),
      ) as {
        lists: {
          id: number;
          name: string;
          can_delete: boolean;
          members: Record<string, unknown>[];
          labels: { id: number }[];
        }[];
        places: { id: number; name: string; status: string }[];
        labels: { id: number; name: string }[];
      };
      expect(data.lists.map((l) => l.name).sort()).toEqual(['Paris', 'Shared with me']);
      expect(data.places.map((p) => p.name).sort()).toEqual(['Louvre', 'Orsay']);
      expect(data.places.find((p) => p.id === louvre)?.status).toBe('want');
      expect(data.labels.map((l) => l.name)).toEqual(['Dinner']);
      // The owner may delete places from a list; a viewer of a shared one may not.
      expect(data.lists.find((l) => l.id === mine)?.can_delete).toBe(true);
      expect(data.lists.find((l) => l.id === shared)?.can_delete).toBe(false);
      // People by name and role only: no addresses travel with a lookup.
      for (const list of data.lists) for (const member of list.members) expect(member).not.toHaveProperty('email');
    });
  });

  it('MCP-COLL-ITEMS-002: an empty or unknown lookup answers empty lists; more than 50 places is refused', async () => {
    const { user } = await makeUser(orm);
    await withHarness(user.id, async (h) => {
      const empty = parseToolResult(await h.client.callTool({ name: 'get_collection_items', arguments: {} }));
      expect(empty).toEqual({ lists: [], places: [], labels: [] });
      const tooMany = await h.client.callTool({
        name: 'get_collection_items',
        arguments: { placeIds: Array.from({ length: 51 }, (_, i) => i + 1) },
      });
      expect(tooMany.isError).toBe(true);
    });
  });
});

// ---------------------------------------------------------------------------
// Collections CRUD
// ---------------------------------------------------------------------------

describe('Tool: create_collection / update_collection / delete_collection / reorder_collections', () => {
  it('create → update → reorder → delete round trip', async () => {
    const { user } = await makeUser(orm);
    await withHarness(user.id, async (h) => {
      const created = parseToolResult(
        await h.client.callTool({ name: 'create_collection', arguments: { name: 'Italy' } }),
      ) as { collection: { id: number; name: string; is_owner: boolean } };
      expect(created.collection.name).toBe('Italy');
      expect(created.collection.is_owner).toBe(true);

      const updated = parseToolResult(
        await h.client.callTool({
          name: 'update_collection',
          arguments: { collectionId: created.collection.id, name: 'Italia' },
        }),
      ) as { collection: { name: string } };
      expect(updated.collection.name).toBe('Italia');

      const second = parseToolResult(
        await h.client.callTool({ name: 'create_collection', arguments: { name: 'France' } }),
      ) as { collection: { id: number } };
      const reordered = parseToolResult(
        await h.client.callTool({
          name: 'reorder_collections',
          arguments: { orderedIds: [second.collection.id, created.collection.id] },
        }),
      );
      expect(reordered).toEqual({ success: true });
      expect((await findRow(orm, Collections, { id: second.collection.id }))?.sort_order).toBe(0);

      const deleted = parseToolResult(
        await h.client.callTool({ name: 'delete_collection', arguments: { collectionId: created.collection.id } }),
      );
      expect(deleted).toEqual({ success: true });
      expect(await countRows(orm, Collections, { id: created.collection.id })).toBe(0);
    });
  });

  it('delete_collection is owner-only (bespoke 403 text) and update surfaces the viewer 403', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: viewer } = await makeUser(orm);
    const col = await seedCollection(owner.id, 'Guarded');
    await addMember(col, viewer.id, 'viewer');
    await withHarness(viewer.id, async (h) => {
      const del = await h.client.callTool({ name: 'delete_collection', arguments: { collectionId: col } });
      expect(del.isError).toBe(true);
      expect(errorText(del)).toBe('Only the owner can delete this list');

      const upd = await h.client.callTool({
        name: 'update_collection',
        arguments: { collectionId: col, name: 'Nope' },
      });
      expect(upd.isError).toBe(true);
      expect(errorText(upd)).toBe('You have read-only access to this list');
    });
  });

  it('blocks demo user on writes', async () => {
    process.env.DEMO_MODE = 'true';
    const { user } = await makeUser(orm, { email: 'demo@nomad.app' });
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({ name: 'create_collection', arguments: { name: 'X' } });
      expect(result.isError).toBe(true);
    });
  });
});

// ---------------------------------------------------------------------------
// Places
// ---------------------------------------------------------------------------

describe('Tool: save_place_to_collection', () => {
  it('saves a place and returns the duplicate marker on a re-save', async () => {
    const { user } = await makeUser(orm);
    const col = await seedCollection(user.id, 'Dedup');
    await withHarness(user.id, async (h) => {
      const saved = parseToolResult(
        await h.client.callTool({
          name: 'save_place_to_collection',
          arguments: { collection_id: col, name: 'Eiffel Tower' },
        }),
      ) as { place?: { id: number } };
      expect(saved.place).toBeDefined();

      const dup = parseToolResult(
        await h.client.callTool({
          name: 'save_place_to_collection',
          arguments: { collection_id: col, name: 'eiffel tower' },
        }),
      ) as { duplicate?: boolean; duplicateOf?: { name: string } };
      expect(dup.duplicate).toBe(true);
      expect(dup.duplicateOf?.name).toBe('Eiffel Tower');
    });
  });
});

// #2483: the tool spreads the REST save contract, so a bare host from
// search_place is saved with https here too.
describe('Tool: save_place_to_collection and a website without a scheme (#2483)', () => {
  it('MCP-COLL-2483-01: stores https for a bare host and still refuses a script link', async () => {
    const { user } = await makeUser(orm);
    const col = await seedCollection(user.id, 'Bretagne');
    const site = 'fr.wikipedia.org/wiki/Chapelle_Sainte-Barbe_du_Faouët';
    await withHarness(user.id, async (h) => {
      const saved = parseToolResult(
        await h.client.callTool({
          name: 'save_place_to_collection',
          arguments: { collection_id: col, name: 'Chapelle Sainte-Barbe', website: site },
        }),
      ) as { place: { website: string } };
      expect(saved.place.website).toBe(`https://${site}`);

      const refused = await h.client.callTool({
        name: 'save_place_to_collection',
        arguments: { collection_id: col, name: 'Hostile', website: 'javascript:alert(1)' },
      });
      expect(refused.isError).toBe(true);
    });
    expect((await findRows(orm, CollectionPlaces, { collection: col })).map((r) => ({ website: r.website }))).toEqual([
      { website: `https://${site}` },
    ]);
  });
});

// #3460: an edited trip place carries '' as its website, and an agent copying it
// over by its fields must not be refused for it.
describe('Tool: save_place_to_collection and an empty website (#3460)', () => {
  it('MCP-COLL-3460-01: saves an empty website as none', async () => {
    const { user } = await makeUser(orm);
    const col = await seedCollection(user.id, 'Edited places');
    await withHarness(user.id, async (h) => {
      const res = await h.client.callTool({
        name: 'save_place_to_collection',
        arguments: { collection_id: col, name: 'Café de Flore', website: '' },
      });
      expect(res.isError).toBeFalsy();
    });
    expect((await findRows(orm, CollectionPlaces, { collection: col })).map((r) => ({ website: r.website }))).toEqual([
      { website: null },
    ]);
  });
});

describe('Tool: save_trip_places_to_collection', () => {
  it('copies trip places, skipping duplicates', async () => {
    const { user } = await makeUser(orm);
    await makeCategory(orm);
    const trip = await makeTrip(orm, user.id);
    const p1 = await makePlace(orm, trip.id, { name: 'Colosseum' });
    const p2 = await makePlace(orm, trip.id, { name: 'Pantheon' });
    const col = await seedCollection(user.id, 'From trip');
    await seedPlace(col, user.id, 'Pantheon'); // pre-existing → duplicate
    await withHarness(user.id, async (h) => {
      const data = parseToolResult(
        await h.client.callTool({
          name: 'save_trip_places_to_collection',
          arguments: { collectionId: col, tripId: trip.id, placeIds: [p1.id, p2.id] },
        }),
      ) as { copied: number; skipped: { name: string }[] };
      expect(data.copied).toBe(1);
      expect(data.skipped.map((s) => s.name)).toEqual(['Pantheon']);
    });
  });
});

describe('Tool: update_collection_place / set_collection_place_status / rate_collection_place', () => {
  it('updates fields, sets status, and stores/clears a rating', async () => {
    const { user } = await makeUser(orm);
    const col = await seedCollection(user.id, 'P');
    const pid = await seedPlace(col, user.id, 'Gate');
    await withHarness(user.id, async (h) => {
      const upd = parseToolResult(
        await h.client.callTool({
          name: 'update_collection_place',
          arguments: { placeId: pid, name: 'Brandenburg Gate' },
        }),
      ) as { place: { name: string } };
      expect(upd.place.name).toBe('Brandenburg Gate');

      const status = parseToolResult(
        await h.client.callTool({ name: 'set_collection_place_status', arguments: { placeId: pid, status: 'want' } }),
      ) as { place: { status: string } };
      expect(status.place.status).toBe('want');

      // #2567: "want to revisit" is stored as a status of its own.
      const revisit = parseToolResult(
        await h.client.callTool({
          name: 'set_collection_place_status',
          arguments: { placeId: pid, status: 'revisit' },
        }),
      ) as { place: { status: string } };
      expect(revisit.place.status).toBe('revisit');

      const rated = parseToolResult(
        await h.client.callTool({ name: 'rate_collection_place', arguments: { placeId: pid, rating: 5 } }),
      ) as { place: { rating_avg: number | null; rating_count: number } };
      expect(rated.place.rating_avg).toBe(5);
      expect(rated.place.rating_count).toBe(1);

      // omitted rating clears the vote (legacy `rating ?? null`)
      const cleared = parseToolResult(
        await h.client.callTool({ name: 'rate_collection_place', arguments: { placeId: pid } }),
      ) as { place: { rating_avg: number | null; rating_count: number } };
      expect(cleared.place.rating_avg).toBeNull();
      expect(cleared.place.rating_count).toBe(0);
    });
  });

  it('update_collection_place refuses an editor moving a place out of a shared list', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: editor } = await makeUser(orm);
    const shared = await seedCollection(owner.id, 'Shared');
    await addMember(shared, editor.id, 'editor');
    const own = await seedCollection(editor.id, 'Mine');
    const pid = await seedPlace(shared, owner.id, 'Gate');
    await withHarness(editor.id, async (h) => {
      const res = await h.client.callTool({
        name: 'update_collection_place',
        arguments: { placeId: pid, collection_id: own },
      });
      expect(res.isError).toBe(true);
      expect(errorText(res)).toBe('Only an admin can move places out of this list');
    });
    expect((await findRow(orm, CollectionPlaces, { id: pid }))?.collection_id).toBe(shared);
  });

  // #2646: the fields saving takes, through the same contract and checks as REST.
  it('update_collection_place sets and clears provider ids, website, phone and price, and refuses a script link', async () => {
    const { user } = await makeUser(orm);
    const col = await seedCollection(user.id, 'Listings');
    const pid = await seedPlace(col, user.id, 'Septime');
    const update = (h: McpHarness, args: Record<string, unknown>) =>
      h.client.callTool({ name: 'update_collection_place', arguments: { placeId: pid, ...args } });
    await withHarness(user.id, async (h) => {
      const set = parseToolResult(
        await update(h, {
          google_place_id: 'ChIJseptime',
          osm_id: 'node/42',
          website: 'septime-charonne.fr',
          phone: '+33 1 43 67 38 29',
          price: 55,
          currency: 'EUR',
        }),
      ) as { place: Record<string, unknown> };
      expect(set.place).toMatchObject({
        name: 'Septime',
        google_place_id: 'ChIJseptime',
        osm_id: 'node/42',
        website: 'https://septime-charonne.fr',
        phone: '+33 1 43 67 38 29',
        price: 55,
        currency: 'EUR',
      });

      const refused = await update(h, { website: 'javascript:alert(1)' });
      expect(refused.isError).toBe(true);
      expect((refused.content as { text: string }[])[0].text).toContain('Invalid arguments');

      const cleared = parseToolResult(await update(h, { website: null, phone: null, price: null })) as {
        place: Record<string, unknown>;
      };
      expect(cleared.place).toMatchObject({
        website: null,
        phone: null,
        price: null,
        currency: 'EUR',
        google_place_id: 'ChIJseptime',
      });
    });
  });
});

// ---------------------------------------------------------------------------
// Bulk status from the trip side
//
// set_collection_place_status takes one collection_places id, so "we went there
// today" had to be repeated per list after finding the copies. This one names
// TRIP place ids and resolves the copies the way the membership lookup does.
// ---------------------------------------------------------------------------

describe('Tool: set_collection_place_status_from_trip', () => {
  it('marks every saved copy of a trip place across the lists holding it', async () => {
    const { user } = await makeUser(orm);
    await makeCategory(orm);
    const trip = await makeTrip(orm, user.id);
    const louvre = await makePlace(orm, trip.id, { name: 'Louvre', lat: 48.8606, lng: 2.3376 });
    const orsay = await makePlace(orm, trip.id, { name: "Musee d'Orsay", lat: 48.86, lng: 2.3266 });
    const paris = await seedCollection(user.id, 'Paris');
    const museums = await seedCollection(user.id, 'Museums');
    // Two different match signals: coordinates in one list, the source link the
    // saved-from-trip path writes in the other.
    const byCoords = await seedPlace(paris, user.id, 'Louvre', { lat: 48.8606, lng: 2.3376 });
    const bySource = await seedPlace(museums, user.id, 'Louvre', {
      source_trip_id: trip.id,
      source_place_id: louvre.id,
    });
    const untouched = await seedPlace(paris, user.id, 'Eiffel Tower', { lat: 48.8584, lng: 2.2945 });

    await withHarness(user.id, async (h) => {
      const data = parseToolResult(
        await h.client.callTool({
          name: 'set_collection_place_status_from_trip',
          arguments: { trip_id: trip.id, place_ids: [louvre.id, orsay.id], status: 'visited' },
        }),
      );
      // Orsay is saved nowhere, so it counts towards neither number.
      expect(data).toEqual({ updated: 2, places: 1 });
    });

    expect(await statusOf(byCoords)).toBe('visited');
    expect(await statusOf(bySource)).toBe('visited');
    expect(await statusOf(untouched)).toBe('idea');
  });

  it('skips a list the user may only read instead of refusing the batch', async () => {
    const { user } = await makeUser(orm);
    const { user: owner } = await makeUser(orm);
    await makeCategory(orm);
    const trip = await makeTrip(orm, user.id);
    const prado = await makePlace(orm, trip.id, { name: 'Prado', lat: 40.4138, lng: -3.6921 });
    const own = await seedCollection(user.id, 'Madrid');
    const readOnly = await seedCollection(owner.id, 'Their list');
    await addMember(readOnly, user.id, 'viewer');
    const mine = await seedPlace(own, user.id, 'Prado', { lat: 40.4138, lng: -3.6921 });
    const theirs = await seedPlace(readOnly, owner.id, 'Prado', { lat: 40.4138, lng: -3.6921 });

    await withHarness(user.id, async (h) => {
      const data = parseToolResult(
        await h.client.callTool({
          name: 'set_collection_place_status_from_trip',
          arguments: { trip_id: trip.id, place_ids: [prado.id], status: 'visited' },
        }),
      );
      expect(data).toEqual({ updated: 1, places: 1 });
    });

    expect(await statusOf(mine)).toBe('visited');
    expect(await statusOf(theirs)).toBe('idea');
  });

  it('surfaces the 404 text for a trip the user cannot access, leaving statuses alone', async () => {
    const { user } = await makeUser(orm);
    const { user: stranger } = await makeUser(orm);
    await makeCategory(orm);
    const trip = await makeTrip(orm, stranger.id);
    const place = await makePlace(orm, trip.id, { name: 'Alhambra', lat: 37.176, lng: -3.5881 });
    const col = await seedCollection(user.id, 'Spain');
    const saved = await seedPlace(col, user.id, 'Alhambra', { lat: 37.176, lng: -3.5881 });

    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'set_collection_place_status_from_trip',
        arguments: { trip_id: trip.id, place_ids: [place.id], status: 'visited' },
      });
      expect(result.isError).toBe(true);
      expect(errorText(result)).toBe('Trip not found');
    });
    expect(await statusOf(saved)).toBe('idea');
  });

  it('refuses an empty place_ids, and falls back to idea on an unknown status like the REST contract', async () => {
    const { user } = await makeUser(orm);
    await makeCategory(orm);
    const trip = await makeTrip(orm, user.id);
    const place = await makePlace(orm, trip.id, { name: 'Sagrada Familia', lat: 41.4036, lng: 2.1744 });
    const col = await seedCollection(user.id, 'Barcelona');
    const saved = await seedPlace(col, user.id, 'Sagrada Familia', { lat: 41.4036, lng: 2.1744, status: 'want' });

    await withHarness(user.id, async (h) => {
      const empty = await h.client.callTool({
        name: 'set_collection_place_status_from_trip',
        arguments: { trip_id: trip.id, place_ids: [], status: 'visited' },
      });
      expect(empty.isError).toBe(true);
      expect(await statusOf(saved)).toBe('want');

      // collectionStatusSchema carries .catch('idea'), so REST coerces rather
      // than rejects; the tool shares the contract and behaves the same.
      await h.client.callTool({
        name: 'set_collection_place_status_from_trip',
        arguments: { trip_id: trip.id, place_ids: [place.id], status: 'teleported' },
      });
      expect(await statusOf(saved)).toBe('idea');
    });
  });
});

describe('Tool: delete_collection_place', () => {
  it('deletes a place; an unknown id surfaces the 404 text', async () => {
    const { user } = await makeUser(orm);
    const col = await seedCollection(user.id, 'D');
    const pid = await seedPlace(col, user.id, 'Gone');
    await withHarness(user.id, async (h) => {
      expect(
        parseToolResult(await h.client.callTool({ name: 'delete_collection_place', arguments: { placeId: pid } })),
      ).toEqual({ success: true });
      const missing = await h.client.callTool({ name: 'delete_collection_place', arguments: { placeId: pid } });
      expect(missing.isError).toBe(true);
      expect(errorText(missing)).toBe('Place not found');
    });
  });
});

describe('Tool: copy_collection_places_to_trip', () => {
  it('copies saved places into a trip the user can edit', async () => {
    const { user } = await makeUser(orm);
    await makeCategory(orm);
    const trip = await makeTrip(orm, user.id);
    const col = await seedCollection(user.id, 'Plan');
    const pid = await seedPlace(col, user.id, 'Trevi Fountain');
    await withHarness(user.id, async (h) => {
      const data = parseToolResult(
        await h.client.callTool({
          name: 'copy_collection_places_to_trip',
          arguments: { trip_id: trip.id, place_ids: [pid] },
        }),
      ) as { copied: number };
      expect(data.copied).toBe(1);
      expect(await countRows(orm, Places, { trip: trip.id, name: 'Trevi Fountain' })).toBe(1);
    });
  });

  it('MCP-COLL-COPY-001: each copied place reaches every tab of the trip as place:created, the asking one included', async () => {
    const { user } = await makeUser(orm);
    await makeCategory(orm);
    const trip = await makeTrip(orm, user.id);
    const col = await seedCollection(user.id, 'Plan');
    const pid = await seedPlace(col, user.id, 'Spanish Steps');
    realtime.broadcastMock.mockClear();
    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'copy_collection_places_to_trip',
        arguments: { trip_id: trip.id, place_ids: [pid] },
      });
    });
    const sent = realtime.broadcastMock.mock.calls.filter(([, event]) => event === 'place:created');
    expect(sent).toHaveLength(1);
    // Room-wide in three arguments: no socket is skipped.
    expect(sent[0]).toHaveLength(3);
    expect(sent[0][0]).toBe(trip.id);
    expect(sent[0][2]).toMatchObject({ place: { name: 'Spanish Steps', trip_id: trip.id }, _source: 'mcp' });
  });

  it('surfaces the 404 text for a trip the user cannot access', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    await makeCategory(orm);
    const trip = await makeTrip(orm, other.id);
    const col = await seedCollection(user.id, 'C');
    const pid = await seedPlace(col, user.id, 'X');
    realtime.broadcastMock.mockClear();
    await withHarness(user.id, async (h) => {
      const result = await h.client.callTool({
        name: 'copy_collection_places_to_trip',
        arguments: { trip_id: trip.id, place_ids: [pid] },
      });
      expect(result.isError).toBe(true);
      expect(errorText(result)).toBe('Trip not found');
    });
    // A refused copy reaches nobody.
    expect(realtime.broadcastMock.mock.calls.filter(([, event]) => event === 'place:created')).toHaveLength(0);
  });

  it('MCP-COLL-COPY-002: the notes stay in the list unless include_notes is passed (D9)', async () => {
    const { user } = await makeUser(orm);
    await makeCategory(orm);
    const trip = await makeTrip(orm, user.id);
    const col = await seedCollection(user.id, 'Plan');
    const quiet = await insertRow(orm, CollectionPlaces, {
      collection: col,
      owner: user.id,
      name: 'Quiet',
      notes: 'mine',
    });
    const open = await insertRow(orm, CollectionPlaces, {
      collection: col,
      owner: user.id,
      name: 'Open',
      notes: 'ours',
    });
    await withHarness(user.id, async (h) => {
      await h.client.callTool({
        name: 'copy_collection_places_to_trip',
        arguments: { trip_id: trip.id, place_ids: [quiet] },
      });
      await h.client.callTool({
        name: 'copy_collection_places_to_trip',
        arguments: { trip_id: trip.id, place_ids: [open], include_notes: true },
      });
    });
    expect((await findRow(orm, Places, { trip: trip.id, name: 'Quiet' }))?.notes).toBeNull();
    expect((await findRow(orm, Places, { trip: trip.id, name: 'Open' }))?.notes).toBe('ours');
  });
});

describe('Tool: reorder_collection_places', () => {
  it('MCP-COLL-ORDER-001: puts the places in the order named, the rest after them, as get_collection reads it', async () => {
    const { user } = await makeUser(orm);
    const col = await seedCollection(user.id, 'Order');
    const a = await seedPlace(col, user.id, 'A');
    const b = await seedPlace(col, user.id, 'B');
    const c = await seedPlace(col, user.id, 'C');
    await withHarness(user.id, async (h) => {
      const done = parseToolResult(
        await h.client.callTool({
          name: 'reorder_collection_places',
          arguments: { collectionId: col, orderedIds: [c, a] },
        }),
      );
      expect(done).toEqual({ success: true });
      const detail = parseToolResult(
        await h.client.callTool({ name: 'get_collection', arguments: { collectionId: col } }),
      ) as { places: { id: number }[] };
      expect(detail.places.map((p) => p.id)).toEqual([c, a, b]);
    });
  });

  it('MCP-COLL-ORDER-002: a place of another list is refused with the REST text, a viewer gets the read-only one', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: viewer } = await makeUser(orm);
    const col = await seedCollection(owner.id, 'Mine');
    const other = await seedCollection(owner.id, 'Other');
    const a = await seedPlace(col, owner.id, 'A');
    const foreign = await seedPlace(other, owner.id, 'Foreign');
    await addMember(col, viewer.id, 'viewer');
    await withHarness(owner.id, async (h) => {
      const result = await h.client.callTool({
        name: 'reorder_collection_places',
        arguments: { collectionId: col, orderedIds: [foreign, a] },
      });
      expect(result.isError).toBe(true);
      expect(errorText(result)).toBe('Every place of the order must be in this list, once');
    });
    await withHarness(viewer.id, async (h) => {
      const result = await h.client.callTool({
        name: 'reorder_collection_places',
        arguments: { collectionId: col, orderedIds: [a] },
      });
      expect(result.isError).toBe(true);
      expect(errorText(result)).toBe('You have read-only access to this list');
    });
  });
});

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

describe('Label tools', () => {
  it('create → assign → update → unassign → delete a label', async () => {
    const { user } = await makeUser(orm);
    const col = await seedCollection(user.id, 'DE');
    const pid = await seedPlace(col, user.id, 'Gate');
    await withHarness(user.id, async (h) => {
      const created = parseToolResult(
        await h.client.callTool({
          name: 'create_collection_label',
          arguments: { collection_id: col, name: 'Berlin', color: '#ff0000' },
        }),
      ) as { label: { id: number; name: string } };
      expect(created.label.name).toBe('Berlin');

      const assigned = parseToolResult(
        await h.client.callTool({
          name: 'assign_collection_labels',
          arguments: { label_ids: [created.label.id], place_ids: [pid] },
        }),
      ) as { changed: number };
      expect(assigned.changed).toBe(1);

      const renamed = parseToolResult(
        await h.client.callTool({
          name: 'update_collection_label',
          arguments: { labelId: created.label.id, name: 'Museums' },
        }),
      ) as { label: { name: string } };
      expect(renamed.label.name).toBe('Museums');

      const removed = parseToolResult(
        await h.client.callTool({
          name: 'assign_collection_labels',
          arguments: { label_ids: [created.label.id], place_ids: [pid], remove: true },
        }),
      ) as { changed: number };
      expect(removed.changed).toBe(1);

      expect(
        parseToolResult(
          await h.client.callTool({ name: 'delete_collection_label', arguments: { labelId: created.label.id } }),
        ),
      ).toEqual({ success: true });
      expect(await countRows(orm, CollectionLabels, { collection: col })).toBe(0);
    });
  });

  it('duplicate label name surfaces the 409 text', async () => {
    const { user } = await makeUser(orm);
    const col = await seedCollection(user.id, 'DE');
    await withHarness(user.id, async (h) => {
      await h.client.callTool({ name: 'create_collection_label', arguments: { collection_id: col, name: 'Berlin' } });
      const dup = await h.client.callTool({
        name: 'create_collection_label',
        arguments: { collection_id: col, name: 'berlin' },
      });
      expect(dup.isError).toBe(true);
      expect(errorText(dup)).toBe('A label with this name already exists');
    });
  });
});

// ---------------------------------------------------------------------------
// Sharing
// ---------------------------------------------------------------------------

describe('Sharing tools', () => {
  it('invite → accept → set role → remove member round trip', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: target } = await makeUser(orm);
    const col = await seedCollection(owner.id, 'Shared');

    await withHarness(owner.id, async (h) => {
      const invited = parseToolResult(
        await h.client.callTool({
          name: 'invite_to_collection',
          arguments: { collection_id: col, user_id: target.id },
        }),
      );
      expect(invited).toEqual({ success: true });
      expect(broadcastToUser).toHaveBeenCalledWith(target.id, expect.objectContaining({ type: 'collections:invite' }));
    });
    await withHarness(target.id, async (h) => {
      expect(
        parseToolResult(
          await h.client.callTool({ name: 'accept_collection_invite', arguments: { collectionId: col } }),
        ),
      ).toEqual({ success: true });
    });
    await withHarness(owner.id, async (h) => {
      expect(
        parseToolResult(
          await h.client.callTool({
            name: 'set_collection_member_role',
            arguments: { collectionId: col, userId: target.id, role: 'admin' },
          }),
        ),
      ).toEqual({ success: true });
      expect((await findRow(orm, CollectionMembers, { collection: col, user: target.id }))?.role).toBe('admin');
      expect(
        parseToolResult(
          await h.client.callTool({
            name: 'remove_collection_member',
            arguments: { collectionId: col, userId: target.id },
          }),
        ),
      ).toEqual({ success: true });
      expect(await countRows(orm, CollectionMembers, { collection: col })).toBe(0);
    });
  });

  it('invite errors come back as isError text (self-invite / not owner)', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const col = await seedCollection(owner.id, 'OwnerOnly');
    await withHarness(owner.id, async (h) => {
      const self = await h.client.callTool({
        name: 'invite_to_collection',
        arguments: { collection_id: col, user_id: owner.id },
      });
      expect(self.isError).toBe(true);
      expect(errorText(self)).toBe('Cannot invite yourself');
    });
    await withHarness(other.id, async (h) => {
      const notOwner = await h.client.callTool({
        name: 'invite_to_collection',
        arguments: { collection_id: col, user_id: owner.id },
      });
      expect(notOwner.isError).toBe(true);
      expect(errorText(notOwner)).toBe('Not allowed');
    });
  });

  it('accept without a pending invite → error text; decline and cancel clear the pending row', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: target } = await makeUser(orm);
    const col = await seedCollection(owner.id, 'Pending');

    await withHarness(target.id, async (h) => {
      const noInvite = await h.client.callTool({ name: 'accept_collection_invite', arguments: { collectionId: col } });
      expect(noInvite.isError).toBe(true);
      expect(errorText(noInvite)).toBe('No pending invite');
    });

    await addMember(col, target.id, 'editor', 'pending');
    await withHarness(target.id, async (h) => {
      expect(
        parseToolResult(
          await h.client.callTool({ name: 'decline_collection_invite', arguments: { collectionId: col } }),
        ),
      ).toEqual({ success: true });
    });
    expect(await countRows(orm, CollectionMembers, { collection: col })).toBe(0);

    await addMember(col, target.id, 'editor', 'pending');
    await withHarness(owner.id, async (h) => {
      expect(
        parseToolResult(
          await h.client.callTool({
            name: 'cancel_collection_invite',
            arguments: { collectionId: col, userId: target.id },
          }),
        ),
      ).toEqual({ success: true });
    });
    expect(await countRows(orm, CollectionMembers, { collection: col })).toBe(0);
  });

  it('leave_collection: member leaves; the owner gets the bespoke 400 text', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: member } = await makeUser(orm);
    const col = await seedCollection(owner.id, 'Leavable');
    await addMember(col, member.id);
    await withHarness(member.id, async (h) => {
      expect(
        parseToolResult(await h.client.callTool({ name: 'leave_collection', arguments: { collectionId: col } })),
      ).toEqual({ success: true });
    });
    await withHarness(owner.id, async (h) => {
      const blocked = await h.client.callTool({ name: 'leave_collection', arguments: { collectionId: col } });
      expect(blocked.isError).toBe(true);
      expect(errorText(blocked)).toBe('Owner cannot leave; delete the list');
    });
  });
});

// ---------------------------------------------------------------------------
// list_collection_places (#2647): a long list a compact page at a time, going
// on from a cursor rather than an offset.
// ---------------------------------------------------------------------------

describe('Tool: list_collection_places', () => {
  interface Page {
    collection: { id: number; name: string };
    labels: { id: number; name: string; color: string | null }[];
    total: number;
    places: Record<string, unknown>[];
    next_cursor: string | null;
  }

  async function listPage(h: McpHarness, args: Record<string, unknown>): Promise<Page> {
    const result = await h.client.callTool({ name: 'list_collection_places', arguments: args });
    expect(result.isError).toBeFalsy();
    // Compact on purpose: one line of JSON, however long the page.
    expect(errorText(result)).not.toContain('\n');
    return parseToolResult(result) as Page;
  }

  async function seedPlaces(colId: number, ownerId: number, count: number): Promise<number[]> {
    // One after the other, so the ids follow the names.
    return Array.from({ length: count }, (_, i) => i + 1).reduce<Promise<number[]>>(
      async (done, n) => [...(await done), await seedPlace(colId, ownerId, `Spot ${n}`)],
      Promise.resolve([]),
    );
  }

  it('MCP-COLL-PAGE-001: pages through a list in its order, compact rows leaving out what a place lacks', async () => {
    const { user } = await makeUser(orm);
    const col = await seedCollection(user.id, 'Paris');
    await seedPlaces(col, user.id, 4);
    await seedPlace(col, user.id, 'Septime', { lat: 48.85, lng: 2.38, status: 'want', google_place_id: 'ChIJseptime' });
    const food = await insertRow(orm, CollectionLabels, { collection: col, name: 'Food', color: '#e11d48' });

    await withHarness(user.id, async (h) => {
      const first = await listPage(h, { collectionId: col, limit: 2 });
      expect(first.collection).toEqual({ id: col, name: 'Paris' });
      expect(first.labels).toEqual([{ id: food, name: 'Food', color: '#e11d48' }]);
      expect(first.total).toBe(5);
      expect(first.places).toEqual([
        { id: expect.any(Number), name: 'Spot 1', status: 'idea' },
        { id: expect.any(Number), name: 'Spot 2', status: 'idea' },
      ]);
      expect(first.next_cursor).toEqual(expect.any(String));

      const second = await listPage(h, { collectionId: col, limit: 2, cursor: first.next_cursor });
      expect(second.places.map((p) => p.name)).toEqual(['Spot 3', 'Spot 4']);

      const last = await listPage(h, { collectionId: col, limit: 2, cursor: second.next_cursor });
      expect(last.places).toEqual([
        {
          id: expect.any(Number),
          name: 'Septime',
          status: 'want',
          lat: 48.85,
          lng: 2.38,
          google_place_id: 'ChIJseptime',
        },
      ]);
      expect(last.next_cursor).toBeNull();
    });
  });

  it('MCP-COLL-PAGE-002: labelling each page while paging through the unlabeled places skips none', async () => {
    const { user } = await makeUser(orm);
    const col = await seedCollection(user.id, 'Long list');
    const ids = await seedPlaces(col, user.id, 6);
    const done = await insertRow(orm, CollectionLabels, { collection: col, name: 'Done' });

    await withHarness(user.id, async (h) => {
      const seen: unknown[] = [];
      const totals: number[] = [];
      // Page by page, each one labelled before the next is asked for.
      const walk = async (cursor: string | null): Promise<void> => {
        const page = await listPage(h, { collectionId: col, limit: 2, unlabeled: true, ...(cursor ? { cursor } : {}) });
        totals.push(page.total);
        seen.push(...page.places.map((p) => p.id));
        const labelled = await h.client.callTool({
          name: 'assign_collection_labels',
          arguments: { label_ids: [done], place_ids: page.places.map((p) => p.id) },
        });
        expect(labelled.isError).toBeFalsy();
        if (page.next_cursor) await walk(page.next_cursor);
      };
      await walk(null);
      // An offset would have jumped from the second place straight to the fifth.
      expect(seen).toEqual(ids);
      expect(totals).toEqual([6, 4, 2]);

      const labelled = await listPage(h, { collectionId: col, labelId: done });
      expect(labelled.total).toBe(6);
      expect(labelled.places.every((p) => (p.label_ids as number[]).includes(done))).toBe(true);
    });
  });

  it('MCP-COLL-PAGE-003: filters by status, and refuses a foreign label, both label filters at once and a made-up cursor', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const col = await seedCollection(user.id, 'Paris');
    const elsewhere = await seedCollection(other.id, 'Theirs');
    await seedPlace(col, user.id, 'Louvre', { status: 'visited' });
    await seedPlace(col, user.id, 'Orsay', { status: 'revisit' });
    const theirs = await insertRow(orm, CollectionLabels, { collection: elsewhere, name: 'Theirs' });
    const mine = await insertRow(orm, CollectionLabels, { collection: col, name: 'Mine' });

    await withHarness(user.id, async (h) => {
      const revisit = await listPage(h, { collectionId: col, status: 'revisit' });
      expect(revisit.total).toBe(1);
      expect(revisit.places.map((p) => p.name)).toEqual(['Orsay']);

      const call = (args: Record<string, unknown>) =>
        h.client.callTool({ name: 'list_collection_places', arguments: { collectionId: col, ...args } });
      const foreign = await call({ labelId: theirs });
      expect(foreign.isError).toBe(true);
      expect(errorText(foreign)).toBe('Label not found in this list');
      expect(errorText(await call({ labelId: mine, unlabeled: true }))).toBe(
        'Pass either labelId or unlabeled, not both',
      );
      expect(errorText(await call({ cursor: 'not-a-cursor' }))).toBe(
        'Invalid cursor: pass the next_cursor of the page before',
      );
      expect((await call({ limit: 501 })).isError).toBe(true);

      // A list the caller cannot see answers as if it did not exist.
      const hidden = await h.client.callTool({
        name: 'list_collection_places',
        arguments: { collectionId: elsewhere },
      });
      expect(hidden.isError).toBe(true);
      expect(errorText(hidden)).toBe('Collection not found');
    });
  });
});

// ---------------------------------------------------------------------------
// Scope gating (collections read/write, registration-time)
// ---------------------------------------------------------------------------

const READ_TOOLS = [
  'list_collections',
  'get_collection',
  'list_collection_places',
  'get_collection_items',
  'available_collection_users',
  'find_place_in_collections',
];
const WRITE_TOOLS = [
  'create_collection',
  'update_collection',
  'delete_collection',
  'reorder_collections',
  'save_place_to_collection',
  'save_trip_places_to_collection',
  'update_collection_place',
  'set_collection_place_status',
  'set_collection_place_status_from_trip',
  'rate_collection_place',
  'delete_collection_place',
  'copy_collection_places_to_trip',
  'reorder_collection_places',
  'create_collection_label',
  'update_collection_label',
  'delete_collection_label',
  'assign_collection_labels',
  'invite_to_collection',
  'set_collection_member_role',
  'remove_collection_member',
  'cancel_collection_invite',
  'accept_collection_invite',
  'decline_collection_invite',
  'leave_collection',
];

describe('Collection tools — scope gating', () => {
  async function listToolNames(userId: number, scopes: string[] | null): Promise<string[]> {
    const h = await createMcpHarness({ realtime, userId, withResources: false, scopes });
    try {
      return (await h.client.listTools()).tools.map((t) => t.name);
    } finally {
      await h.cleanup();
    }
  }

  it('registers all 30 tools with null scopes (full access)', async () => {
    const { user } = await makeUser(orm);
    const names = await listToolNames(user.id, null);
    for (const tool of [...READ_TOOLS, ...WRITE_TOOLS]) expect(names).toContain(tool);
  });

  it('registers only the read tools with collections:read', async () => {
    const { user } = await makeUser(orm);
    const names = await listToolNames(user.id, ['collections:read']);
    for (const tool of READ_TOOLS) expect(names).toContain(tool);
    for (const tool of WRITE_TOOLS) expect(names).not.toContain(tool);
  });

  it('registers no collection tools for an unrelated scope', async () => {
    const { user } = await makeUser(orm);
    const names = await listToolNames(user.id, ['budget:read']);
    for (const tool of [...READ_TOOLS, ...WRITE_TOOLS]) expect(names).not.toContain(tool);
  });
});

// ---------------------------------------------------------------------------
// Addon gating — added with the post-fold quirk pass: the legacy registrar
// registered unconditionally (unlike the REST CollectionsAddonGuard and the
// plugin host's requireAddon); every entry now rides the collections addon
// via the `when:` predicate.
// ---------------------------------------------------------------------------

describe('Collection tools — collections addon gating', () => {
  it('registers nothing when the collections addon is disabled', async () => {
    const { user } = await makeUser(orm);
    await updateRows(orm, Addons, { id: ADDON_IDS.COLLECTIONS }, { enabled: false });
    try {
      await withHarness(user.id, async (h) => {
        const names = (await h.client.listTools()).tools.map((t) => t.name);
        for (const tool of [...READ_TOOLS, ...WRITE_TOOLS]) expect(names).not.toContain(tool);
      });
    } finally {
      await updateRows(orm, Addons, { id: ADDON_IDS.COLLECTIONS }, { enabled: true });
    }
  });
});
