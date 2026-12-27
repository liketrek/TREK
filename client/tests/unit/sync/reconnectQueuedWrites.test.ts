/**
 * A reconnect that leaves writes in the queue (#3503): the real queue, triggers,
 * trip sync, repos and trip store against a server that fails the first replay.
 */
import type { TourListItem } from '@trek/shared';
import 'fake-indexeddb/auto';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAll, MUTATION_SCHEMA_VERSION, offlineDb, replaceTripTours } from '../../../src/db/offlineDb';
import { assignmentRepo } from '../../../src/repo/assignmentRepo';
import { budgetRepo } from '../../../src/repo/budgetRepo';
import { fileRepo } from '../../../src/repo/fileRepo';
import { packingRepo } from '../../../src/repo/packingRepo';
import { placeRepo } from '../../../src/repo/placeRepo';
import { reservationRepo } from '../../../src/repo/reservationRepo';
import { todoRepo } from '../../../src/repo/todoRepo';
import { tourPackingLinkRepo } from '../../../src/repo/tourPackingLinkRepo';
import { tripRepo } from '../../../src/repo/tripRepo';
import { useTripStore } from '../../../src/store/tripStore';
import { setAuthed } from '../../../src/sync/authGate';
import { generateUUID, mutationQueue } from '../../../src/sync/mutationQueue';
import { registerSyncTriggers, unregisterSyncTriggers } from '../../../src/sync/syncTriggers';
import { tripSyncManager } from '../../../src/sync/tripSyncManager';
import {
  buildAssignment,
  buildBudgetItem,
  buildDay,
  buildPackingItem,
  buildPlace,
  buildReservation,
  buildTodoItem,
  buildTrip,
  buildTripFile,
} from '../../helpers/factories';
import { server } from '../../helpers/msw/server';

let openTrips: string[] = [];
let refetch: ((tripId: string) => void) | null = null;
vi.mock('../../../src/api/websocket', () => ({
  connect: vi.fn(),
  disconnect: vi.fn(),
  getSocketId: () => null,
  addListener: vi.fn(),
  removeListener: vi.fn(),
  reconnectNow: vi.fn(),
  setPreReconnectHook: vi.fn(),
  setRefetchCallback: (fn: ((tripId: string) => void) | null) => {
    refetch = fn;
  },
  getActiveTrips: () => openTrips,
}));
vi.mock('../../../src/sync/tilePrefetcher', () => ({ prefetchTilesForTrip: vi.fn(async () => {}) }));
vi.mock('../../../src/sync/placePrefetcher', () => ({ prefetchPlacesForTrip: vi.fn(async () => 0) }));

const T = { trip_id: 1 };
const trip = buildTrip({ id: 1, end_date: null });

/** What the server holds: a trip with one or two rows of each kind. */
const seed = () => ({
  days: [
    buildDay({
      id: 10,
      ...T,
      assignments: [buildAssignment({ id: 100, day_id: 10 }), buildAssignment({ id: 101, day_id: 10 })],
      notes_items: [],
    }),
  ],
  places: [buildPlace({ id: 20, name: 'Old name', ...T }), buildPlace({ id: 21, name: 'Deleted here', ...T })],
  packing: [buildPackingItem({ id: 30, name: 'Old name', ...T })],
  todo: [buildTodoItem({ id: 40, name: 'Old name', ...T })],
  budget: [buildBudgetItem({ id: 50, name: 'Old name', ...T })],
  reservations: [buildReservation({ id: 60, title: 'Old name', ...T })],
  files: [buildTripFile({ id: 70, description: 'Old name', url: '', ...T })],
});
let remote: ReturnType<typeof seed>;
/** 'down' answers every write with a 5xx. */
let writes: 'down' | 'up';
let reads: number;

function serve(): void {
  const read = (path: string, body: () => object) =>
    http.get(path, () => {
      reads++;
      return HttpResponse.json(body() as Record<string, unknown>);
    });
  server.use(
    http.get('/api/trips', ({ request }) =>
      HttpResponse.json({ trips: new URL(request.url).searchParams.has('archived') ? [] : [trip] })
    ),
    read('/api/trips/1/bundle', () => ({
      trip,
      days: remote.days,
      places: remote.places,
      packingItems: remote.packing,
      todoItems: remote.todo,
      budgetItems: remote.budget,
      reservations: remote.reservations,
      files: remote.files,
    })),
    http.get('/api/trips/1', () => HttpResponse.json({ trip })),
    read('/api/trips/1/days', () => ({ days: remote.days })),
    read('/api/trips/1/places', () => ({ places: remote.places })),
    read('/api/trips/1/packing', () => ({ items: remote.packing })),
    read('/api/trips/1/todo', () => ({ items: remote.todo })),
    read('/api/trips/1/budget', () => ({ items: remote.budget })),
    read('/api/trips/1/reservations', () => ({ reservations: remote.reservations })),
    read('/api/trips/1/files', () => ({ files: remote.files })),
    http.post('/api/trips/1/places', async ({ request }) => {
      if (writes === 'down') return new HttpResponse(null, { status: 503 });
      const place = buildPlace({ id: 22, ...T, ...((await request.json()) as object) });
      remote.places.push(place);
      return HttpResponse.json({ place });
    })
  );
}

const setOnline = (value: boolean) =>
  Object.defineProperty(navigator, 'onLine', { value, writable: true, configurable: true });

/** Until the queue, the trip sync and the refresh have settled. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

async function goOnline(): Promise<void> {
  setOnline(true);
  window.dispatchEvent(new Event('online'));
  await settle();
}

beforeEach(async () => {
  await clearAll();
  mutationQueue._resetFlushing();
  tripSyncManager._resetSyncing();
  setAuthed(true);
  setOnline(true);
  remote = seed();
  writes = 'down';
  openTrips = ['1'];
  reads = 0;
  serve();
  registerSyncTriggers();
  await tripSyncManager.syncAll();
  await useTripStore.getState().loadTrip(1);
});

afterEach(async () => {
  await settle();
  unregisterSyncTriggers();
  setAuthed(false);
  vi.restoreAllMocks();
});

describe('a reconnect that leaves writes queued', () => {
  it('FE-SYNC-QUEUED-001: keeps queued creates, edits and deletes of every table in the store and in Dexie', async () => {
    setOnline(false);
    const { place } = await placeRepo.create(1, { name: 'Added offline' });
    await placeRepo.update(1, 20, { name: 'New name' });
    await placeRepo.delete(1, 21);
    await packingRepo.update(1, 30, { name: 'New name' });
    await todoRepo.update(1, 40, { name: 'New name' });
    await budgetRepo.update(1, 50, { name: 'New name' });
    await reservationRepo.update(1, 60, { title: 'New name' });
    await fileRepo.update(1, 70, { description: 'New name' });
    await assignmentRepo.remove(1, 10, 101);
    await useTripStore.getState().loadTrip(1);
    reads = 0;

    await goOnline();
    // The socket's own reconnect runs the same refresh.
    refetch?.('1');
    await settle();

    expect(await mutationQueue.pendingCount()).toBe(9);
    expect(reads).toBe(0);
    const names = (rows: { id: number; name?: string }[]) => rows.map((row) => [row.id, row.name]);
    const places = [
      [place.id, 'Added offline'],
      [20, 'New name'],
    ];
    const state = useTripStore.getState();
    expect(names(state.places)).toEqual(places);
    expect(state.packingItems[0].name).toBe('New name');
    expect(state.todoItems[0].name).toBe('New name');
    expect(state.budgetItems[0].name).toBe('New name');
    expect(state.reservations[0].title).toBe('New name');
    expect(state.files[0].description).toBe('New name');
    expect(state.assignments['10'].map((a) => a.id)).toEqual([100]);

    expect(names(await offlineDb.places.toArray())).toEqual(places);
    expect((await offlineDb.packingItems.get(30))?.name).toBe('New name');
    expect((await offlineDb.todoItems.get(40))?.name).toBe('New name');
    expect((await offlineDb.budgetItems.get(50))?.name).toBe('New name');
    expect((await offlineDb.reservations.get(60))?.title).toBe('New name');
    expect((await offlineDb.tripFiles.get(70))?.description).toBe('New name');
    expect((await offlineDb.days.get(10))?.assignments?.map((a) => a.id)).toEqual([100]);
  });

  it('FE-SYNC-QUEUED-002: shows the real row and what others changed once a later flush sent the create', async () => {
    setOnline(false);
    const { place } = await placeRepo.create(1, { name: 'Added offline' });
    await useTripStore.getState().loadTrip(1);
    remote.places.push(buildPlace({ id: 25, name: 'From a friend', ...T }));
    await goOnline();
    expect(useTripStore.getState().places.map((p) => p.id)).toContain(place.id);

    // The backoff has run out and the tab comes to the front.
    writes = 'up';
    await offlineDb.mutationQueue.toCollection().modify({ retryAfter: undefined });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() =>
      expect(
        useTripStore
          .getState()
          .places.map((p) => p.id)
          .sort()
      ).toEqual([20, 21, 22, 25])
    );
    // The trip sync that passed over the trip is made up for, the rest of the bundle included.
    await vi.waitFor(async () => expect((await offlineDb.places.toArray()).map((p) => p.id)).toEqual([20, 21, 22, 25]));
  });

  it('FE-SYNC-QUEUED-003: a trip whose write is parked for good still receives what others change', async () => {
    setOnline(false);
    await placeRepo.update(1, 20, { name: 'New name' });
    await placeRepo.update(1, 20, { name: 'Newer name' });
    const [first] = await offlineDb.mutationQueue.orderBy('createdAt').toArray();
    remote.places.push(buildPlace({ id: 25, name: 'From a friend', ...T }));

    for (const status of ['failed', 'conflict'] as const) {
      await offlineDb.mutationQueue.update(first.id, { status });
      useTripStore.setState({ places: [] });
      await goOnline();
      // The second edit waits behind the parked one and counts as little.
      expect(await mutationQueue.pendingCount()).toBe(1);
      expect(useTripStore.getState().places.map((p) => p.id)).toEqual([20, 21, 25]);
      expect(await offlineDb.places.get(25)).toBeDefined();
    }
  });

  it('FE-SYNC-QUEUED-004: makes up for the passed over download of a trip that is not open', async () => {
    openTrips = [];
    setOnline(false);
    await placeRepo.create(1, { name: 'Added offline' });
    remote.places.push(buildPlace({ id: 25, name: 'From a friend', ...T }));
    await goOnline();
    expect(await offlineDb.places.get(25)).toBeUndefined();

    writes = 'up';
    await offlineDb.mutationQueue.toCollection().modify({ retryAfter: undefined });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(async () => expect(await offlineDb.places.get(25)).toBeDefined());
  });

  it('FE-SYNC-QUEUED-011: tries a passed over trip again after its download or the trip list failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    openTrips = [];
    setOnline(false);
    await placeRepo.create(1, { name: 'Added offline' });
    remote.places.push(buildPlace({ id: 25, name: 'From a friend', ...T }));
    await goOnline();

    writes = 'up';
    await offlineDb.mutationQueue.toCollection().modify({ retryAfter: undefined });
    const comeBack = async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await settle();
    };
    let asked = 0;
    const answerOnce = (path: string, answer: () => Response) =>
      server.use(
        http.get(
          path,
          () => {
            asked++;
            return answer();
          },
          { once: true }
        )
      );
    for (const answer of [
      () => HttpResponse.error(),
      () => new HttpResponse(null, { status: 502 }),
      () => new HttpResponse(null, { status: 429 }),
    ]) {
      answerOnce('/api/trips/1/bundle', answer);
      await comeBack();
    }
    expect(asked).toBe(3);

    // A full sync that cannot read the trips does not forget it either.
    answerOnce('/api/trips', () => new HttpResponse(null, { status: 502 }));
    answerOnce('/api/trips', () => new HttpResponse(null, { status: 502 }));
    await goOnline();
    expect(await offlineDb.places.get(25)).toBeUndefined();

    await comeBack();
    expect(await offlineDb.places.get(25)).toBeDefined();
  });

  it('FE-SYNC-QUEUED-012: stops asking for a passed over trip the server refuses or no longer lists', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    openTrips = [];
    const leaveOut = async () => {
      writes = 'down';
      setOnline(false);
      await placeRepo.create(1, { name: 'Added offline' });
      await goOnline();
      writes = 'up';
      await offlineDb.mutationQueue.toCollection().modify({ retryAfter: undefined });
    };
    let asked = 0;
    const refuse = http.get('/api/trips/1/bundle', () => {
      asked++;
      return new HttpResponse(null, { status: 404 });
    });
    const comeBack = async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await settle();
    };

    await leaveOut();
    server.use(refuse);
    await comeBack();
    await comeBack();
    expect(asked).toBe(1);

    await leaveOut();
    server.use(http.get('/api/trips', () => HttpResponse.json({ trips: [] })));
    await goOnline();
    await comeBack();
    expect(asked).toBe(1);
  });

  it('FE-SYNC-QUEUED-008: a trip opened again while writes wait keeps them and shows what others added', async () => {
    remote.todo.push(buildTodoItem({ id: 41, name: 'Second', ...T }));
    await tripSyncManager.syncAll();
    setOnline(false);
    const { place } = await placeRepo.create(1, { name: 'Added offline' });
    await placeRepo.update(1, 20, { name: 'New name' });
    await placeRepo.delete(1, 21);
    await packingRepo.update(1, 30, { name: 'New name' });
    await todoRepo.reorder(1, [41, 40]);
    await budgetRepo.update(1, 50, { name: 'New name' });
    await reservationRepo.update(1, 60, { title: 'New name' });
    await fileRepo.update(1, 70, { description: 'New name' });
    await assignmentRepo.remove(1, 10, 101);
    await tripRepo.update(1, { title: 'New title' });
    remote.places.push(buildPlace({ id: 25, name: 'From a friend', ...T }));
    await goOnline();

    const store = useTripStore.getState;
    const expectOwnChanges = () => {
      const state = store();
      expect(state.trip?.title).toBe('New title');
      expect(state.places.map((p) => [p.id, p.name])).toEqual([
        [place.id, 'Added offline'],
        [20, 'New name'],
        [25, 'From a friend'],
      ]);
      expect(state.packingItems[0].name).toBe('New name');
      expect(state.todoItems.map((item) => [item.id, item.sort_order])).toEqual([
        [40, 1],
        [41, 0],
      ]);
      expect(state.budgetItems[0].name).toBe('New name');
      expect(state.reservations[0].title).toBe('New name');
      expect(state.files[0].description).toBe('New name');
      expect(state.assignments['10'].map((a) => a.id)).toEqual([100]);
    };
    await store().loadTrip(1);
    expectOwnChanges();
    // The lists a tab, a stay or an import reads on their own.
    await Promise.all([
      store().refreshDays(1),
      store().refreshPlaces(1),
      store().reloadPackingItems(1),
      store().loadBudgetItems(1),
      store().loadReservations(1),
      store().loadFiles(1),
    ]);
    expectOwnChanges();

    await settle();
    expect((await offlineDb.trips.get(1))?.title).toBe('New title');
    expect((await offlineDb.places.toArray()).map((p) => p.name)).toEqual([
      'Added offline',
      'New name',
      'From a friend',
    ]);
    expect((await offlineDb.reservations.get(60))?.title).toBe('New name');
    expect((await offlineDb.days.get(10))?.assignments?.map((a) => a.id)).toEqual([100]);
  });

  it('FE-SYNC-QUEUED-009: a trip prepared for offline is downloaded around the writes that wait', async () => {
    // Opened once and never downloaded: the days are here, the bookings are not.
    await offlineDb.syncMeta.clear();
    await offlineDb.reservations.clear();
    await offlineDb.tripFiles.clear();
    setOnline(false);
    const { place } = await placeRepo.create(1, { name: 'Added offline' });
    await placeRepo.update(1, 20, { name: 'New name' });
    setOnline(true);

    expect(await tripSyncManager.prepareForOffline(undefined, trip)).toEqual({ status: 'done', trips: 1 });
    expect(await offlineDb.syncMeta.get(1)).toBeDefined();
    expect(await offlineDb.reservations.count()).toBe(1);
    expect(await offlineDb.tripFiles.count()).toBe(1);
    expect((await offlineDb.places.toArray()).map((p) => [p.id, p.name])).toEqual([
      [place.id, 'Added offline'],
      [20, 'New name'],
      [21, 'Deleted here'],
    ]);

    // A trip that was downloaded before is brought up to date as well.
    remote.reservations.push(buildReservation({ id: 61, title: 'New booking', ...T }));
    expect(await tripSyncManager.prepareForOffline(undefined, trip)).toEqual({ status: 'done', trips: 1 });
    expect(await offlineDb.reservations.get(61)).toBeDefined();
    expect((await offlineDb.places.get(20))?.name).toBe('New name');
  });

  it('FE-SYNC-QUEUED-010: a tour changed or deleted here stays that way in a download', async () => {
    const tour = (place_id: number, name: string) => ({ place_id, name }) as TourListItem;
    await replaceTripTours(1, [tour(20, 'Changed here'), tour(23, 'Old name')]);
    const queue = (method: 'PUT' | 'DELETE', resource: string, entityId: number) =>
      mutationQueue.enqueue({ id: generateUUID(), tripId: 1, method, url: '', body: {}, resource, entityId });
    await queue('PUT', 'tours', 20);
    await queue('DELETE', 'places', 21);

    await replaceTripTours(1, [tour(20, 'Old name'), tour(21, 'Deleted here'), tour(23, 'New name')]);
    expect((await offlineDb.tours.toArray()).map((t) => [t.place_id, t.name])).toEqual([
      [20, 'Changed here'],
      [23, 'New name'],
    ]);
  });

  it('FE-SYNC-QUEUED-011: letting go of a packing list that waits leaves the place of the tour alone', async () => {
    await replaceTripTours(1, [{ place_id: 20, name: 'Ridge walk' } as TourListItem]);
    setOnline(false);
    await tourPackingLinkRepo.unlink(1, 20);
    await placeRepo.delete(1, 21);
    setOnline(true);

    await useTripStore.getState().loadTrip(1);
    await settle();
    expect(useTripStore.getState().places.map((p) => p.id)).toEqual([20]);
    expect((await offlineDb.places.toArray()).map((p) => p.id)).toEqual([20]);
  });

  it('FE-SYNC-QUEUED-005: a trip taken off the device is downloaded although it holds queued writes', async () => {
    setOnline(false);
    await placeRepo.update(1, 20, { name: 'New name' });
    await offlineDb.places.clear();
    await offlineDb.days.clear();
    await offlineDb.syncMeta.clear();
    await goOnline();
    expect(await offlineDb.places.count()).toBe(2);
  });
});

describe('mutationQueue.hasWaitingWrites', () => {
  const edit = async (tripId: number, entityId: number, change: object = {}) => {
    const id = await mutationQueue.enqueue({
      id: generateUUID(),
      tripId,
      method: 'PUT',
      url: `/trips/${tripId}/places/${entityId}`,
      body: {},
      resource: 'places',
      entityId,
    });
    await offlineDb.mutationQueue.update(id, change);
  };

  it('FE-SYNC-QUEUED-006: counts what a flush will send, not what is parked, held back or from a newer build', async () => {
    expect(await mutationQueue.hasWaitingWrites(5)).toBe(false);
    await edit(5, 1, { status: 'failed' });
    await edit(5, 1);
    await edit(5, 2, { schemaVersion: MUTATION_SCHEMA_VERSION + 1 });
    await edit(5, 2);
    expect(await mutationQueue.hasWaitingWrites(5)).toBe(false);

    await edit(5, 3, { status: 'syncing', syncingSince: Date.now() });
    expect(await mutationQueue.hasWaitingWrites(5)).toBe(true);
    expect(await mutationQueue.hasWaitingWrites(6)).toBe(false);
  });

  it('FE-SYNC-QUEUED-007: an unreadable queue holds nothing back', async () => {
    expect(await mutationQueue.hasWaitingWrites(NaN)).toBe(false);
  });
});
