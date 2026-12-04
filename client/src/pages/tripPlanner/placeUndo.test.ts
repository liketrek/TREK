import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildAssignment, buildPlace, buildTrip } from '../../../tests/helpers/factories';
import { resetAllStores, seedStore } from '../../../tests/helpers/store';
import { useTripStore } from '../../store/tripStore';
import { restoreVisit, visitOf } from './placeUndo';

beforeEach(() => {
  resetAllStores();
});

/** Restores a visit that was on or off the route, and says what its route was set to, if at all. */
async function routeSetOnRestore(wasExcluded: boolean, tripDefault: number): Promise<unknown[]> {
  seedStore(useTripStore, { trip: buildTrip({ id: 1, route_excluded_by_default: tripDefault }) });
  const setAssignmentRouteExcluded = vi.fn(async () => {});
  const actions = { ...useTripStore.getState(), setAssignmentRouteExcluded };
  const visit = visitOf(
    7,
    buildAssignment({ day_id: 7, place: buildPlace({ trip_id: 1 }), route_excluded: wasExcluded })
  );
  await restoreVisit(1, actions, visit, 900);
  return setAssignmentRouteExcluded.mock.calls;
}

describe('restoreVisit and the route default of the trip', () => {
  it('FE-PLACE-UNDO-001: a visit that was on the route goes back on it when new places start off it', async () => {
    expect(await routeSetOnRestore(false, 1)).toEqual([[1, 7, 900, false]]);
    expect(await routeSetOnRestore(true, 1)).toEqual([]);
  });

  it('FE-PLACE-UNDO-002: a visit that was off the route goes back off it when new places start on it', async () => {
    expect(await routeSetOnRestore(true, 0)).toEqual([[1, 7, 900, true]]);
    expect(await routeSetOnRestore(false, 0)).toEqual([]);
  });
});
