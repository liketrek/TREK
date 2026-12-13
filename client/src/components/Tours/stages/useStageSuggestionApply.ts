import { useCallback, useEffect, useState } from 'react';
import type { TourPlannerWaypoint } from '../planner/tourPlannerWaypoints';
import type { StagedPoints } from './autoStages';
import { canEndStage, withoutStageEnds, withStageEnd } from './tourStages';

/** The route as the planner holds it: whether it is planned through for these points, and its length. */
export interface StageRouting {
  /** Planned for the points as they are: its length is known, its heights may still be on their way. */
  current: boolean;
  /** Planned through for the points as they are, heights included. */
  settled: boolean;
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

/** A suggestion applied: the step it took and the stage ends it still owes the tour. */
interface Applied {
  /** The history's mark once the suggestion is in: anything done after it leaves the suggestion behind. */
  mark: number;
  ends: string[];
  /** The route's length before, where it was planned. */
  beforeM: number | null;
  stages: number;
  added: number;
}

export type StageSuggestionOutcome =
  /** The stops are in, the route is being planned through them; the stage ends follow. */
  | { kind: 'settling'; stages: number; added: number }
  /** Stage ends set on stops the tour had: the route is as it was. */
  | { kind: 'set'; stages: number }
  /** New stops set and the route planned again; `noticeable` when its length changed enough to say. */
  | { kind: 'measured'; stages: number; added: number; extraM: number; noticeable: boolean }
  /** New stops set, but how they changed the route could not be told. */
  | { kind: 'unmeasured'; stages: number; added: number };

interface ApplyOptions {
  points: TourPlannerWaypoint[];
  commit: (change: (current: TourPlannerWaypoint[]) => TourPlannerWaypoint[]) => void;
  /** A change laid into the last step without a step of its own. */
  amend: (change: (current: TourPlannerWaypoint[]) => TourPlannerWaypoint[]) => void;
  mayEdit: () => boolean;
  routing: StageRouting;
  historyMark: number;
}

/** Whether every stage end owed is in, or can no longer be: its stop gone, or not one a stage may end at. */
function endsLaidIn(points: TourPlannerWaypoint[], ends: readonly string[]): boolean {
  return ends.every((id) => {
    const point = points.find((item) => item.id === id);
    return !point || point.stageEnd === true || !canEndStage(points, id);
  });
}

/**
 * MDT-03: a suggestion of stages put on the tour. Stage ends on the stops the
 * tour has are one edit that plans nothing again. New stops go in first, all
 * in one edit, so the route is planned once; their stage ends are laid in
 * only once that route has settled, into the same step of the history, so
 * one undo takes the whole suggestion back. What the new stops did to the
 * route is read as the stop insertion of PLN-03 reads it: the length before
 * and after. Where it stands is read off the points and the history, never
 * kept beside them.
 */
export function useStageSuggestionApply({ points, commit, amend, mayEdit, routing, historyMark }: ApplyOptions) {
  const [applied, setApplied] = useState<Applied | null>(null);
  const { current: routeCurrent, settled, failed, distanceM } = routing;

  const apply = useCallback(
    (suggestion: StagedPoints) => {
      if (!mayEdit()) return false;
      const { points: staged, stages, added } = suggestion;
      // Stops the tour has take their stage ends at once; new stops wait for their route.
      commit(() => (added === 0 ? staged : withoutStageEnds(staged)));
      setApplied({
        mark: historyMark + 1,
        ends: staged.filter((point) => point.stageEnd).map((point) => point.id),
        beforeM: routeCurrent ? distanceM : null,
        stages,
        added,
      });
      return true;
    },
    [commit, distanceM, historyMark, mayEdit, routeCurrent]
  );

  // Undone, or changed again since: the suggestion is behind the tour and owes it nothing.
  const current = applied !== null && applied.mark === historyMark ? applied : null;
  const owed = current !== null && !endsLaidIn(points, current.ends);
  const ready = settled || failed;
  useEffect(() => {
    // A stage end needs no route: where planning failed the stops still end their stages.
    if (!owed || !ready || !current) return;
    amend((now) => current.ends.reduce((laid, id) => withStageEnd(laid, id, true), now));
  }, [amend, current, owed, ready]);

  const dismiss = useCallback(() => setApplied(null), []);

  return {
    apply,
    dismiss,
    /** Stage ends wait for the route: the tour is not saved before they are in. */
    settling: owed,
    outcome: outcomeOf(current, owed, settled ? distanceM : null),
    /** Whether the suggestion is still the last step, so undo takes it back. */
    undoable: current !== null && !owed,
  };
}

function outcomeOf(applied: Applied | null, owed: boolean, afterM: number | null): StageSuggestionOutcome | null {
  if (!applied) return null;
  const { stages, added, beforeM } = applied;
  if (owed) return { kind: 'settling', stages, added };
  if (added === 0) return { kind: 'set', stages };
  if (afterM === null || beforeM === null) return { kind: 'unmeasured', stages, added };
  const extraM = afterM - beforeM;
  return { kind: 'measured', stages, added, extraM, noticeable: noticeableChange(beforeM, extraM) };
}
