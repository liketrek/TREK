/**
 * syncTriggers — reconnect/online wiring (H1).
 *
 * Verifies the previously-dead refetch path is wired: on WS reconnect and on the
 * `online` event the active trip's store is re-hydrated (after the queue flush).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const flush = vi.fn(() => Promise.resolve());
const syncAll = vi.fn(() => Promise.resolve());
const hydrate = vi.fn(() => Promise.resolve());
const loadSettings = vi.fn(() => Promise.resolve());
const reloadVisits = vi.fn();
const loadTripAddons = vi.fn(() => Promise.resolve());

let refetchCb: ((tripId: string) => void) | null = null;
let preReconnect: (() => Promise<void>) | null = null;
let settingsLoaded = false;
let authenticated = true;

vi.mock('../../../src/sync/mutationQueue', () => ({
  mutationQueue: { flush: () => flush() },
}));
vi.mock('../../../src/sync/tripSyncManager', () => ({
  tripSyncManager: { syncAll: () => syncAll() },
}));
let reconnects = 0;
vi.mock('../../../src/api/websocket', () => ({
  setPreReconnectHook: (fn: (() => Promise<void>) | null) => { preReconnect = fn; },
  setRefetchCallback: (fn: ((tripId: string) => void) | null) => { refetchCb = fn; },
  getActiveTrips: () => ['7'],
  reconnectNow: () => { reconnects++; },
}));
vi.mock('../../../src/store/tripStore', () => ({
  useTripStore: { getState: () => ({ hydrateActiveTrip: hydrate }) },
}));
vi.mock('../../../src/store/tourVisitStore', () => ({
  reloadTourVisits: (tripId: string) => reloadVisits(tripId),
}));
vi.mock('../../../src/store/tripAddonsStore', () => ({
  useTripAddonsStore: { getState: () => ({ load: loadTripAddons }) },
}));
vi.mock('../../../src/store/settingsStore', () => ({
  useSettingsStore: { getState: () => ({ isLoaded: settingsLoaded, loadSettings }) },
}));
vi.mock('../../../src/store/authStore', () => ({
  useAuthStore: { getState: () => ({ isAuthenticated: authenticated }) },
}));

import { registerSyncTriggers, unregisterSyncTriggers } from '../../../src/sync/syncTriggers';
import { setForcedOffline } from '../../../src/sync/networkMode';

const setBrowserOnline = (value: boolean) => {
  Object.defineProperty(navigator, 'onLine', { value, writable: true, configurable: true });
  window.dispatchEvent(new Event(value ? 'online' : 'offline'));
};

const flushMicrotasks = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

beforeEach(() => {
  flush.mockClear(); syncAll.mockClear(); hydrate.mockClear(); loadSettings.mockClear(); reloadVisits.mockClear(); loadTripAddons.mockClear();
  refetchCb = null; preReconnect = null; reconnects = 0;
  settingsLoaded = false; authenticated = true;
  Object.defineProperty(navigator, 'onLine', { value: true, writable: true, configurable: true });
});

afterEach(() => {
  unregisterSyncTriggers();
  setForcedOffline(false);
});

describe('syncTriggers', () => {
  it('registers a refetch callback that hydrates the active trip', () => {
    registerSyncTriggers();
    expect(refetchCb).toBeTypeOf('function');
    refetchCb!('7');
    expect(hydrate).toHaveBeenCalledWith('7');
  });

  it('the refetch after a reconnect also reads the walk visits of the trip again (CW-03)', () => {
    registerSyncTriggers();
    refetchCb?.('7');
    expect(reloadVisits).toHaveBeenCalledWith('7');
  });

  it('the refetch after a reconnect reads the trip addons again, a switch pushed while the socket was down included', () => {
    registerSyncTriggers();
    refetchCb?.('7');
    expect(loadTripAddons).toHaveBeenCalledWith(7);
  });

  it('also registers the pre-reconnect flush hook', () => {
    registerSyncTriggers();
    expect(preReconnect).toBeTypeOf('function');
  });

  it('clears both reconnect hooks on unregister', () => {
    registerSyncTriggers();
    unregisterSyncTriggers();
    expect(refetchCb).toBeNull();
    expect(preReconnect).toBeNull();
  });

  it('online event flushes, then re-seeds Dexie and re-hydrates active trips', async () => {
    registerSyncTriggers();
    window.dispatchEvent(new Event('online'));
    await flushMicrotasks();

    expect(flush).toHaveBeenCalled();
    expect(syncAll).toHaveBeenCalled();
    expect(hydrate).toHaveBeenCalledWith('7');
    // The order is the point: re-seeding Dexie before the queue drains would
    // overwrite edits that have not been sent yet.
    expect(flush.mock.invocationCallOrder[0]).toBeLessThan(syncAll.mock.invocationCallOrder[0]);
    expect(flush.mock.invocationCallOrder[0]).toBeLessThan(hydrate.mock.invocationCallOrder[0]);
    // CW-03: the walk visits are read again only once the queued marks went out.
    expect(reloadVisits).toHaveBeenCalledWith('7');
    expect(flush.mock.invocationCallOrder[0]).toBeLessThan(reloadVisits.mock.invocationCallOrder[0]);
  });

  it('runs once when the browser loses the network and gets it back (#3511)', async () => {
    registerSyncTriggers();
    setBrowserOnline(false);
    await flushMicrotasks();
    expect(flush).not.toHaveBeenCalled();

    setBrowserOnline(true);
    await flushMicrotasks();
    expect(flush).toHaveBeenCalledTimes(1);
    expect(syncAll).toHaveBeenCalledTimes(1);
    expect(hydrate).toHaveBeenCalledTimes(1);
  });

  it('runs once when work-offline is lifted, and not while the network is still gone (#3511)', async () => {
    setForcedOffline(true);
    registerSyncTriggers();
    setForcedOffline(false);
    await flushMicrotasks();
    expect(syncAll).toHaveBeenCalledTimes(1);

    setForcedOffline(true);
    setBrowserOnline(false);
    setForcedOffline(false);
    await flushMicrotasks();
    expect(syncAll).toHaveBeenCalledTimes(1);

    setBrowserOnline(true);
    await flushMicrotasks();
    expect(syncAll).toHaveBeenCalledTimes(2);
  });

  it('online event and a tab coming back reconnect the socket right away instead of waiting out its backoff', async () => {
    registerSyncTriggers();
    window.dispatchEvent(new Event('online'));
    await flushMicrotasks();
    expect(reconnects).toBe(1);

    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await flushMicrotasks();
    expect(reconnects).toBe(2);
  });

  it('online event retries the settings load when it has not yet succeeded (#1618)', async () => {
    registerSyncTriggers();
    window.dispatchEvent(new Event('online'));
    await flushMicrotasks();

    expect(loadSettings).toHaveBeenCalled();
  });

  it('does not retry the settings load once it has loaded', async () => {
    settingsLoaded = true;
    registerSyncTriggers();
    window.dispatchEvent(new Event('online'));
    await flushMicrotasks();

    expect(loadSettings).not.toHaveBeenCalled();
  });

  it('does not retry the settings load while unauthenticated', async () => {
    authenticated = false;
    registerSyncTriggers();
    window.dispatchEvent(new Event('online'));
    await flushMicrotasks();

    expect(loadSettings).not.toHaveBeenCalled();
  });
});
