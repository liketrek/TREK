import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../../src/store/authStore';
import { buildUser } from '../../helpers/factories';
import { server } from '../../helpers/msw/server';
import { resetAllStores } from '../../helpers/store';

const syncTriggers = vi.hoisted(() => ({
  registerSyncTriggers: vi.fn(),
  unregisterSyncTriggers: vi.fn(),
}));
vi.mock('../../../src/sync/syncTriggers', () => syncTriggers);

const tripSync = vi.hoisted(() => ({ syncAll: vi.fn(async () => {}) }));
vi.mock('../../../src/sync/tripSyncManager', () => ({ tripSyncManager: tripSync }));

const queue = vi.hoisted(() => ({ flush: vi.fn(async () => {}) }));
vi.mock('../../../src/sync/mutationQueue', () => ({ mutationQueue: queue }));

const user = buildUser();

beforeEach(async () => {
  resetAllStores();
  // Every test starts as a fresh session, the way an app start or a sign-out leaves it.
  await useAuthStore.getState().logout();
  vi.clearAllMocks();
  server.use(
    http.get('/api/auth/me', () => HttpResponse.json({ user })),
    http.post('/api/auth/login', () => HttpResponse.json({ user, token: 'tok' }))
  );
});

describe('authStore offline download for a restored session', () => {
  it('FE-STORE-AUTH-SYNC-001: a session restored on app start downloads the trips once', async () => {
    await useAuthStore.getState().loadUser({ silent: true });
    await vi.waitFor(() => expect(tripSync.syncAll).toHaveBeenCalledOnce());

    // Settings, the dashboard retry and the sign-in pages re-read the user later on.
    await useAuthStore.getState().loadUser({ silent: true });
    await useAuthStore.getState().loadUser();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(tripSync.syncAll).toHaveBeenCalledOnce();
  });

  it('FE-STORE-AUTH-SYNC-002: SSO and passkey sign-ins, which end in loadUser, download the trips', async () => {
    await useAuthStore.getState().loadUser({ silent: true });
    await useAuthStore.getState().logout();
    vi.clearAllMocks();

    await useAuthStore.getState().loadUser();
    await vi.waitFor(() => expect(tripSync.syncAll).toHaveBeenCalledOnce());
  });

  it('FE-STORE-AUTH-SYNC-003: a password sign-in followed by loadUser does not download twice', async () => {
    await useAuthStore.getState().login(user.email, 'password');
    await useAuthStore.getState().loadUser({ silent: true });
    await vi.waitFor(() => expect(tripSync.syncAll).toHaveBeenCalled());
    expect(tripSync.syncAll).toHaveBeenCalledOnce();
  });

  it('FE-STORE-AUTH-SYNC-004: no download when the session check fails', async () => {
    server.use(http.get('/api/auth/me', () => HttpResponse.json({ error: 'no' }, { status: 401 })));
    await useAuthStore.getState().loadUser();
    expect(tripSync.syncAll).not.toHaveBeenCalled();
  });

  it('FE-STORE-AUTH-SYNC-005: the demo sign-in downloads the trips like the others', async () => {
    server.use(http.post('/api/auth/demo-login', () => HttpResponse.json({ user, token: 'tok' })));
    await useAuthStore.getState().demoLogin();
    await vi.waitFor(() => expect(tripSync.syncAll).toHaveBeenCalledOnce());
  });

  it('FE-STORE-AUTH-SYNC-006: edits queued offline are sent before the download re-seeds the cache', async () => {
    let release = () => {};
    queue.flush.mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)));
    await useAuthStore.getState().loadUser({ silent: true });
    expect(queue.flush).toHaveBeenCalledOnce();
    expect(tripSync.syncAll).not.toHaveBeenCalled();

    release();
    await vi.waitFor(() => expect(tripSync.syncAll).toHaveBeenCalledOnce());
  });

  it('FE-STORE-AUTH-SYNC-007: an app start on a kept session spares recently synced trips and still sends queued edits', async () => {
    // What the persisted snapshot puts into the store before the session check.
    useAuthStore.setState({ user, isAuthenticated: true });
    await useAuthStore.getState().loadUser({ silent: true });
    await vi.waitFor(() => expect(tripSync.syncAll).toHaveBeenCalledExactlyOnceWith({ skipRecent: true }));
    expect(queue.flush).toHaveBeenCalledOnce();
  });

  it('FE-STORE-AUTH-SYNC-008: a real sign-in downloads every trip, whichever way it came in', async () => {
    await useAuthStore.getState().loadUser({ silent: true });
    await vi.waitFor(() => expect(tripSync.syncAll).toHaveBeenLastCalledWith({ skipRecent: false }));

    await useAuthStore.getState().login(user.email, 'password');
    await vi.waitFor(() => expect(tripSync.syncAll).toHaveBeenCalledTimes(2));
    expect(tripSync.syncAll).toHaveBeenLastCalledWith({ skipRecent: false });
  });

  it('FE-STORE-AUTH-SYNC-009: another account than the kept one counts as a sign-in', async () => {
    useAuthStore.setState({ user: buildUser(), isAuthenticated: true });
    await useAuthStore.getState().loadUser({ silent: true });
    await vi.waitFor(() => expect(tripSync.syncAll).toHaveBeenCalledExactlyOnceWith({ skipRecent: false }));
  });
});
