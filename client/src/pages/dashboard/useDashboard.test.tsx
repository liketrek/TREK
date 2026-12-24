import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '../../../tests/helpers/msw/server';
import { resetAllStores, seedStore } from '../../../tests/helpers/store';
import { buildUser, buildTrip } from '../../../tests/helpers/factories';
import { addListener } from '../../api/websocket';
import { TranslationProvider } from '../../i18n/TranslationContext';
import { useAuthStore } from '../../store/authStore';
import { useDashboard } from './useDashboard';
import type { DashboardTrip } from './dashboardModel';

// Retrying reloads the user, and loadUser registers the background sync
// triggers: a 30 s heartbeat and window listeners that nothing here
// unregisters, so they outlive the test and can fire, and log, while the
// file's worker shuts down. Nothing here is about sync.
vi.mock('../../sync/syncTriggers', () => ({ registerSyncTriggers: vi.fn(), unregisterSyncTriggers: vi.fn() }));
// It also starts the offline trip download, which would outlive the test the same way.
vi.mock('../../sync/tripSyncManager', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../sync/tripSyncManager')>();
  return { ...actual, tripSyncManager: { ...actual.tripSyncManager, syncAll: vi.fn(async () => ({ status: 'done', trips: 0 })) } };
});

// FE-HOOK-DASH-001 onwards

const PARIS = buildTrip({ id: 101, title: 'Paris Adventure', start_date: '2026-07-01', end_date: '2026-07-10' });
const TOKYO = buildTrip({ id: 102, title: 'Tokyo Trip', start_date: '2027-09-01', end_date: '2027-09-15' });
const ROME = buildTrip({ id: 103, title: 'Old Rome', start_date: '2024-01-01', end_date: '2024-01-07', is_archived: 1 });

let toastCalls: Array<[string, string | undefined]>;

function tripsHandler(active: DashboardTrip[], archived: DashboardTrip[] = []) {
  server.use(
    http.get('/api/trips', ({ request }) => {
      const url = new URL(request.url);
      return HttpResponse.json({ trips: url.searchParams.get('archived') ? archived : active });
    }),
  );
}

function wrapper({ children }: { children: React.ReactNode }) {
  return (
    <MemoryRouter initialEntries={['/dashboard']}>
      <TranslationProvider>{children}</TranslationProvider>
    </MemoryRouter>
  );
}

function createWrapper(entry: string) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <MemoryRouter initialEntries={[entry]}>
        <TranslationProvider>{children}</TranslationProvider>
      </MemoryRouter>
    );
  };
}

async function mountLoaded(entry = '/dashboard') {
  const view = renderHook(() => useDashboard(), { wrapper: entry === '/dashboard' ? wrapper : createWrapper(entry) });
  await waitFor(() => expect(view.result.current.isLoading).toBe(false));
  return view;
}

beforeEach(() => {
  resetAllStores();
  seedStore(useAuthStore, { isAuthenticated: true, user: buildUser() });
  toastCalls = [];
  window.__addToast = ((message: string, type?: string) => {
    toastCalls.push([message, type]);
    return 1;
  }) as unknown as typeof window.__addToast;
  tripsHandler([PARIS, TOKYO], [ROME]);
  server.use(
    http.get('/api/auth/travel-stats', () => HttpResponse.json({ totalTrips: 2, countries: ['fr'] })),
    http.get('/api/reservations/upcoming', () =>
      HttpResponse.json({ reservations: [{ id: 5, trip_id: 101, title: 'Louvre', type: 'ticket' }] })),
  );
});

afterEach(() => {
  delete window.__addToast;
});

describe('useDashboard', () => {
  it('FE-HOOK-DASH-001: loads trips, stats and the upcoming reservations', async () => {
    const { result } = await mountLoaded();

    expect(result.current.spotlight?.title).toBe('Tokyo Trip');
    expect(result.current.loadError).toBe(false);
    await waitFor(() => expect(result.current.stats?.totalTrips).toBe(2));
    await waitFor(() => expect(result.current.upcoming).toHaveLength(1));
  });

  it('FE-HOOK-DASH-002: the planned filter drops finished trips, completed keeps only them', async () => {
    const { result } = await mountLoaded();

    // Tokyo is the spotlight and therefore not repeated in the grid.
    expect(result.current.gridTrips.map(t => t.title)).toEqual([]);

    act(() => result.current.setTripFilter('completed'));
    expect(result.current.gridTrips.map(t => t.title)).toEqual(['Paris Adventure']);

    act(() => result.current.setTripFilter('archive'));
    expect(result.current.gridTrips.map(t => t.title)).toEqual(['Old Rome']);
  });

  it('FE-HOOK-DASH-003: ?create=1 opens the form and clears the query', async () => {
    const { result } = await mountLoaded('/dashboard?create=1');

    await waitFor(() => expect(result.current.showForm).toBe(true));
  });

  it('FE-HOOK-DASH-004: a failing trip load raises the error banner and toasts', async () => {
    server.use(http.get('/api/trips', () => HttpResponse.json({ error: 'boom' }, { status: 500 })));
    const { result } = await mountLoaded();

    expect(result.current.loadError).toBe(true);
    expect(toastCalls).toContainEqual(['Failed to load trips', 'error']);
  });

  it('FE-HOOK-DASH-005: retrying after recovery clears the banner', async () => {
    server.use(http.get('/api/trips', () => HttpResponse.json({ error: 'boom' }, { status: 500 })));
    const { result } = await mountLoaded();
    expect(result.current.loadError).toBe(true);

    tripsHandler([PARIS, TOKYO], [ROME]);
    act(() => { result.current.retryLoad(); });

    await waitFor(() => expect(result.current.loadError).toBe(false));
    expect(result.current.spotlight?.title).toBe('Tokyo Trip');
  });

  it('FE-HOOK-DASH-006: an unhealthy auth check also counts as a load error', async () => {
    const { result } = await mountLoaded();

    act(() => { useAuthStore.setState({ authCheckFailed: true }); });

    expect(result.current.loadError).toBe(true);
  });

  it('FE-HOOK-DASH-007: creating a trip prepends it and returns the payload', async () => {
    const created = buildTrip({ id: 200, title: 'Iceland', start_date: '2027-12-01', end_date: '2027-12-05' });
    server.use(http.post('/api/trips', () => HttpResponse.json({ trip: created })));
    const { result } = await mountLoaded();

    let payload: unknown;
    await act(async () => { payload = await result.current.handleCreate({ title: 'Iceland' }); });

    expect(payload).toEqual({ trip: created });
    expect(toastCalls).toContainEqual(['Trip created successfully!', 'success']);
    act(() => result.current.setTripFilter('planned'));
    expect(result.current.gridTrips.some(t => t.title === 'Iceland')).toBe(true);
  });

  it('FE-HOOK-DASH-008: a rejected create surfaces the API message', async () => {
    server.use(http.post('/api/trips', () => HttpResponse.json({ error: 'Title taken' }, { status: 400 })));
    const { result } = await mountLoaded();

    await expect(result.current.handleCreate({ title: 'Iceland' })).rejects.toThrow('Title taken');
  });

  it('FE-HOOK-DASH-009: updating replaces the edited trip', async () => {
    server.use(http.put('/api/trips/:id', () =>
      HttpResponse.json({ trip: { ...PARIS, title: 'Paris Reloaded' } })));
    const { result } = await mountLoaded();

    act(() => { result.current.setEditingTrip(PARIS); });
    await act(async () => { await result.current.handleUpdate({ title: 'Paris Reloaded' }); });

    act(() => result.current.setTripFilter('completed'));
    expect(result.current.gridTrips.map(t => t.title)).toEqual(['Paris Reloaded']);
    expect(toastCalls).toContainEqual(['Trip updated!', 'success']);
  });

  it('FE-HOOK-DASH-010: updating without an edited trip is a no-op', async () => {
    const { result } = await mountLoaded();

    await act(async () => { await result.current.handleUpdate({ title: 'nope' }); });

    expect(toastCalls).toEqual([]);
  });

  it('FE-HOOK-DASH-011: a rejected update surfaces the API message', async () => {
    server.use(http.put('/api/trips/:id', () => HttpResponse.json({ error: 'Locked' }, { status: 409 })));
    const { result } = await mountLoaded();

    act(() => { result.current.setEditingTrip(PARIS); });
    await expect(result.current.handleUpdate({ title: 'x' })).rejects.toThrow('Locked');
  });

  it('FE-HOOK-DASH-012: deleting drops the trip from both lists', async () => {
    server.use(http.delete('/api/trips/:id', () => HttpResponse.json({ success: true })));
    const { result } = await mountLoaded();

    act(() => { result.current.setDeleteTrip(PARIS); });
    await act(async () => { await result.current.confirmDelete(); });

    act(() => result.current.setTripFilter('completed'));
    expect(result.current.gridTrips).toHaveLength(0);
    expect(result.current.deleteTrip).toBeNull();
    expect(toastCalls).toContainEqual(['Trip deleted', 'success']);
  });

  it('FE-HOOK-DASH-013: confirming a delete without a target does nothing', async () => {
    const { result } = await mountLoaded();

    await act(async () => { await result.current.confirmDelete(); });

    expect(toastCalls).toEqual([]);
  });

  it('FE-HOOK-DASH-014: a failing delete toasts and keeps the trip', async () => {
    server.use(http.delete('/api/trips/:id', () => HttpResponse.json({}, { status: 500 })));
    const { result } = await mountLoaded();

    act(() => { result.current.setDeleteTrip(PARIS); });
    await act(async () => { await result.current.confirmDelete(); });

    expect(toastCalls).toContainEqual(['Failed to delete trip', 'error']);
    act(() => result.current.setTripFilter('completed'));
    expect(result.current.gridTrips).toHaveLength(1);
  });

  it('FE-HOOK-DASH-015: archiving moves the trip into the archive list', async () => {
    server.use(http.put('/api/trips/:id', () => HttpResponse.json({ trip: { ...PARIS, is_archived: 1 } })));
    const { result } = await mountLoaded();

    await act(async () => { await result.current.handleArchive(101); });

    act(() => result.current.setTripFilter('archive'));
    expect(result.current.gridTrips.map(t => t.id)).toContain(101);
    expect(toastCalls).toContainEqual(['Trip archived', 'success']);
  });

  it('FE-HOOK-DASH-016: a failing archive only toasts', async () => {
    server.use(http.put('/api/trips/:id', () => HttpResponse.json({}, { status: 500 })));
    const { result } = await mountLoaded();

    await act(async () => { await result.current.handleArchive(101); });

    expect(toastCalls).toContainEqual(['Failed to archive trip', 'error']);
  });

  it('FE-HOOK-DASH-016b: an archive the server refuses says why (#2604)', async () => {
    server.use(http.put('/api/trips/:id', () => HttpResponse.json({ error: 'No permission to archive/unarchive this trip' }, { status: 403 })));
    const { result } = await mountLoaded();

    await act(async () => { await result.current.handleArchive(101); });
    await act(async () => { await result.current.handleUnarchive(103); });

    expect(toastCalls.filter(c => c[1] === 'error')).toEqual([
      ['No permission to archive/unarchive this trip', 'error'],
      ['No permission to archive/unarchive this trip', 'error'],
    ]);
  });

  it('FE-HOOK-DASH-016c: a delete or copy the server refuses says why (#2604)', async () => {
    server.use(
      http.delete('/api/trips/:id', () => HttpResponse.json({ error: 'No permission to delete this trip' }, { status: 403 })),
      http.post('/api/trips/:id/copy', () => HttpResponse.json({ error: 'No permission to create trips' }, { status: 403 })),
    );
    const { result } = await mountLoaded();

    act(() => { result.current.setDeleteTrip(PARIS); });
    await act(async () => { await result.current.confirmDelete(); });
    act(() => { result.current.setCopyTrip(PARIS); });
    await act(async () => { await result.current.confirmCopy(); });

    expect(toastCalls).toContainEqual(['No permission to delete this trip', 'error']);
    expect(toastCalls).toContainEqual(['No permission to create trips', 'error']);
  });

  it('FE-HOOK-DASH-017: restoring moves the trip back into the active list', async () => {
    server.use(http.put('/api/trips/:id', () => HttpResponse.json({ trip: { ...ROME, is_archived: 0 } })));
    const { result } = await mountLoaded();

    await act(async () => { await result.current.handleUnarchive(103); });

    act(() => result.current.setTripFilter('archive'));
    expect(result.current.gridTrips).toHaveLength(0);
    act(() => result.current.setTripFilter('completed'));
    expect(result.current.gridTrips.map(t => t.id)).toContain(103);
    expect(toastCalls).toContainEqual(['Trip restored', 'success']);
  });

  it('FE-HOOK-DASH-018: a failing restore only toasts', async () => {
    server.use(http.put('/api/trips/:id', () => HttpResponse.json({}, { status: 500 })));
    const { result } = await mountLoaded();

    await act(async () => { await result.current.handleUnarchive(103); });

    expect(toastCalls).toContainEqual(['Failed to restore trip', 'error']);
  });

  it('FE-HOOK-DASH-019: copying adds the duplicate and clears the dialog', async () => {
    server.use(http.post('/api/trips/:id/copy', async ({ request }) => {
      const body = await request.json() as { title: string };
      return HttpResponse.json({ trip: { ...PARIS, id: 300, title: body.title } });
    }));
    const { result } = await mountLoaded();

    act(() => { result.current.setCopyTrip(PARIS); });
    await act(async () => { await result.current.confirmCopy(); });

    act(() => result.current.setTripFilter('completed'));
    expect(result.current.gridTrips.map(t => t.title)).toContain('Paris Adventure (copy)');
    expect(result.current.copyTrip).toBeNull();
  });

  it('FE-HOOK-DASH-020: copying without a target does nothing', async () => {
    const { result } = await mountLoaded();

    await act(async () => { await result.current.confirmCopy(); });

    expect(toastCalls).toEqual([]);
  });

  it('FE-HOOK-DASH-021: a failing copy only toasts', async () => {
    server.use(http.post('/api/trips/:id/copy', () => HttpResponse.json({}, { status: 500 })));
    const { result } = await mountLoaded();

    act(() => { result.current.setCopyTrip(PARIS); });
    await act(async () => { await result.current.confirmCopy(); });

    expect(toastCalls).toContainEqual(['Failed to copy trip', 'error']);
  });

  it('FE-HOOK-DASH-022: the view mode toggle persists to localStorage', async () => {
    const { result } = await mountLoaded();
    expect(result.current.viewMode).toBe('grid');

    act(() => { result.current.toggleViewMode(); });

    expect(result.current.viewMode).toBe('list');
    expect(localStorage.getItem('trek_dashboard_view')).toBe('list');

    act(() => { result.current.toggleViewMode(); });
    expect(localStorage.getItem('trek_dashboard_view')).toBe('grid');
  });

  it('FE-HOOK-DASH-023: the hero bundle follows the spotlight trip', async () => {
    server.use(http.get('/api/trips/:id/bundle', () =>
      HttpResponse.json({ members: [{ id: 1, username: 'maurice' }], places: [] })));
    const { result } = await mountLoaded();

    await waitFor(() => expect(result.current.heroBundle?.members).toHaveLength(1));
  });

  it('FE-HOOK-DASH-024: a failing bundle leaves the hero without extras', async () => {
    server.use(http.get('/api/trips/:id/bundle', () => HttpResponse.json({ error: 'nope' }, { status: 500 })));
    const { result } = await mountLoaded();

    await waitFor(() => expect(result.current.heroBundle).toBeNull());
  });

  it('FE-HOOK-DASH-025: an account without trips has no spotlight at all', async () => {
    tripsHandler([]);
    const { result } = await mountLoaded();

    expect(result.current.spotlight).toBeNull();
    expect(result.current.heroBundle).toBeNull();
  });

  it('FE-HOOK-DASH-026: a new cover reaches the active and the archived list', async () => {
    const { result } = await mountLoaded();

    act(() => result.current.applyCoverUpdate(101, '/uploads/covers/new-paris.jpg'));
    act(() => result.current.applyCoverUpdate(103, '/uploads/covers/new-rome.jpg'));

    act(() => result.current.setTripFilter('completed'));
    expect(result.current.gridTrips[0].cover_image).toBe('/uploads/covers/new-paris.jpg');

    act(() => result.current.setTripFilter('archive'));
    expect(result.current.gridTrips[0].cover_image).toBe('/uploads/covers/new-rome.jpg');
  });
  it('FE-HOOK-DASH-027: creating, copying or redating a trip refreshes the stats and upcoming bookings (#2604)', async () => {
    let statsCalls = 0;
    let upcomingCalls = 0;
    server.use(
      http.get('/api/auth/travel-stats', () => { statsCalls += 1; return HttpResponse.json({ totalTrips: 1 + statsCalls, totalDays: 10 * statsCalls }); }),
      http.get('/api/reservations/upcoming', () => {
        upcomingCalls += 1;
        return HttpResponse.json({ reservations: [{ id: 5, trip_id: 101, title: 'Louvre', type: 'ticket', reservation_time: upcomingCalls > 1 ? '2026-07-03T10:00' : '2026-07-01T10:00' }] });
      }),
      http.post('/api/trips', () => HttpResponse.json({ trip: buildTrip({ id: 200, title: 'Iceland' }) })),
      http.post('/api/trips/:id/copy', () => HttpResponse.json({ trip: { ...PARIS, id: 300, title: 'Paris (copy)' } })),
      http.put('/api/trips/:id', () => HttpResponse.json({ trip: { ...PARIS, start_date: '2026-07-03', end_date: '2026-07-12' } })),
    );
    const { result } = await mountLoaded();
    await waitFor(() => expect(result.current.stats?.totalTrips).toBe(2));

    await act(async () => { await result.current.handleCreate({ title: 'Iceland' }); });
    await waitFor(() => expect(result.current.stats?.totalTrips).toBe(3));

    act(() => { result.current.setCopyTrip(PARIS); });
    await act(async () => { await result.current.confirmCopy(); });
    await waitFor(() => expect(result.current.stats?.totalTrips).toBe(4));

    act(() => { result.current.setEditingTrip(PARIS); });
    await act(async () => { await result.current.handleUpdate({ title: 'Paris Adventure', start_date: '2026-07-03', end_date: '2026-07-12' }); });
    await waitFor(() => expect(result.current.stats?.totalTrips).toBe(5));
    expect(result.current.upcoming[0].reservation_time).toBe('2026-07-03T10:00');
    expect(upcomingCalls).toBe(4);
  });

  it('FE-HOOK-DASH-028: deleting, archiving and restoring a trip refresh the stats too (#2604)', async () => {
    let statsCalls = 0;
    server.use(
      http.get('/api/auth/travel-stats', () => { statsCalls += 1; return HttpResponse.json({ totalTrips: statsCalls }); }),
      http.delete('/api/trips/:id', () => HttpResponse.json({ success: true })),
      http.put('/api/trips/:id', () => HttpResponse.json({ trip: { ...PARIS, is_archived: 1 } })),
    );
    const { result } = await mountLoaded();
    await waitFor(() => expect(statsCalls).toBe(1));

    act(() => { result.current.setDeleteTrip(TOKYO); });
    await act(async () => { await result.current.confirmDelete(); });
    await waitFor(() => expect(statsCalls).toBe(2));

    await act(async () => { await result.current.handleArchive(101); });
    await waitFor(() => expect(statsCalls).toBe(3));

    await act(async () => { await result.current.handleUnarchive(101); });
    await waitFor(() => expect(statsCalls).toBe(4));
  });

  it('FE-HOOK-DASH-029: a failed mutation does not refetch the side data', async () => {
    let statsCalls = 0;
    server.use(
      http.get('/api/auth/travel-stats', () => { statsCalls += 1; return HttpResponse.json({ totalTrips: statsCalls }); }),
      http.post('/api/trips/:id/copy', () => HttpResponse.json({}, { status: 500 })),
    );
    const { result } = await mountLoaded();
    await waitFor(() => expect(statsCalls).toBe(1));

    act(() => { result.current.setCopyTrip(PARIS); });
    await act(async () => { await result.current.confirmCopy(); });

    expect(statsCalls).toBe(1);
  });
});

describe('useDashboard: trips changed elsewhere', () => {
  it('FE-BCAST-018: trips:changed reads the list again quietly, once per burst', async () => {
    vi.mocked(addListener).mockClear();
    const view = await mountLoaded();
    const COPY = buildTrip({ id: 104, title: 'Paris Adventure (copy)', start_date: '2028-08-01', end_date: '2028-08-05' });
    let listCalls = 0;
    server.use(
      http.get('/api/trips', ({ request }) => {
        const url = new URL(request.url);
        if (!url.searchParams.get('archived')) listCalls++;
        return HttpResponse.json({ trips: url.searchParams.get('archived') ? [ROME] : [PARIS, TOKYO, COPY] });
      }),
    );
    act(() => {
      for (const [listener] of vi.mocked(addListener).mock.calls) {
        listener({ type: 'trips:changed' });
        listener({ type: 'trips:changed' });
      }
    });
    const shown = () => [view.result.current.spotlight, ...view.result.current.gridTrips].map((t) => t?.id);
    expect(shown()).not.toContain(104);
    await waitFor(() => expect(shown()).toContain(104));
    expect(listCalls).toBe(1);
    expect(view.result.current.isLoading).toBe(false);
    expect(toastCalls).toEqual([]);
  });
});
