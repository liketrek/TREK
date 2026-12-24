import { useCallback, useState } from 'react';
import { sameWaypointSnapshot, type TourPlannerWaypoint } from '../planner/tourPlannerWaypoints';
import type { StagedPoints } from './autoStages';

/** The route as the planner holds it: whether it is planned for the points as they are, and its length. */
export interface StageRouting {
  current: boolean;
  /** Planning it failed. */
  failed: boolean;
  distanceM: number | null;
}

/** A change of length the traveller is told about: 200 m, or one percent of the route where that is more. */
const NOTICEABLE_M = 200;
const NOTICEABLE_SHARE = 0.01;

export function noticeableChange(beforeM: number, extraM: number): boolean {
  return Math.abs(extraM) >= Math.max(NOTICEABLE_M, beforeM * NOTICEABLE_SHARE);
}

/** A suggestion applied, and what it did to the length of the route. */
interface Applied {
  /** The history's mark once the suggestion is in: anything done after it leaves the suggestion behind. */
  mark: number;
  /** Whether it changed the tour at all, and so has a step to undo. */
  recorded: boolean;
  /** The route's length before, where it was planned, and after, read once. */
  beforeM: number | null;
  afterM: number | null;
  stages: number;
  added: number;
}

export type StageSuggestionOutcome =
  /** The stages are set, the route is being planned through the new stops. */
  | { kind: 'measuring'; stages: number; added: number }
  /** Stage ends set on stops the tour had: the route is as it was. */
  | { kind: 'set'; stages: number }
  /** New stops set and the route planned again; `noticeable` when its length changed enough to say. */
  | { kind: 'measured'; stages: number; added: number; extraM: number; noticeable: boolean }
  /** New stops set, but how they changed the route could not be told. */
  | { kind: 'unmeasured'; stages: number; added: number };

interface ApplyOptions {
  points: TourPlannerWaypoint[];
  commit: (change: (current: TourPlannerWaypoint[]) => TourPlannerWaypoint[]) => void;
  mayEdit: () => boolean;
  routing: StageRouting;
  historyMark: number;
}

/**
 * MDT-03: a suggestion of stages put on the tour, its new stops and all its
 * stage ends in one edit, so the route is planned once and one undo takes the
 * whole suggestion back. What the new stops did to the route is read as the
 * stop insertion of PLN-03 reads it: the length before and after.
 */
export function useStageSuggestionApply({ points, commit, mayEdit, routing, historyMark }: ApplyOptions) {
  const [applied, setApplied] = useState<Applied | null>(null);
  const { current: routeCurrent, failed, distanceM } = routing;

  const apply = useCallback(
    ({ points: staged, stages, added }: StagedPoints) => {
      if (!mayEdit()) return false;
      // The same stages as the tour has: the planner records no step, so none may be waited for.
      const recorded = !sameWaypointSnapshot(points, staged);
      commit(() => staged);
      const beforeM = routeCurrent ? distanceM : null;
      setApplied({ mark: historyMark + (recorded ? 1 : 0), recorded, beforeM, afterM: null, stages, added });
      return true;
    },
    [commit, distanceM, historyMark, mayEdit, points, routeCurrent]
  );

  // Undone, or changed again since: the suggestion is behind the tour.
  const current = applied !== null && applied.mark === historyMark ? applied : null;
  // Read once: a change of the routing choices that takes no step of its own is not the suggestion's doing.
  if (current && current.added > 0 && current.afterM === null && routeCurrent && distanceM !== null)
    setApplied({ ...current, afterM: distanceM });

  const dismiss = useCallback(() => setApplied(null), []);

  return {
    apply,
    dismiss,
    outcome: current && outcomeOf(current, failed),
    /** Whether the suggestion is still the last step, so undo takes it back. */
    undoable: current !== null && current.recorded,
  };
}

function outcomeOf({ stages, added, beforeM, afterM }: Applied, failed: boolean): StageSuggestionOutcome {
  if (added === 0) return { kind: 'set', stages };
  if (beforeM === null || (afterM === null && failed)) return { kind: 'unmeasured', stages, added };
  if (afterM === null) return { kind: 'measuring', stages, added };
  const extraM = afterM - beforeM;
  return { kind: 'measured', stages, added, extraM, noticeable: noticeableChange(beforeM, extraM) };
}
