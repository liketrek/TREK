import { useEffect, useRef } from 'react';
import { findFocusDayId } from '../../../components/Planner/today';
import { useAuthStore } from '../../../store/authStore';
import { useTripStore } from '../../../store/tripStore';
import { recentTripDay, rememberTripDay, takeResumeDay } from '../../../utils/resumeRoute';
import type { TripPlanner } from './MTripShell';

type DaySelection = Pick<TripPlanner, 'days' | 'isLoading' | 'selectedDayId' | 'trip' | 'tripActions' | 'tripId'>;

export function useMTripDayResume({ days, isLoading, selectedDayId, trip, tripActions, tripId }: DaySelection) {
  const userId = useAuthStore((state) => state.user?.id);
  const loadedTripId = trip?.id;

  // The mobile plan is single-day: make sure a day is active once days arrive.
  // Seed once, restoring a recent visit before falling back to today, the next
  // dated day, or day one. A deliberate switch to the all-days map stays put.
  const seededDayRef = useRef(false);
  useEffect(() => {
    // Re-entering the same trip from the dashboard starts with that trip's old
    // selection still in the store. The first render treats it as seeded, then
    // loadTrip clears it. Reset the guard with that load cycle so the freshly
    // loaded days get their own initial selection.
    if (isLoading) {
      seededDayRef.current = false;
      return;
    }
    if (seededDayRef.current) return;
    // A day that is already active counts as seeded: a later deselect is the
    // user's, and re-seeding it here would be exactly the fight this guard
    // exists to avoid.
    // The store, not only this render: a ?day= link taken earlier in the same commit has already picked its day.
    if (selectedDayId != null || useTripStore.getState().selectedDayId != null) {
      seededDayRef.current = true;
      return;
    }
    if (days.length === 0) return;
    seededDayRef.current = true;
    // Off the same helper file as the desktop day plan (#1567), so the two
    // cannot drift on what "today" means.
    // A relaunch after the system closed the app goes back to the day it was on (#666).
    const resumed = takeResumeDay(tripId);
    const recent = userId == null ? null : recentTripDay(userId, tripId);
    const initialDay = [resumed, recent].find((id) => id != null && days.some((day) => day.id === id));
    tripActions.setSelectedDay(initialDay ?? findFocusDayId(days) ?? days[0].id);
  }, [isLoading, selectedDayId, days, tripActions, tripId, userId]);

  // The trip store may still show the last selection on the initial render,
  // before loadTrip resets it. Only record a day after a real selection change.
  const observedDay = useRef(selectedDayId);
  useEffect(() => {
    const changed = observedDay.current !== selectedDayId;
    observedDay.current = selectedDayId;
    if (!changed || isLoading || userId == null || selectedDayId == null || loadedTripId !== tripId) return;
    if (days.some((day) => day.id === selectedDayId)) rememberTripDay(userId, tripId, selectedDayId);
  }, [selectedDayId, isLoading, userId, loadedTripId, tripId, days]);
}
