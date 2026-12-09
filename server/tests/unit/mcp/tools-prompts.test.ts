/**
 * Unit tests for MCP prompts: token_auth_notice, trip-summary, packing-list, budget-overview.
 *
 * Every prompt is fetched the way a real client fetches it: over an in-memory
 * transport, with the arguments as the strings the protocol carries
 * (GetPromptRequest.arguments is Record<string, string>). The tripId schemas
 * used to be z.number(), which no client could ever satisfy (#2207); these
 * cases used to sidestep that by calling the callbacks directly.
 */
import { db as testDb } from '../../../src/db/database';
import { BudgetItems } from '../../../src/db/entities/BudgetItems.entity';
import { PackingItems } from '../../../src/db/entities/PackingItems.entity';
import { TripMembers } from '../../../src/db/entities/TripMembers.entity';
import { Trips } from '../../../src/db/entities/Trips.entity';
import { Users } from '../../../src/db/entities/Users.entity';
import { trekMcpAccessPolicy, trekMcpValidateAccess } from '../../../src/mcp/nest-mcp-policy';
import { createTestRegistry } from '../../../src/nest-mcp';
import { AddonsService } from '../../../src/nest/addons/addons.service';
import { RuntimeEnvService } from '../../../src/nest/app-config/runtime-env.service';
import { AuthMcp } from '../../../src/nest/auth/auth.mcp';
import { BudgetMcp } from '../../../src/nest/budget/budget.mcp';
import { BudgetService } from '../../../src/nest/budget/budget.service';
import { ExchangeRatesService } from '../../../src/nest/budget/exchange-rates.service';
import type { CollabService } from '../../../src/nest/collab/collab.service';
import { McpToolGuardsService } from '../../../src/nest/mcp-shared/mcp-tool-guards.service';
import { PackingMcp } from '../../../src/nest/packing/packing.mcp';
import { PackingService } from '../../../src/nest/packing/packing.service';
import { PermissionsService } from '../../../src/nest/permissions/permissions.service';
import { RealtimeService } from '../../../src/nest/realtime/realtime.service';
import type { TodoService } from '../../../src/nest/todo/todo.service';
import { TripMembershipService } from '../../../src/nest/trip-membership/trip-membership.service';
import { TripPromptsMcp } from '../../../src/nest/trips/trip-prompts.mcp';
import { TripsMcp } from '../../../src/nest/trips/trips.mcp';
import type { TripsService } from '../../../src/nest/trips/trips.service';
import { budgetRepoArgs } from '../../helpers/budget-repos';
import { createUser, createTrip, addTripMember, createPackingItem, createBudgetItem } from '../../helpers/factories';
import { inContext } from '../../helpers/factories/context';
import { findRow, findRows } from '../../helpers/factories/rows';
import { notificationsStub } from '../../helpers/notifications';
import {
  createTestPackingItemsRepo,
  createTestPackingItemContributorsRepo,
  createTestPackingBagsRepo,
  createTestPackingCategoryAssigneesRepo,
  createTestPackingTemplatesRepo,
  createTestPackingTemplateCategoriesRepo,
  createTestPackingTemplateItemsRepo,
} from '../../helpers/packing-repos';
// The prompts read the summary through the injected read model (readModelStub
// below wraps the same controllable mock) — trips.bridge is deleted.

import { resetTestDb } from '../../helpers/test-db';
import { createTestOrm, type TestOrm } from '../../helpers/test-orm';
import {
  createTestUnitOfWork,
  createTestAppSettingsRepo,
  createTestTripsRepo,
  createTestTripMembersRepo,
  createTestUsersRepo,
  createTestPlacesRepo,
} from '../../helpers/test-uow';
import { Client } from '@modelcontextprotocol/sdk/client/index';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp';
import { ErrorCode } from '@modelcontextprotocol/sdk/types';

import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';

vi.mock('../../../src/db/database', async () => {
  const { createSnapshotTestDb, buildDbMock } = await import('../../helpers/db-mock');
  return buildDbMock(createSnapshotTestDb());
});

const { isAddonEnabledMock } = vi.hoisted(() => {
  const isAddonEnabledMock = vi.fn().mockReturnValue(true);
  return { isAddonEnabledMock };
});
// Was a module mock over addons.bridge. The `when:` gates read the controller's
// injected AddonsService now, so the toggle goes in through the constructor —
// which is the point of the change: the dependency is in the signature instead
// of behind an import path.
const addonsStub = {
  isAddonEnabled: isAddonEnabledMock,
  // The trip addons answer per user and per trip; this suite has no overrides, so both follow the switch.
  isEnabledForUserAnywhere: isAddonEnabledMock,
  isEnabledForTrip: isAddonEnabledMock,
  getCollabFeatures: () => ({ chat: true, notes: true, links: true, polls: true, whatsnext: true }),
} as unknown as AddonsService;

const { mockGetTripSummary } = vi.hoisted(() => ({
  mockGetTripSummary: vi.fn(),
}));

// The trip-summary prompt moved to the DI-discovered TripsMcp — its cases below
// exercise it through a hand-built registry over a stub TripsService whose
// getTripSummary is the same controllable mock the legacy path used.
let orm: TestOrm;
const tripsStub = {
  canAccessTrip: (tripId: number, userId: number) =>
    inContext(orm, (em) => em.getRepository(Trips).findAccessible(tripId, userId)),
  getRaw: async (tripId: number) => (await findRow(orm, Trips, { id: Number(tripId) })) ?? undefined,
} as unknown as TripsService;
// getTripSummary moved to TripReadModelService with the trip split; the mock is
// the same controllable one, one constructor slot further along.
const readModelStub = {
  getTripSummary: (tripId: number, viewerUserId?: number) => mockGetTripSummary(tripId, viewerUserId),
} as never;

// The three remaining prompts moved to their domains' @McpController classes:
// packing-list, budget-overview and the static-token notice. Built over the same
// in-memory DB so the cases below keep asserting real rows.

// The packing-list / budget-overview prompts live here since the trips.bridge
// fold; the summary rides the same readModelStub the trip-summary prompt uses.
let promptGuards: McpToolGuardsService;
let tripsMcp: TripsMcp;
let promptPackingService: PackingService;
let packingMcp: PackingMcp;
let promptBudget: BudgetService;
let budgetMcp: BudgetMcp;
let tripPromptsMcp: TripPromptsMcp;
beforeAll(async () => {
  orm = await createTestOrm(testDb);
  promptGuards = new McpToolGuardsService(
    await createTestTripsRepo(testDb),
    await createTestUsersRepo(testDb),
    new PermissionsService(await createTestAppSettingsRepo(testDb), await createTestUnitOfWork(testDb)),
    new RealtimeService(),
  );
  tripsMcp = new TripsMcp(
    tripsStub,
    { listItems: () => [] } as unknown as TodoService,
    { listPolls: () => [], countMessages: () => 0 } as unknown as CollabService,
    undefined as never,
    undefined as never,
    readModelStub,
    addonsStub,
    promptGuards,
    // The trip and roster writes: no prompt reaches a write.
    undefined as never,
    undefined as never,
  );
  promptPackingService = new PackingService(
    new PermissionsService(await createTestAppSettingsRepo(testDb), await createTestUnitOfWork(testDb)),
    new RealtimeService(),
    notificationsStub(),
    await createTestUnitOfWork(testDb),
    await createTestPackingItemsRepo(testDb),
    await createTestPackingItemContributorsRepo(testDb),
    await createTestPackingBagsRepo(testDb),
    await createTestPackingCategoryAssigneesRepo(testDb),
    await createTestPackingTemplatesRepo(testDb),
    await createTestPackingTemplateCategoriesRepo(testDb),
    await createTestPackingTemplateItemsRepo(testDb),
    await createTestTripsRepo(testDb),
    await createTestTripMembersRepo(testDb),
  );
  packingMcp = new PackingMcp(promptPackingService, addonsStub, promptGuards, {} as never);
  promptBudget = new BudgetService(
    new PermissionsService(await createTestAppSettingsRepo(testDb), await createTestUnitOfWork(testDb)),
    new ExchangeRatesService(),
    new RealtimeService(),
    await createTestUnitOfWork(testDb),
    ...(await budgetRepoArgs(testDb)),
  );
  budgetMcp = new BudgetMcp(
    promptBudget,
    new ExchangeRatesService(),
    new RuntimeEnvService(),
    new TripMembershipService(await createTestTripsRepo(testDb), await createTestTripMembersRepo(testDb)),
    addonsStub,
    promptGuards,
    // BudgetWritesService: a prompt writes nothing.
    {} as never,
    await createTestPlacesRepo(testDb),
    await createTestTripsRepo(testDb),
  );
  tripPromptsMcp = new TripPromptsMcp(tripsStub, readModelStub, promptPackingService, addonsStub);
});
const authMcp = new AuthMcp();

beforeEach(() => {
  resetTestDb(testDb);
  isAddonEnabledMock.mockReturnValue(true);

  // Default mock: returns a trip-summary-shaped value from the real in-memory DB
  // so the trip title / existence match what tests insert. `budget` mirrors the
  // real getTripSummary object shape ({ items, total, ... }) that prompts.ts reads
  // via budget.items/budget.total; packing stays an array (the packing prompt
  // tolerates it).
  mockGetTripSummary.mockImplementation(async (tripId: any) => {
    const trip = await findRow(orm, Trips, { id: Number(tripId) });
    if (!trip) return null;
    const members = [];
    for (const m of await findRows(orm, TripMembers, { trip: trip.id }, { id: 'asc' })) {
      const u = await findRow(orm, Users, { id: m.user_id });
      if (u) members.push({ id: u.id, name: u.username, email: u.email });
    }
    const budgetRows = await findRows(orm, BudgetItems, { trip: trip.id }, { id: 'asc' });
    const packingRows = await findRows(orm, PackingItems, { trip: trip.id }, { id: 'asc' });
    // The totals come from the same BudgetService.tripTotals the real summary uses.
    const totals = await promptBudget.tripTotals(tripId, trip.currency || 'EUR');
    return {
      trip,
      days: [],
      members,
      budget: {
        items: budgetRows,
        item_count: budgetRows.length,
        total: totals.total,
        by_category: totals.byCategory,
        currency: trip.currency,
        unconverted_item_ids: totals.unconverted,
      },
      packing: packingRows, // array shape; packing prompt tolerates it
      reservations: [],
      collabNotes: [],
    };
  });
});

afterAll(async () => {
  await orm.close();
  testDb.close();
});

const openSessions: Array<{ client: Client; server: McpServer }> = [];

afterEach(async () => {
  for (const { client, server } of openSessions.splice(0)) {
    await client.close();
    await server.close();
  }
});

/** A connected client over a fresh McpServer with the prompts registered for the given userId. */
async function buildServer(
  userId: number,
  opts: { isStaticToken?: boolean; scopes?: string[] | null } = {},
): Promise<Client> {
  const server = new McpServer({ name: 'trek-test', version: '1.0.0' });
  // Every prompt is DI-discovered now; attach them the way registerTools does in
  // production, including the isStaticToken flag the notice's `when` gate reads.
  await createTestRegistry([tripsMcp, tripPromptsMcp, packingMcp, budgetMcp, authMcp], {
    accessPolicy: trekMcpAccessPolicy,
    validateAccess: trekMcpValidateAccess,
  }).attach(server, { userId, scopes: opts.scopes ?? null, isStaticToken: opts.isStaticToken ?? false });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  openSessions.push({ client, server });
  return client;
}

/** Fetch a prompt over the transport; numeric ids go out as the strings a client sends. */
async function invokePrompt(client: Client, name: string, args: Record<string, string | number> = {}): Promise<string> {
  const wireArgs = Object.fromEntries(Object.entries(args).map(([key, value]) => [key, String(value)]));
  const result = await client.getPrompt({ name, arguments: wireArgs });
  const msg = result.messages[0];
  if (msg?.content?.type === 'text') return msg.content.text;
  return '';
}

/** Prompt names the session advertises. */
async function listRegisteredPrompts(client: Client): Promise<string[]> {
  return (await client.listPrompts()).prompts.map((p) => p.name);
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

/** Return only the text of a prompt result, ignoring error shapes. */
async function invokePromptText(client: Client, name: string, args: Record<string, string | number>): Promise<string> {
  return invokePrompt(client, name, args);
}

// ─────────────────────────────────────────────────────────────────────────────
// token_auth_notice
// ─────────────────────────────────────────────────────────────────────────────

describe('Prompt: token_auth_notice', () => {
  it('is registered and returns deprecation notice when isStaticToken=true', async () => {
    const { user } = createUser(testDb);
    const client = await buildServer(user.id, { isStaticToken: true });
    const names = await listRegisteredPrompts(client);
    expect(names).toContain('token_auth_notice');
    const text = await invokePrompt(client, 'token_auth_notice', {});
    expect(text).toContain('static API token');
    expect(text).toContain('deprecated');
  });

  it('answers a request that carries no arguments at all', async () => {
    const { user } = createUser(testDb);
    const client = await buildServer(user.id, { isStaticToken: true });
    // The SDK client sends no `arguments` key when none are given; a prompt
    // without arguments must not demand an empty object.
    const result = await client.getPrompt({ name: 'token_auth_notice' });
    expect(result.messages[0]?.content).toMatchObject({ type: 'text' });
  });

  it('is NOT registered when isStaticToken=false', async () => {
    const { user } = createUser(testDb);
    const client = await buildServer(user.id, { isStaticToken: false });
    const names = await listRegisteredPrompts(client);
    expect(names).not.toContain('token_auth_notice');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Prompt arguments on the wire (#2207)
// ─────────────────────────────────────────────────────────────────────────────

describe('Prompt arguments on the wire', () => {
  it.each(['trip-summary', 'packing-list', 'budget-overview'])(
    '%s takes the trip id as the string every client sends (#2207)',
    async (name) => {
      const { user } = createUser(testDb);
      const trip = createTrip(testDb, user.id, { title: 'Wire Trip' });
      createPackingItem(testDb, trip.id, { name: 'Charger', category: 'Tech' });

      const client = await buildServer(user.id);
      const result = await client.getPrompt({ name, arguments: { tripId: String(trip.id) } });
      expect(result.description).toContain('Wire Trip');
    },
  );

  it.each(['abc', '0', '-3', '1.5', '', '99999999999999999999'])(
    'rejects the trip id %j as invalid params instead of reaching the handler',
    async (tripId) => {
      const { user } = createUser(testDb);
      createTrip(testDb, user.id, { title: 'Untouched' });
      mockGetTripSummary.mockClear();

      const client = await buildServer(user.id);
      await expect(client.getPrompt({ name: 'trip-summary', arguments: { tripId } })).rejects.toMatchObject({
        code: ErrorCode.InvalidParams,
      });
      expect(mockGetTripSummary).not.toHaveBeenCalled();
    },
  );

  it('advertises tripId as a required argument of every trip prompt', async () => {
    const { user } = createUser(testDb);
    const client = await buildServer(user.id);
    const { prompts } = await client.listPrompts();
    const byName = Object.fromEntries(prompts.map((p) => [p.name, p.arguments]));
    expect(byName['trip-summary']).toEqual([{ name: 'tripId', description: 'Trip ID to summarize', required: true }]);
    expect(byName['packing-list']).toEqual([{ name: 'tripId', description: 'Trip ID', required: true }]);
    expect(byName['budget-overview']).toEqual([{ name: 'tripId', description: 'Trip ID', required: true }]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// trip-summary
// ─────────────────────────────────────────────────────────────────────────────

describe('Prompt: trip-summary', () => {
  it('is always registered regardless of addons', async () => {
    const { user } = createUser(testDb);
    const client = await buildServer(user.id);
    expect(await listRegisteredPrompts(client)).toContain('trip-summary');
  });

  it('returns access denied message for non-member trip', async () => {
    const { user } = createUser(testDb);
    const { user: other } = createUser(testDb);
    const trip = createTrip(testDb, other.id, { title: 'Private Trip' });

    const client = await buildServer(user.id);
    const text = await invokePrompt(client, 'trip-summary', { tripId: trip.id });
    expect(text.toLowerCase()).toContain('access denied');
  });

  it('includes trip title in output for a valid accessible trip', async () => {
    const { user } = createUser(testDb);
    const { user: member } = createUser(testDb);
    const trip = createTrip(testDb, user.id, { title: 'Paris Trip', start_date: '2026-07-01', end_date: '2026-07-03' });
    addTripMember(testDb, trip.id, member.id);

    const client = await buildServer(user.id);
    const text = await invokePrompt(client, 'trip-summary', { tripId: trip.id });
    expect(text).toContain('Paris Trip');
    expect(text).toContain('Dates: 2026-07-01 to 2026-07-03');
  });

  it('returns "Trip not found." when getTripSummary returns null for accessible trip', async () => {
    const { user } = createUser(testDb);
    const trip = createTrip(testDb, user.id, { title: 'Ghost Trip' });

    // Override mock to return null (covers lines 46-48 in prompts.ts)
    mockGetTripSummary.mockReturnValueOnce(null);

    const client = await buildServer(user.id);
    const text = await invokePromptText(client, 'trip-summary', { tripId: trip.id });
    expect(text).toContain('Trip not found.');
  });

  it('handles null optional trip fields gracefully (covers || fallbacks)', async () => {
    const { user } = createUser(testDb);
    const trip = createTrip(testDb, user.id, { title: '' });

    // Return summary with minimal trip fields (no title, no dates, no description)
    mockGetTripSummary.mockReturnValueOnce({
      trip: {
        id: trip.id,
        title: null,
        description: null,
        start_date: null,
        end_date: null,
        currency: null,
        user_id: user.id,
      },
      days: [],
      members: [],
      budget: [],
      packing: [],
      reservations: [],
      collabNotes: [],
    });

    const client = await buildServer(user.id);
    const text = await invokePromptText(client, 'trip-summary', { tripId: trip.id });
    expect(text).toContain('Untitled');
    expect(text).toContain('?'); // start/end date fallback
    expect(text).toContain('EUR'); // currency fallback
  });

  it('leaves out the sections whose addon is off for the trip, the rest as before', async () => {
    const { user } = createUser(testDb);
    const trip = createTrip(testDb, user.id, { title: 'Lisbon' });
    isAddonEnabledMock.mockImplementation((tripOrId: unknown, id?: string) =>
      typeof tripOrId === 'number' && id !== undefined ? id === 'collab' : true,
    );

    const client = await buildServer(user.id);
    const text = await invokePromptText(client, 'trip-summary', { tripId: trip.id });
    expect(text).toContain('Lisbon');
    expect(text).toContain('Reservations:');
    expect(text).toContain('Collab Notes:');
    expect(text).not.toContain('Packing:');
    expect(text).not.toContain('Budget:');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// packing-list
// ─────────────────────────────────────────────────────────────────────────────

describe('Prompt: packing-list', () => {
  it('prompt is NOT registered when packing addon is disabled', async () => {
    isAddonEnabledMock.mockReturnValue(false);
    const { user } = createUser(testDb);
    const client = await buildServer(user.id);
    expect(await listRegisteredPrompts(client)).not.toContain('packing-list');
  });

  it('prompt is registered when packing addon is enabled', async () => {
    // isAddonEnabledMock returns true by default
    const { user } = createUser(testDb);
    const client = await buildServer(user.id);
    expect(await listRegisteredPrompts(client)).toContain('packing-list');
  });

  it('returns access denied for non-member trip', async () => {
    const { user } = createUser(testDb);
    const { user: other } = createUser(testDb);
    const trip = createTrip(testDb, other.id);

    const client = await buildServer(user.id);
    const text = await invokePrompt(client, 'packing-list', { tripId: trip.id });
    expect(text.toLowerCase()).toContain('access denied');
  });

  it('returns "No packing items found" when trip has no packing items', async () => {
    const { user } = createUser(testDb);
    const trip = createTrip(testDb, user.id, { title: 'Empty Trip' });

    const client = await buildServer(user.id);
    const text = await invokePrompt(client, 'packing-list', { tripId: trip.id });
    expect(text).toContain('No packing items found');
  });

  it('returns formatted checklist with category groups when items exist', async () => {
    const { user } = createUser(testDb);
    const trip = createTrip(testDb, user.id, { title: 'Beach Trip' });
    createPackingItem(testDb, trip.id, { name: 'Sunscreen', category: 'Essentials' });
    createPackingItem(testDb, trip.id, { name: 'Passport', category: 'Documents' });

    const client = await buildServer(user.id);
    const text = await invokePrompt(client, 'packing-list', { tripId: trip.id });
    expect(text).toContain('Packing List');
    expect(text).toContain('Sunscreen');
    expect(text).toContain('Passport');
    expect(text).toContain('Essentials');
    expect(text).toContain('Documents');
    // Items should be in checklist format
    expect(text).toMatch(/\[[ x]\]/);
  });

  it('reads the trip title without building the whole trip summary (#2525)', async () => {
    const { user } = createUser(testDb);
    const trip = createTrip(testDb, user.id, { title: 'Null Trip' });
    createPackingItem(testDb, trip.id, { name: 'Toothbrush', category: 'Hygiene' });
    mockGetTripSummary.mockClear();

    const client = await buildServer(user.id);
    const text = await invokePromptText(client, 'packing-list', { tripId: trip.id });
    expect(text).toContain('Toothbrush');
    expect(text).toContain('Packing List: Null Trip');
    // The summary adds the budget up, and that can wait on a rates fetch.
    expect(mockGetTripSummary).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// budget-overview
// ─────────────────────────────────────────────────────────────────────────────

describe('Prompt: budget-overview', () => {
  it('prompt is NOT registered when budget addon is disabled', async () => {
    isAddonEnabledMock.mockReturnValue(false);
    const { user } = createUser(testDb);
    const client = await buildServer(user.id);
    expect(await listRegisteredPrompts(client)).not.toContain('budget-overview');
  });

  it('prompt is registered when budget addon is enabled', async () => {
    const { user } = createUser(testDb);
    const client = await buildServer(user.id);
    expect(await listRegisteredPrompts(client)).toContain('budget-overview');
  });

  it('returns access denied for non-member trip', async () => {
    const { user } = createUser(testDb);
    const { user: other } = createUser(testDb);
    const trip = createTrip(testDb, other.id);

    const client = await buildServer(user.id);
    const text = await invokePrompt(client, 'budget-overview', { tripId: trip.id });
    expect(text.toLowerCase()).toContain('access denied');
  });

  it('produces output for an accessible trip (budget prompt invocation)', async () => {
    const { user } = createUser(testDb);
    const trip = createTrip(testDb, user.id, { title: 'Budget Trip' });

    const client = await buildServer(user.id);
    const text = await invokePrompt(client, 'budget-overview', { tripId: trip.id });
    expect(text).toContain('Budget Trip');
  });

  it('produces output for an accessible trip with budget items', async () => {
    const { user } = createUser(testDb);
    const trip = createTrip(testDb, user.id, { title: 'Italy Trip' });
    createBudgetItem(testDb, trip.id, { name: 'Flight', category: 'Transport', total_price: 300 });
    createBudgetItem(testDb, trip.id, { name: 'Hotel', category: 'Accommodation', total_price: 500 });

    const client = await buildServer(user.id);
    const text = await invokePrompt(client, 'budget-overview', { tripId: trip.id });
    expect(text).toContain('Italy Trip');
    expect(text).toContain('Total: 800');
  });

  it('returns "Trip not found." when getTripSummary returns null for accessible trip', async () => {
    const { user } = createUser(testDb);
    const trip = createTrip(testDb, user.id, { title: 'Ghost Trip' });

    // Override mock to return null (covers lines 116-118 in prompts.ts)
    mockGetTripSummary.mockReturnValueOnce(null);

    const client = await buildServer(user.id);
    const text = await invokePromptText(client, 'budget-overview', { tripId: trip.id });
    expect(text).toContain('Trip not found.');
  });

  it('renders budget by category with correct totals and per-person calculation', async () => {
    const { user } = createUser(testDb);
    const { user: member } = createUser(testDb);
    const trip = createTrip(testDb, user.id, { title: 'Budget Trip' });
    addTripMember(testDb, trip.id, member.id);
    createBudgetItem(testDb, trip.id, { name: 'Flight', category: 'Transport', total_price: 200 });
    createBudgetItem(testDb, trip.id, { name: 'Bus', category: 'Transport', total_price: 50 });
    createBudgetItem(testDb, trip.id, { name: 'Hotel', category: 'Accommodation', total_price: 300 });

    const client = await buildServer(user.id);
    const text = await invokePromptText(client, 'budget-overview', { tripId: trip.id });
    expect(text).toContain('Budget Trip');
    // Totals group by the fixed Costs key, whatever case the expense was stored in (#2835).
    expect(text).toContain('- transport: 250');
    expect(text).toContain('- accommodation: 300');
    expect(text).toContain('550');
  });

  it('prints a foreign-currency bill at the rate it was booked at, not as that many euros (#2525)', async () => {
    const { user } = createUser(testDb);
    const trip = createTrip(testDb, user.id, { title: 'Dollar Trip' });
    await promptBudget.createBudgetItem(trip.id, {
      name: 'Aparthotel Silver',
      category: 'Accommodation',
      currency: 'USD',
      exchange_rate: 1.17,
      payers: [{ user_id: user.id, amount: 801.76 }],
      members: [{ user_id: user.id }],
    });
    createBudgetItem(testDb, trip.id, { name: 'Dinner', category: 'Food', total_price: 100 });

    const client = await buildServer(user.id);
    const text = await invokePromptText(client, 'budget-overview', { tripId: trip.id });
    // 801.76 USD at 1.17 is 685.26 EUR. Summed as stored it read "Total: 901.76 EUR".
    expect(text).toContain('Total: 785.26 EUR');
    expect(text).toContain('- accommodation: 685.26 EUR');
    expect(text).toContain('- food: 100 EUR');
    expect(text).not.toContain('801.76');
  });

  it('says how many expenses no exchange rate could put into the total', async () => {
    const { user } = createUser(testDb);
    const trip = createTrip(testDb, user.id, { title: 'Dong Trip' });
    // Stored with the "not frozen" rate 1, and no rates to convert it with.
    await promptBudget.createBudgetItem(trip.id, {
      name: 'Pho',
      category: 'Food',
      currency: 'VND',
      total_price: 8920000,
      members: [{ user_id: user.id }],
    });
    createBudgetItem(testDb, trip.id, { name: 'Dinner', category: 'Food', total_price: 100 });

    const client = await buildServer(user.id);
    const text = await invokePromptText(client, 'budget-overview', { tripId: trip.id });
    expect(text).toContain('Total: 100 EUR');
    expect(text).toContain('1 expense(s) not counted yet: no exchange rate.');
    expect(text).not.toContain('8920000');
  });

  it('adds no such line when every expense converts', async () => {
    const { user } = createUser(testDb);
    const trip = createTrip(testDb, user.id, { title: 'Euro Trip' });
    createBudgetItem(testDb, trip.id, { name: 'Dinner', category: 'Food', total_price: 100 });

    const client = await buildServer(user.id);
    const text = await invokePromptText(client, 'budget-overview', { tripId: trip.id });
    expect(text).not.toContain('not counted yet');
  });

  it('renders "No expenses recorded." when budget array is empty', async () => {
    const { user } = createUser(testDb);
    const trip = createTrip(testDb, user.id, { title: 'Empty Budget' });

    const client = await buildServer(user.id);
    const text = await invokePromptText(client, 'budget-overview', { tripId: trip.id });
    expect(text).toContain('No expenses recorded.');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// OAuth scopes
// ─────────────────────────────────────────────────────────────────────────────

describe('Prompt scopes', () => {
  const TRIP_PROMPTS = ['trip-summary', 'packing-list', 'budget-overview'];

  // Each token keeps one other prompt, so the session still serves prompts at all.
  it.each([
    ['trip-summary', 'budget:read'],
    ['packing-list', 'budget:read'],
    ['budget-overview', 'packing:read'],
  ])('%s is neither listed nor served for a token holding only %s', async (name, scope) => {
    const { user } = createUser(testDb);
    const trip = createTrip(testDb, user.id, { title: 'Scoped Trip' });
    createBudgetItem(testDb, trip.id, { name: 'Dinner', category: 'Food', total_price: 100 });
    createPackingItem(testDb, trip.id, { name: 'Passport', category: 'Documents' });

    const client = await buildServer(user.id, { scopes: [scope] });
    const names = await listRegisteredPrompts(client);
    expect(names.length).toBeGreaterThan(0);
    expect(names).not.toContain(name);
    await expect(client.getPrompt({ name, arguments: { tripId: String(trip.id) } })).rejects.toThrow(name);
  });

  it('a token with an unrelated scope is served no prompt at all', async () => {
    const { user } = createUser(testDb);
    const trip = createTrip(testDb, user.id, { title: 'Scoped Trip' });

    const client = await buildServer(user.id, { scopes: ['weather:read'] });
    await Promise.all(
      TRIP_PROMPTS.map((name) =>
        expect(client.getPrompt({ name, arguments: { tripId: String(trip.id) } })).rejects.toThrow(),
      ),
    );
  });

  it.each([
    ['budget-overview', 'budget:read'],
    ['packing-list', 'packing:read'],
    ['trip-summary', 'trips:read'],
  ])('%s is served with %s', async (name, scope) => {
    const { user } = createUser(testDb);
    const trip = createTrip(testDb, user.id, { title: 'Scoped Trip' });
    createPackingItem(testDb, trip.id, { name: 'Passport', category: 'Documents' });

    const client = await buildServer(user.id, { scopes: [scope] });
    expect(await listRegisteredPrompts(client)).toContain(name);
    const result = await client.getPrompt({ name, arguments: { tripId: String(trip.id) } });
    expect(result.description).toContain('Scoped Trip');
  });

  it('trip-summary leaves out every section the token may not read, as get_trip_summary does', async () => {
    const { user } = createUser(testDb);
    const trip = createTrip(testDb, user.id, { title: 'Scoped Trip' });
    const SECTIONS = ['Packing:', 'Budget:', 'Reservations:', 'Collab Notes:'];

    const narrow = await invokePrompt(await buildServer(user.id, { scopes: ['trips:read'] }), 'trip-summary', {
      tripId: trip.id,
    });
    expect(narrow).toContain('Trip: Scoped Trip');
    for (const section of SECTIONS) expect(narrow).not.toContain(section);

    const wide = await invokePrompt(
      await buildServer(user.id, {
        scopes: ['trips:read', 'packing:read', 'budget:read', 'reservations:read', 'collab:read'],
      }),
      'trip-summary',
      { tripId: trip.id },
    );
    for (const section of SECTIONS) expect(wide).toContain(section);
  });
});
