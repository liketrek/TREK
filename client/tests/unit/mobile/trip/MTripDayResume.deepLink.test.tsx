import { act, render } from '@testing-library/react';
import { useCallback } from 'react';
import { MemoryRouter, useSearchParams } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { localToday } from '../../../../src/components/Planner/today';
import { useMTripDayResume } from '../../../../src/mobile/screens/trip/useMTripDayResume';
import { useAssistantDeepLink } from '../../../../src/pages/tripPlanner/useAssistantDeepLink';
import { useTripStore } from '../../../../src/store/tripStore';
import type { Day, Trip } from '../../../../src/types';

const TRIP_ID = 7;

function dayAt(id: number, offset: number): Day {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return { id, trip_id: TRIP_ID, date: localToday(d), title: null } as Day;
}

function Shell() {
  const [searchParams, setSearchParams] = useSearchParams();
  const days = useTripStore((s) => s.days);
  const isLoading = useTripStore((s) => s.isLoading);
  const selectedDayId = useTripStore((s) => s.selectedDayId);
  const trip = useTripStore((s) => s.trip);
  const selectDay = useCallback((id: number) => useTripStore.getState().setSelectedDay(id), []);
  useAssistantDeepLink({ searchParams, setSearchParams, tripId: TRIP_ID, days, selectDay });
  useMTripDayResume({ days, isLoading, selectedDayId, trip, tripActions: useTripStore.getState(), tripId: TRIP_ID });
  return null;
}

describe('phone trip shell: ?day= on a cold load', () => {
  beforeEach(() => {
    useTripStore.getState().resetTrip();
    useTripStore.setState({ isLoading: true });
  });

  it('FE-MOBILE-TRIP-DAYRESUME-001: the deep-linked day wins over the opening seed that lands in the same commit', () => {
    render(
      <MemoryRouter initialEntries={[`/trips/${TRIP_ID}?day=13`]}>
        <Shell />
      </MemoryRouter>
    );
    act(() => {
      useTripStore.setState({
        trip: { id: TRIP_ID } as Trip,
        days: [dayAt(11, -1), dayAt(12, 0), dayAt(13, 1)],
        isLoading: false,
      });
    });
    expect(useTripStore.getState().selectedDayId).toBe(13);
  });

  it('FE-MOBILE-TRIP-DAYRESUME-002: without a link the opening seed still lands on today', () => {
    render(
      <MemoryRouter initialEntries={[`/trips/${TRIP_ID}`]}>
        <Shell />
      </MemoryRouter>
    );
    act(() => {
      useTripStore.setState({
        trip: { id: TRIP_ID } as Trip,
        days: [dayAt(11, -1), dayAt(12, 0), dayAt(13, 1)],
        isLoading: false,
      });
    });
    expect(useTripStore.getState().selectedDayId).toBe(12);
  });
});
