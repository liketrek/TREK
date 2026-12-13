import type { PlannableTourType } from '@trek/shared';
import { useCallback, useMemo, useState } from 'react';
import { randomId } from '../../../utils/randomId';
import type { TourPlannerWaypoint } from '../planner/tourPlannerWaypoints';
import { autoStagedPoints, type AutoStagesResult, type StagedPoints, type StageTarget } from './autoStages';
import {
  canEndStage,
  hasHeights,
  stageEndCount,
  tourStagesOf,
  withoutStageEnds,
  withStageEnd,
  type PaddleStageInputs,
  type TourStage,
} from './tourStages';
import { useStageSuggestionApply, type StageRouting } from './useStageSuggestionApply';

/** MDT-03: a suggestion shown before it is put on the tour: the points it would leave and their stages. */
export type StagePreview = StagedPoints & { measured: TourStage[] };

interface TourStagesOptions {
  waypoints: TourPlannerWaypoint[];
  /** The route as planned for exactly these points; null while it is not. */
  line: ReadonlyArray<readonly number[]> | null;
  tourType: PlannableTourType;
  routerSeconds: number | null;
  paddle: PaddleStageInputs | null;
  /** A run's pace, seconds per kilometre; its stages are timed at it as the whole run is. */
  runPaceSecondsPerKm: number | null;
  /** The planner's own change of the points: one step of the history, the draft unsaved again. */
  commit: (change: (current: TourPlannerWaypoint[]) => TourPlannerWaypoint[]) => void;
  /** Detail laid into the last step of the history without one of its own. */
  amend: (change: (current: TourPlannerWaypoint[]) => TourPlannerWaypoint[]) => void;
  /** The route as planned now, for stage ends that wait for it. */
  routing: StageRouting;
  /** Counts every step of the history, to tell whether a suggestion is still the last one. */
  historyMark: number;
  /** Whether the points may change now: the viewer may edit and no save is on its way. */
  mayEdit: () => boolean;
  /** The draft the planner holds; a choice of a multi-day tour without a stage end yet belongs to it alone. */
  draftKey: string;
  /** How many stage ends the last change of the points could not keep. */
  lost: number;
}

/**
 * MDT-01: the stages of the tour in the planner, and how they are set. A tour
 * is a multi-day tour once one of its stops ends a stage; before that the
 * traveller can choose it and is shown where to set the first stage end. Back
 * to a day tour every stage end goes, as one step that undo brings back. The
 * route is never planned again for a stage change: the line stays the one
 * line, and the stages are cut from it.
 */
export function useTourStages({
  waypoints,
  line,
  tourType,
  routerSeconds,
  paddle,
  runPaceSecondsPerKm,
  commit,
  amend,
  mayEdit,
  routing,
  historyMark,
  draftKey,
  lost,
}: TourStagesOptions) {
  const [chosenFor, setChosenFor] = useState<string | null>(null);
  const endCount = stageEndCount(waypoints);
  const multiDay = endCount > 0 || chosenFor === draftKey;
  const stages = useMemo(
    () =>
      multiDay ? tourStagesOf({ points: waypoints, line, tourType, routerSeconds, paddle, runPaceSecondsPerKm }) : [],
    [line, multiDay, paddle, routerSeconds, runPaceSecondsPerKm, tourType, waypoints]
  );

  const setMultiDay = useCallback(
    (on: boolean) => {
      if (!mayEdit()) return;
      setChosenFor(on ? draftKey : null);
      if (!on) commit(withoutStageEnds);
    },
    [commit, draftKey, mayEdit]
  );

  const toggleStageEnd = useCallback(
    (id: string) => {
      if (!mayEdit()) return;
      commit((current) => withStageEnd(current, id, !current.find((point) => point.id === id)?.stageEnd));
    },
    [commit, mayEdit]
  );

  const canEnd = useCallback((id: string) => canEndStage(waypoints, id), [waypoints]);

  const suggestion = useStageSuggestionApply({ points: waypoints, commit, amend, mayEdit, routing, historyMark });

  /**
   * MDT-03: what a suggestion would do, on the route as planned now: the
   * points with their stage ends and new stops, and every stage measured.
   * Nothing changes until it is applied.
   */
  const preview = useCallback(
    (target: StageTarget): StagePreview | Exclude<AutoStagesResult, StagedPoints> => {
      const result = autoStagedPoints(waypoints, line, target, randomId);
      if (result.kind !== 'staged') return result;
      // A paddle tour's routed legs no longer match once stops are added: its stages are timed from the line.
      const stagePaddle = paddle && result.added > 0 ? { ...paddle, legLengths: undefined } : paddle;
      const measured = tourStagesOf({
        points: result.points,
        line,
        tourType,
        routerSeconds,
        paddle: stagePaddle,
        runPaceSecondsPerKm,
      });
      return { ...result, measured };
    },
    [line, paddle, routerSeconds, runPaceSecondsPerKm, tourType, waypoints]
  );

  const { apply: applySuggestion } = suggestion;
  /** MDT-03: a previewed suggestion put on the tour, the stage ends set before replaced, as one step undo takes back. */
  const suggest = useCallback(
    (staged: StagedPoints) => {
      if (!applySuggestion(staged)) return false;
      setChosenFor(draftKey);
      return true;
    },
    [applySuggestion, draftKey]
  );

  /** Whether stages can be suggested now, and by climb as well: the route planned, with heights off the water. */
  const suggestable = { route: !!line && line.length > 1, gain: !!line && tourType !== 'kayak' && hasHeights(line) };

  return {
    multiDay,
    stages,
    endCount,
    lost,
    setMultiDay,
    toggleStageEnd,
    canEnd,
    preview,
    suggest,
    suggestable,
    suggestion: { outcome: suggestion.outcome, dismiss: suggestion.dismiss, undoable: suggestion.undoable },
    settling: suggestion.settling,
  };
}

export type TourStagesController = ReturnType<typeof useTourStages>;
