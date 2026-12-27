// FE-TP-DAYMAPLINES-001 to 005: which legs and tours the plan's map draws in full.
import { act, renderHook, waitFor } from '@testing-library/react';
import type { TourListItem, TourWaypoint } from '@trek/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildAssignment, buildPlace } from '../../../tests/helpers/factories';
import type { DayRouteLeg } from '../../components/Map/dayRoutePlan';
import { tourRepo } from '../../repo/tourRepo';
import { NO_LEG_COLORS, useRouteLegFocusStore } from '../../store/routeLegFocusStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useDayMapLines } from './useDayMapLines';

const tourPlace = (id: number, lat: number) =>
  buildPlace({
    id,
    lat,
    lng: 12,
    route_geometry: JSON.stringify([
      [lat, 12],
      [lat + 0.01, 12],
      [lat + 0.02, 12],
    ]),
  });
const FIRST = tourPlace(1, 46);
const SECOND = tourPlace(2, 47);
const PLACES = [FIRST, SECOND, buildPlace({ id: 3, lat: 45, lng: 12 })];
const TOURS = [1, 2].map((place_id) => ({ place_id, revision: 1, has_waypoints: true }) as TourListItem);
const LEGS: DayRouteLeg[] = [
  {
    line: [
      [46, 12],
      [46.1, 12],
    ],
    walks: false,
    from: [46, 12],
    to: [46.1, 12],
    segment: null,
  },
];

type Input = Parameters<typeof useDayMapLines>[0];
const BASE: Input = {
  tripId: 5,
  selectedDayId: null,
  overviewActive: false,
  assignments: { '10': [buildAssignment({ id: 1, day_id: 10, order_index: 0, place: FIRST })] },
  mapPlaces: PLACES,
  places: PLACES,
  accommodations: [],
  routeLegs: LEGS,
  tours: TOURS,
  toursEnabled: true,
  stageStops: new Map(),
};

const drawn = (tours: readonly { placeId: number }[]) => tours.map((tour) => tour.placeId);

describe('useDayMapLines', () => {
  const detail = vi.spyOn(tourRepo, 'detail');
  beforeEach(() => {
    detail.mockReset();
    detail.mockImplementation((_trip, placeId) =>
      Promise.resolve({
        waypoints: [{ lat: 46.01, lng: 12, name: `Hut ${placeId}` } as TourWaypoint],
      } as Awaited<ReturnType<typeof tourRepo.detail>>)
    );
  });

  it('FE-TP-DAYMAPLINES-001: draws every tour of the trip with no day selected', async () => {
    const { result } = renderHook(() => useDayMapLines(BASE));
    expect(drawn(result.current.dayTours)).toEqual([1, 2]);
    await waitFor(() => expect(result.current.dayTours.every((tour) => tour.points.length === 1)).toBe(true));
  });

  it("FE-TP-DAYMAPLINES-002: keeps to the selected day's own tours", async () => {
    const { result } = renderHook(() => useDayMapLines({ ...BASE, selectedDayId: 10 }));
    expect(drawn(result.current.dayTours)).toEqual([1]);
    expect(result.current.dayLegs).toHaveLength(1);
    await waitFor(() => expect(result.current.dayTours[0].points).toHaveLength(1));
  });

  it('FE-TP-DAYMAPLINES-003: the trip overview has every tour and no legs of the day', async () => {
    const { result } = renderHook(() => useDayMapLines({ ...BASE, selectedDayId: 10, overviewActive: true }));
    expect(drawn(result.current.dayTours)).toEqual([1, 2]);
    expect(result.current.dayLegs).toEqual([]);
    await waitFor(() => expect(result.current.dayTours[1].points).toHaveLength(1));
  });

  it('FE-TP-DAYMAPLINES-004: reads the points of a tour once, whichever day is picked in between', async () => {
    const { result, rerender } = renderHook((input: Input) => useDayMapLines(input), { initialProps: BASE });
    await waitFor(() => expect(result.current.dayTours.every((tour) => tour.points.length === 1)).toBe(true));
    rerender({ ...BASE, selectedDayId: 10 });
    rerender(BASE);
    await act(async () => {});
    expect(result.current.dayTours.every((tour) => tour.points.length === 1)).toBe(true);
    expect(detail).toHaveBeenCalledTimes(2);
  });

  it('FE-TP-DAYMAPLINES-005: tells the day plan the colours of the day on the map, until it goes or they are off', () => {
    const colors = () => useRouteLegFocusStore.getState().colors;
    const day = { ...BASE, selectedDayId: 10 };
    const { result, rerender, unmount } = renderHook((input: Input) => useDayMapLines(input), { initialProps: day });
    const [leg] = result.current.dayLegs;
    expect(colors()).toEqual({ dayId: 10, byLeg: { [leg.key]: leg.color } });
    rerender({ ...day, overviewActive: true });
    expect(colors()).toEqual(NO_LEG_COLORS);
    rerender(day);
    expect(colors().dayId).toBe(10);
    const settings = useSettingsStore.getState().settings;
    act(() => useSettingsStore.setState({ settings: { ...settings, map_leg_colors: false } }));
    expect(colors()).toEqual(NO_LEG_COLORS);
    act(() => useSettingsStore.setState({ settings }));
    unmount();
    expect(colors()).toEqual(NO_LEG_COLORS);
  });
});
