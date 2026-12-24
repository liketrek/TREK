import type { TourListItem, TourMaxHikingDifficulty } from '@trek/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { freeLegBetween } from '../planner/tourRouteActions';
import { isTourRoute } from '../planner/tourRouteOutcome';
import { routeBikeTour, routeRun, routeWalkingTour } from '../planner/tourRouting';
import { paddleFieldsOf } from '../planner/usePaddleFields';
import type { TourPlannerController } from '../planner/useTourPlanner';
import { skiChoiceOf } from '../ski/skiChoice';
import {
  compareRoutes,
  CONTROL_POINTS_MAX,
  deriveControlPoints,
  type RouteComparison,
  type TrackPoint,
} from './gpxConversion';
import {
  controlPointBudget,
  mergedControlPoints,
  mergedName,
  mergedTrack,
  recordedKm,
  routingGrade,
  type TrackPiece,
} from './mergeTracks';
import { useMergePieces, type MergeSource } from './useMergePieces';

/** Where a hike without a grade is routed once the default found no way: a recorded T4 or T5 route needs its paths. */
const WIDEST_DIFFICULTY: TourMaxHikingDifficulty = 6;

type GpxConversionStatus = 'idle' | 'analyzing' | 'ready' | 'failed';

interface ConversionState {
  /** The import the analysis belongs to; another import shown means it is idle again. */
  placeId: number | null;
  status: GpxConversionStatus;
  points: TrackPoint[];
  line: [number, number][] | null;
  comparison: RouteComparison | null;
  /** Why it failed: the track is too short to plan from, or the router found no way. */
  error: 'track' | 'routing' | null;
  /** The hiking grade the suggestion was routed with; null until it was. */
  routedDifficulty: TourMaxHikingDifficulty | null;
  /** The merged pieces the analysis was made of (`MergePieces.key`); empty for one import. */
  mergeKey: string;
}

const IDLE: ConversionState = {
  placeId: null,
  status: 'idle',
  points: [],
  line: null,
  comparison: null,
  error: null,
  routedDifficulty: null,
  mergeKey: '',
};

/**
 * The control points to route through, within the tour's budget, and the
 * track the route is compared with: the import's own, or every piece's joined.
 */
function planOf(pieces: readonly TrackPiece[] | null, track: readonly TrackPoint[], budget: number) {
  return pieces
    ? { points: mergedControlPoints(pieces, budget), compared: mergedTrack(pieces), recorded: recordedKm(pieces) }
    : {
        points: deriveControlPoints(track, { maxPoints: Math.min(CONTROL_POINTS_MAX, budget) }),
        compared: [...track],
        recorded: null,
      };
}

/** The grade to route with: the import's own, or what every merged piece can be walked at. */
function gradeOf(tour: TourListItem | null, pieces: readonly TrackPiece[] | null) {
  const own = (tour?.max_hiking_difficulty ?? null) as TourMaxHikingDifficulty | null;
  return routingGrade(pieces ? pieces.map((piece) => piece.maxDifficulty) : [own]);
}

/** The control points joined by straight legs, as a paddle or ski tour is drawn. */
function drawnLegs(points: readonly TrackPoint[]) {
  return points.map((point, index) => ({
    ...point,
    fixedLeg: index < points.length - 1 ? freeLegBetween(point, points[index + 1]) : null,
  }));
}

/**
 * A route through the control points by the router of the import's kind. A
 * recorded hike without a grade is routed with the default T3 first; when that
 * finds no way, the paths of a harder hike are allowed (`widen`) rather than
 * leaving the walker with no suggestion to compare.
 */
async function routeSuggestion(
  legs: Parameters<typeof routeWalkingTour>[0],
  by: {
    bikeProfile: Parameters<typeof routeBikeTour>[1] | null;
    runProfile: Parameters<typeof routeRun>[1] | null;
    difficulty: TourMaxHikingDifficulty;
    widen: boolean;
  },
  signal: AbortSignal
) {
  const { bikeProfile, runProfile, difficulty, widen } = by;
  if (bikeProfile) return { routed: await routeBikeTour(legs, bikeProfile, signal), routedDifficulty: difficulty };
  if (runProfile) return { routed: await routeRun(legs, runProfile, signal), routedDifficulty: difficulty };
  const routed = await routeWalkingTour(legs, signal, difficulty);
  if (isTourRoute(routed) || signal.aborted || !widen) return { routed, routedDifficulty: difficulty };
  return {
    routed: await routeWalkingTour(legs, signal, WIDEST_DIFFICULTY),
    routedDifficulty: WIDEST_DIFFICULTY,
  };
}

/** The type the draft opens as (`adopt`): a paddle, bike, run or ski import as its own type, any other as a hike. */
function draftTypeOf(paddle: boolean, bikeProfile: unknown, runProfile: unknown, ski: unknown): string {
  if (paddle) return 'kayak';
  if (bikeProfile) return 'bike';
  if (runProfile) return 'run';
  return ski ? 'ski' : 'hike';
}

/**
 * What a draft planned from imports starts as: the one import's own name and
 * texts, planned over in place or beside it; or, for several imports planned
 * as one, their names and nothing tying it to any of them.
 */
function draftOrigin(tour: TourListItem, pieces: readonly TrackPiece[] | null, how: 'replace' | 'new') {
  if (pieces) return { name: mergedName(pieces), description: null, website: null, inPlace: false };
  return {
    name: tour.name,
    description: tour.description ?? null,
    website: tour.website ?? null,
    sourcePlaceId: tour.place_id,
    inPlace: how === 'replace',
    revision: tour.revision,
  };
}

/**
 * Planning an editable tour from an import shown in the tour planner (PR1-05A/B).
 * The analysis starts only when asked: control points from the track, a route
 * through them by the planner's own router, and how far that route strays from
 * the track. Nothing is stored. Adopting hands the points to the planner as a
 * new draft that remembers the import; only saving that draft creates a tour,
 * and the import stays as it is.
 */
export function useGpxConversion(planner: TourPlannerController, source?: MergeSource) {
  const [state, setState] = useState<ConversionState>(IDLE);
  const abort = useRef<AbortController | null>(null);
  const tour = planner.mode.type === 'view-gpx' ? (planner.readOnlyGpxTour?.tour ?? null) : null;
  const track = planner.readOnlyGpxAnalysis?.routeCoordinates ?? null;
  const trackPoints = useMemo(() => track?.map(([lat, lng]) => ({ lat, lng })) ?? null, [track]);
  // A paddle import is planned as a paddle tour is: every leg drawn by hand, no router asked.
  const paddle = tour?.tour_type === 'kayak';
  // BIK-01: a bike import is planned for its profile.
  const bikeProfile = tour?.tour_type === 'bike' ? (tour.bike_profile ?? 'touring') : null;
  // RUN-01: a run import is planned as a run for its profile, at the pace it holds; a fresh
  // import holds none, so its pace is the runner's to enter.
  const runProfile = tour?.tour_type === 'run' ? (tour.run_profile ?? 'running') : null;
  // SKI-02: a ski import is planned as a ski tour of its discipline, its legs drawn as the planner draws them.
  const ski = useMemo(() => (tour?.tour_type === 'ski' ? skiChoiceOf(tour) : null), [tour]);
  const drawn = paddle || ski !== null;

  useEffect(() => () => abort.current?.abort(), []);

  const cancel = useCallback(() => {
    abort.current?.abort();
    setState(IDLE);
  }, []);
  // Several imports planned as one tour; a drawn tour (paddle, ski) joins none, its gaps would be straight lines.
  // The budget is the cap of the type the draft opens as: an import of another type (a city walk) opens as a hike.
  const budget = controlPointBudget(draftTypeOf(paddle, bikeProfile, runProfile, ski));
  const merge = useMergePieces({ tour, track: trackPoints }, drawn ? undefined : source, cancel, budget);
  const { difficulty, ungraded } = gradeOf(tour, merge.merging ? merge.pieces : null);
  // An analysis holds only for the import it was made for and, merged, for the pieces it was made of.
  const current = tour !== null && state.placeId === tour.place_id && state.mergeKey === merge.key ? state : IDLE;

  const analyze = useCallback(async () => {
    if (!tour || !trackPoints) return;
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    const pieces = merge.merging ? merge.pieces : null;
    const { points, compared, recorded } = planOf(pieces, trackPoints, budget);
    const base = { ...IDLE, placeId: tour.place_id, points, mergeKey: merge.key };
    if (points.length < 2) {
      setState({ ...base, status: 'failed', error: 'track' });
      return;
    }
    setState({ ...base, status: 'analyzing' });
    const { routed, routedDifficulty } = await routeSuggestion(
      drawn ? drawnLegs(points) : points,
      { bikeProfile, runProfile, difficulty, widen: tour.tour_type === 'hike' && ungraded },
      controller.signal
    );
    if (controller.signal.aborted) return;
    if (!isTourRoute(routed)) {
      setState({ ...base, status: 'failed', error: 'routing' });
      return;
    }
    const suggestion = routed.coordinates.map(([lat, lng]) => ({ lat, lng }));
    setState({
      ...base,
      status: 'ready',
      line: routed.coordinates,
      // Merged, the import's length is what was recorded: the gaps are the router's, and shown apart.
      comparison: { ...compareRoutes(compared, suggestion), ...(recorded === null ? {} : { originalKm: recorded }) },
      routedDifficulty,
    });
  }, [
    bikeProfile,
    budget,
    difficulty,
    drawn,
    merge.key,
    merge.merging,
    merge.pieces,
    runProfile,
    tour,
    trackPoints,
    ungraded,
  ]);

  const { startDerivedTour } = planner;
  const { clear: clearMerge } = merge;
  /**
   * The suggestion as a draft in the planner: the import planned over in place
   * (`replace`), or a new tour beside it. True once the planner took it. Several
   * imports planned as one only ever open as a new tour: none of them is its
   * one source, and each stays as it is.
   */
  const adopt = useCallback(
    (how: 'replace' | 'new') => {
      if (!tour || current.status !== 'ready' || (merge.merging && how === 'replace')) return false;
      const started = startDerivedTour({
        ...draftOrigin(tour, merge.merging ? merge.pieces : null, how),
        difficulty: current.routedDifficulty ?? difficulty,
        points: current.points,
        ...(paddle ? { tourType: 'kayak' as const, paddle: paddleFieldsOf(tour) } : {}),
        ...(bikeProfile ? { tourType: 'bike' as const, bikeProfile } : {}),
        ...(runProfile
          ? { tourType: 'run' as const, runProfile, runPaceSecondsPerKm: tour.run_pace_seconds_per_km ?? null }
          : {}),
        ...(ski ? { tourType: 'ski' as const, ski } : {}),
      });
      if (started) {
        setState(IDLE);
        clearMerge();
      }
      return started;
    },
    [
      bikeProfile,
      clearMerge,
      current.points,
      current.routedDifficulty,
      current.status,
      difficulty,
      merge.merging,
      merge.pieces,
      paddle,
      runProfile,
      ski,
      startDerivedTour,
      tour,
    ]
  );

  return useMemo(
    () => ({
      ...current,
      /**
       * The import shown can be planned from: it has a track and the user may add tours. A ski
       * track (SKI-02) is planned as a ski tour with its legs drawn; one saved before it named a
       * discipline is offered too, and the planner asks for the discipline before it saves.
       * A ride (HOR-01) never: no router plans one, and walking it again on foot would be no ride.
       */
      available: tour !== null && tour.tour_type !== 'horse' && (track?.length ?? 0) >= 2 && planner.canEdit,
      difficulty,
      /** The import is a paddle or a ski tour: its version is drawn with straight legs, not routed. */
      paddle: drawn,
      /** SKI-02: the import is a ski track, planned as a ski tour of its discipline. */
      ski: ski !== null,
      analyze,
      cancel,
      adopt,
      /** Other imports of the trip planned together with this one. */
      merge,
      /** The merged imports' lines for the map, in the order planned; null for one import. */
      importLines: merge.lines,
    }),
    [adopt, analyze, cancel, current, difficulty, drawn, merge, planner.canEdit, ski, tour, track]
  );
}

export type GpxConversion = ReturnType<typeof useGpxConversion>;
