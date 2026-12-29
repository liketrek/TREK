import type { TourListItem } from '@trek/shared';
import { tourPointsRepo } from '../../repo/tourPointsRepo';
import type { Assignment, AssignmentsMap, Place } from '../../types';
import { savedStagePoints, savedTourStagesOf } from '../Tours/stages/savedTourStages';
import type { TourOf } from '../Tours/walk/walkTransit';

interface PdfTours {
  tripId: number;
  assignments: AssignmentsMap;
  placesById: ReadonlyMap<number, Place>;
  tourOfPlace?: TourOf;
  signal?: AbortSignal;
}

/** Share the day plan's read of the saved points and its calculation of each stage. */
async function stageTimes(tripId: number, tour: TourListItem, line: string | null | undefined, signal?: AbortSignal) {
  const held = tourPointsRepo.hold(tripId, tour.place_id, `${tour.place_id}:${tour.revision ?? 0}`);
  signal?.addEventListener('abort', held.release, { once: true });
  try {
    const points = savedStagePoints(tour, await held.points);
    return savedTourStagesOf(tour, points, line);
  } catch {
    // Missing points leave the stage untimed, just as on its day in the planner.
    return [];
  } finally {
    signal?.removeEventListener('abort', held.release);
    held.release();
  }
}

/** A stage never inherits the time of the entire tour. Read its points once per export. */
async function stageMinutes(
  input: PdfTours,
  visit: Assignment,
  tour: TourListItem | undefined,
  stages: Map<number, ReturnType<typeof stageTimes>>
) {
  if (!tour || input.signal?.aborted || (tour.stage_count ?? 0) < 2) return null;
  const id = tour.place_id;
  const place = input.placesById.get(id);
  const line = place ? place.route_geometry : visit.tour_route_geometry;
  const times = stages.get(id) ?? stageTimes(input.tripId, tour, line, input.signal);
  stages.set(id, times);
  return (await times).find((s) => s.key === visit.tour_stage_key)?.minutes ?? null;
}

/** A tour's moving time replaces the place default only for the visits in this export. */
export async function pdfTourMinutes(input: PdfTours) {
  const minutes = new Map<number, number | null>();
  const stages = new Map<number, ReturnType<typeof stageTimes>>();
  const pending: Promise<void>[] = [];
  for (const visit of Object.values(input.assignments).flat()) {
    const id = visit.place?.id;
    if (id == null || visit.stay_minutes != null) continue;
    const place = input.placesById.get(id);
    const tour = input.tourOfPlace?.(id);
    if (!tour && visit.tour_place_id !== id && place?.tour_place_id !== id && !visit.tour_stage_key) continue;
    if (visit.tour_stage_key) {
      pending.push(
        stageMinutes(input, visit, tour, stages).then((value) => {
          minutes.set(visit.id, value);
        })
      );
    } else {
      minutes.set(visit.id, tour?.duration ?? null);
    }
  }
  await Promise.all(pending);
  return minutes;
}
