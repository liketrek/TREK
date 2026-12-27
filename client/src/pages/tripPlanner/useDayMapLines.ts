import type { TourListItem, TourWaypoint } from '@trek/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  dayLegLines,
  dayTourTrack,
  tourLine,
  type DayLegLine,
  type DayTourTrack,
} from '../../components/Map/dayMapLines';
import type { DayRouteLeg } from '../../components/Map/dayRoutePlan';
import type { TourStageStops } from '../../components/Map/dayTourProjection';
import { tourPointsRepo } from '../../repo/tourPointsRepo';
import { NO_LEG_COLORS, useRouteLegFocusStore } from '../../store/routeLegFocusStore';
import { useSettingsStore } from '../../store/settingsStore';
import type { Accommodation, Assignment, AssignmentsMap, Place } from '../../types';

interface DayMapLinesInput {
  tripId: number;
  selectedDayId: number | null;
  /** The whole trip is on the map: every day's route in its own colour instead of one day's legs. */
  overviewActive: boolean;
  assignments: AssignmentsMap;
  /** The places the map draws, so a tour filtered off it gets no marks either. */
  mapPlaces: readonly Place[];
  places: readonly Place[];
  accommodations: readonly Accommodation[];
  routeLegs: readonly DayRouteLeg[];
  tours: readonly TourListItem[];
  toursEnabled: boolean;
  stageStops: TourStageStops;
}

const NO_ASSIGNMENTS: Assignment[] = [];
const NO_LEGS: DayLegLine[] = [];
const NO_POINTS: readonly TourWaypoint[] = [];

const revisionOf = (tour: TourListItem) => `${tour.place_id}:${tour.revision ?? 0}`;

/**
 * The saved points of the tours drawn, by revision; a tour whose points cannot be read is
 * drawn without them. What was read stays, so going from the trip to a day and back asks
 * for nothing twice.
 */
function useTourPoints(tripId: number, tours: readonly TourListItem[]): ReadonlyMap<string, readonly TourWaypoint[]> {
  const [points, setPoints] = useState<ReadonlyMap<string, readonly TourWaypoint[]>>(new Map());
  const loadedRef = useRef(new Set<string>());
  const wanted = tours.map(revisionOf).join(',');
  useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    const missing = wanted.split(',').filter((revision) => !loadedRef.current.has(revision));
    const held = missing.map((revision) => {
      const placeId = Number(revision.split(':')[0]);
      const read = tourPointsRepo.hold(tripId, placeId, revision);
      read.points.then(
        (loaded) => {
          if (!live) return;
          loadedRef.current.add(revision);
          setPoints((current) => new Map(current).set(revision, loaded));
        },
        () => undefined
      );
      return read;
    });
    return () => {
      live = false;
      held.forEach((read) => read.release());
    };
  }, [tripId, wanted]);
  return points;
}

/**
 * The plan as its map draws it: the legs of the selected day's route beside each other
 * where they share a road, and the tours with the way they run, the day's own or, with no
 * day selected and in the trip overview, all of the trip's. Both shells hand it to the
 * map whole; road trip mode draws lines of its own instead.
 */
export function useDayMapLines(input: DayMapLinesInput): { dayLegs: DayLegLine[]; dayTours: DayTourTrack[] } {
  const { tripId, selectedDayId, overviewActive, mapPlaces, places, accommodations, routeLegs, tours } = input;
  const { toursEnabled, stageStops } = input;
  const assignments = (selectedDayId == null ? undefined : input.assignments[String(selectedDayId)]) ?? NO_ASSIGNMENTS;

  const colored = useSettingsStore((state) => state.settings.map_leg_colors) !== false;
  const dayLegs = useMemo(
    () =>
      overviewActive
        ? NO_LEGS
        : dayLegLines(routeLegs, { assignments, places, accommodations, toursEnabled, stageStops }, colored),
    [overviewActive, routeLegs, assignments, places, accommodations, toursEnabled, stageStops, colored]
  );
  useEffect(() => {
    const { setColors } = useRouteLegFocusStore.getState();
    if (!colored || dayLegs.length === 0) return undefined;
    setColors({ dayId: selectedDayId, byLeg: Object.fromEntries(dayLegs.map(({ key, color }) => [key, color])) });
    return () => setColors(NO_LEG_COLORS);
  }, [colored, dayLegs, selectedDayId]);

  const wholeTrip = overviewActive || selectedDayId == null;
  const tracks = useMemo(() => {
    const ofDay = wholeTrip ? null : new Set(assignments.map((assignment) => assignment.place?.id));
    return mapPlaces.flatMap((place) => {
      const line = !ofDay || ofDay.has(place.id) ? tourLine(place.route_geometry) : null;
      return line ? [{ place, line }] : [];
    });
  }, [assignments, mapPlaces, wholeTrip]);
  const planned = useMemo(() => {
    const drawn = new Set(tracks.map(({ place }) => place.id));
    return tours.filter((tour) => tour.has_waypoints && tour.place_id > 0 && drawn.has(tour.place_id));
  }, [tours, tracks]);
  const points = useTourPoints(tripId, planned);
  const dayTours = useMemo(() => {
    const revisions = new Map(planned.map((tour) => [tour.place_id, revisionOf(tour)]));
    return tracks.map(({ place, line }) =>
      dayTourTrack(place, line, points.get(revisions.get(place.id) ?? '') ?? NO_POINTS, places)
    );
  }, [tracks, planned, points, places]);

  return { dayLegs, dayTours };
}
