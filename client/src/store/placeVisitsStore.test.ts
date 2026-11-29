// FE-STORE-PLACEVISITS-001 to FE-STORE-PLACEVISITS-003: the trip places the account visited,
// read per account, and read again after a pushed change to a trip's plan.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildUser } from '../../tests/helpers/factories';
import { resetAllStores, seedStore } from '../../tests/helpers/store';
import { addListener } from '../api/websocket';
import { placeVisitsRepo } from '../repo/placeVisitsRepo';
import { useAuthStore } from './authStore';
import { refreshTripVisited, tripVisitedEntry, usePlaceVisitsStore, watchPlaceVisits } from './placeVisitsStore';

const visited = { place_ids: [3], places: [{ place_id: 3, visit_count: 2, last_visit: '2026-07-02' }] };
const entry = (tripId: number) => tripVisitedEntry(usePlaceVisitsStore.getState(), tripId);

beforeEach(() => {
  resetAllStores();
  vi.restoreAllMocks();
  vi.mocked(addListener).mockClear();
  usePlaceVisitsStore.setState({ visited: {}, revision: 0 });
  seedStore(useAuthStore, { user: buildUser({ id: 1 }), isAuthenticated: true });
});

describe('placeVisitsStore', () => {
  it('FE-STORE-PLACEVISITS-001: reads the visited places of a trip for the signed-in account', async () => {
    vi.spyOn(placeVisitsRepo, 'tripVisited').mockResolvedValue(visited);
    expect(await usePlaceVisitsStore.getState().loadTripVisited(4)).toEqual({
      placeIds: [3],
      places: visited.places,
    });
    expect(entry(4)?.placeIds).toEqual([3]);
    seedStore(useAuthStore, { user: buildUser({ id: 2 }) });
    expect(entry(4)).toBeUndefined();
    expect(tripVisitedEntry(usePlaceVisitsStore.getState(), null)).toBeUndefined();
  });

  it('FE-STORE-PLACEVISITS-002: a plan change moves the revision and reads the held trips of this account again, once per burst', async () => {
    vi.useFakeTimers();
    try {
      const read = vi.spyOn(placeVisitsRepo, 'tripVisited').mockResolvedValue(visited);
      usePlaceVisitsStore.setState({
        visited: { '1:4': { placeIds: [], places: [] }, '2:6': { placeIds: [], places: [] } },
      });
      const stop = watchPlaceVisits();
      const listener = vi.mocked(addListener).mock.calls[0][0] as (event: Record<string, unknown>) => void;
      listener({ type: 'atlas:changed' });
      listener({ type: 'place:created', tripId: 4 });
      await vi.advanceTimersByTimeAsync(1000);
      expect(usePlaceVisitsStore.getState().revision).toBe(0);
      listener({ type: 'assignment:created', tripId: 4 });
      listener({ type: 'assignment:moved', tripId: 4 });
      listener({ type: 'day:updated', tripId: 9 });
      expect(usePlaceVisitsStore.getState().revision).toBe(0);
      await vi.advanceTimersByTimeAsync(1000);
      expect(usePlaceVisitsStore.getState().revision).toBe(1);
      expect(read).toHaveBeenCalledTimes(1);
      expect(read).toHaveBeenCalledWith(4);
      expect(entry(4)?.placeIds).toEqual([3]);
      listener({ type: 'trips:changed' });
      stop();
      await vi.advanceTimersByTimeAsync(1000);
      expect(usePlaceVisitsStore.getState().revision).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('FE-STORE-PLACEVISITS-003: reading again offline keeps the last answer', async () => {
    usePlaceVisitsStore.setState({ visited: { '1:4': { placeIds: [3], places: visited.places } } });
    vi.spyOn(placeVisitsRepo, 'tripVisited').mockRejectedValue(new Error('offline'));
    refreshTripVisited();
    expect(usePlaceVisitsStore.getState().revision).toBe(1);
    await Promise.resolve();
    await Promise.resolve();
    expect(entry(4)?.placeIds).toEqual([3]);
  });
});
