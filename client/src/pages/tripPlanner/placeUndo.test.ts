import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildAssignment, buildPlace, buildTrip } from '../../../tests/helpers/factories';
import { resetAllStores, seedStore } from '../../../tests/helpers/store';
import { useTripStore } from '../../store/tripStore';
import { restorePlace, visitOf } from './placeUndo';

beforeEach(() => {
  resetAllStores();
});

/** Restores a place whose visit was on or off the route: how the visit was planned again, and what was set on it after. */
async function routeOnRestore(wasExcluded: boolean, tripDefault: number) {
  seedStore(useTripStore, {
    trip: buildTrip({ id: 1, route_excluded_by_default: tripDefault }),
    days: [{ id: 7 }] as never,
  });
  const place = buildPlace({ trip_id: 1 });
  const setAssignmentRouteExcluded = vi.fn(async () => {});
  const assignPlaceToDay = vi.fn(async (..._args: unknown[]) => buildAssignment({ id: 900, day_id: 7, place }));
  const addPlace = vi.fn(async () => place);
  const actions = { ...useTripStore.getState(), addPlace, assignPlaceToDay, setAssignmentRouteExcluded };
  const visit = visitOf(7, buildAssignment({ day_id: 7, place, route_excluded: wasExcluded }));
  await restorePlace(1, actions as never, place, [visit], null);
  return { planned: assignPlaceToDay.mock.lastCall?.slice(-1)[0], set: setAssignmentRouteExcluded.mock.calls };
}

describe('a visit planned again and the route default of the trip', () => {
  it('FE-PLACE-UNDO-001: one that was on the route is planned on it, whatever the default is or becomes', async () => {
    for (const tripDefault of [0, 1])
      expect(await routeOnRestore(false, tripDefault)).toEqual({ planned: { onRoute: true }, set: [] });
  });

  it('FE-PLACE-UNDO-002: one that was off the route is taken off it again', async () => {
    for (const tripDefault of [0, 1])
      expect(await routeOnRestore(true, tripDefault)).toEqual({
        planned: { onRoute: false },
        set: [[1, 7, 900, true]],
      });
  });
});
