import type { TourListItem, TourWaypoint } from '@trek/shared';
import { useEffect, useMemo, useState } from 'react';
import { dayLegLines, dayTourTrack, type DayLegLine, type DayTourTrack } from '../../components/Map/dayMapLines';
import type { DayRouteLeg } from '../../components/Map/dayRoutePlan';
import type { TourStageStops } from '../../components/Map/dayTourProjection';
import { tourPointsRepo } from '../../repo/tourPointsRepo';
import type { Accommodation, Assignment, AssignmentsMap, Place } from '../../types';
import { parseRenderableRouteGeometry } from '../../utils/routeGeometry';

interface DayMapLinesInput {
  tripId: number;
  selectedDayId: number | null;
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
const NO_POINTS: readonly TourWaypoint[] = [];

/** The saved points of the day's tours, by place; a tour whose points cannot be read is drawn without them. */
function useTourPoints(tripId: number, tours: readonly TourListItem[]): ReadonlyMap<number, readonly TourWaypoint[]> {
  const [points, setPoints] = useState<ReadonlyMap<number, readonly TourWaypoint[]>>(new Map());
  const wanted = tours.map((tour) => `${tour.place_id}:${tour.revision ?? 0}`).join(',');
  useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    const held = wanted.split(',').map((revision) => {
      const placeId = Number(revision.split(':')[0]);
      const read = tourPointsRepo.hold(tripId, placeId, revision);
      read.points.then(
        (loaded) => {
          if (live) setPoints((current) => new Map(current).set(placeId, loaded));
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
 * The selected day as its map draws it: the legs of its route beside each other where
 * they share a road, and its tours with the way they run. Both shells hand it to the map
 * whole; road trip mode and the trip overview draw lines of their own instead.
 */
export function useDayMapLines(input: DayMapLinesInput): { dayLegs: DayLegLine[]; dayTours: DayTourTrack[] } {
  const { tripId, selectedDayId, mapPlaces, places, accommodations, routeLegs, tours, toursEnabled, stageStops } =
    input;
  const assignments = (selectedDayId == null ? undefined : input.assignments[String(selectedDayId)]) ?? NO_ASSIGNMENTS;

  const dayLegs = useMemo(
    () => dayLegLines(routeLegs, { assignments, places, accommodations, toursEnabled, stageStops }),
    [routeLegs, assignments, places, accommodations, toursEnabled, stageStops]
  );

  const tracks = useMemo(() => {
    const ofDay = new Set(assignments.map((assignment) => assignment.place?.id));
    return mapPlaces.flatMap((place) => {
      const line = ofDay.has(place.id) ? parseRenderableRouteGeometry(place.route_geometry) : null;
      return line && line.length > 1 ? [{ place, line: line.map(([lat, lng]): [number, number] => [lat, lng]) }] : [];
    });
  }, [assignments, mapPlaces]);
  const planned = useMemo(() => {
    const drawn = new Set(tracks.map(({ place }) => place.id));
    return tours.filter((tour) => tour.has_waypoints && tour.place_id > 0 && drawn.has(tour.place_id));
  }, [tours, tracks]);
  const points = useTourPoints(tripId, planned);
  const dayTours = useMemo(
    () => tracks.map(({ place, line }) => dayTourTrack(place, line, points.get(place.id) ?? NO_POINTS, places)),
    [tracks, points, places]
  );

  return { dayLegs, dayTours };
}
