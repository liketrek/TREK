import { act, renderHook } from '@testing-library/react';
import { runMinutesAtPace } from '@trek/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { routeWalkingTour, routeRun, enrichTourElevations, createTour, detailTour, updateTour, paddlePlan } = vi.hoisted(
  () => ({
    routeWalkingTour: vi.fn(),
    routeRun: vi.fn(),
    enrichTourElevations: vi.fn(),
    createTour: vi.fn(),
    detailTour: vi.fn(),
    updateTour: vi.fn(),
    paddlePlan: vi.fn(),
  })
);

vi.mock('./tourRouting', () => ({ routeWalkingTour, routeRun, enrichTourElevations }));
vi.mock('../../../repo/tourRepo', () => ({ tourRepo: { create: createTour, detail: detailTour, update: updateTour } }));
vi.mock('../../../repo/paddleRouteRepo', () => ({ paddleRouteRepo: { plan: paddlePlan, forget: vi.fn() } }));
vi.mock('../../../repo/tourDraftRepo', async () => ({
  tourDraftRepo: (await import('../../../../tests/helpers/fakeTourDraftRepo')).fakeTourDraftRepo,
}));
vi.mock('../useTourPermissions', () => ({
  useTourPermissions: ({ canEdit = true, canAssign = true }: { canEdit?: boolean; canAssign?: boolean }) => ({
    canEdit,
    canAssign,
  }),
}));

import { draftStore } from '../../../../tests/helpers/fakeTourDraftRepo';
import { validDraft } from './tourPlannerDraft';
import { useTourPlanner } from './useTourPlanner';

// FE-TOUR-STAGES-001 to FE-TOUR-STAGES-010 (MDT-01), FE-TOUR-STAGES-011 and 012 (MDT-03)

const POINTS: Array<[number, number]> = [
  [48, 11],
  [48.01, 11.02],
  [48.02, 11.04],
  [48.03, 11.06],
];
const routed = {
  coordinates: POINTS,
  parts: [{ coordinates: POINTS, free: false }],
  distanceMeters: 6000,
  durationSeconds: 5400,
};
const enriched = POINTS.map(([lat, lng], index): [number, number, number] => [lat, lng, [500, 560, 520, 600][index]]);
const savedHike = {
  place_id: 81,
  name: 'Hut to hut',
  tour_type: 'hike' as const,
  distance: 6,
  elevation_gain: 140,
  elevation_loss: 40,
  duration: 90,
  difficulty: null,
  wanderer_ref: null,
  match_confidence: 1,
  max_hiking_difficulty: 2,
  planned: false,
  caution: false,
  revision: 2,
  stage_count: 2,
};

type LegAsked = { from: { lat: number; lng: number }; to: { lat: number; lng: number } };
/** The water router's answer for every leg asked: water, a portage round a weir, water. */
const withPortage = (legs: LegAsked[]) =>
  legs.map(({ from, to }) => {
    const at = (t: number): [number, number] => [
      from.lat + (to.lat - from.lat) * t,
      from.lng + (to.lng - from.lng) * t,
    ];
    const segments = [
      { kind: 'water', from: 0, to: 1 },
      { kind: 'portage', from: 1, to: 2, source: 'tagged' },
      { kind: 'water', from: 2, to: 3 },
    ].map((segment) => ({ name: null, source: null, osm_ref: null, grade: null, ...segment }));
    const geometry = [at(0), at(0.3), at(0.4), at(1)];
    return { status: 'ok', geometry, segments, distance_m: 3000, snapped_m: { from: 0, to: 0 } };
  });

/** A router answer through every point asked, a vertex every 100 m or so; longer once stops are added. */
function denseRoute(points: Array<{ lat: number; lng: number }>) {
  const coordinates: Array<[number, number]> = [];
  points.forEach((point, index) => {
    const next = points[index + 1];
    if (!next) {
      coordinates.push([point.lat, point.lng]);
      return;
    }
    const steps = Math.max(1, Math.round(Math.abs(next.lat - point.lat) * 1112));
    for (let step = 0; step < steps; step++) {
      const t = step / steps;
      coordinates.push([point.lat + (next.lat - point.lat) * t, point.lng + (next.lng - point.lng) * t]);
    }
  });
  const distanceMeters = points.length > 2 ? 12_600 : 11_100;
  return { coordinates, parts: [{ coordinates, free: false }], distanceMeters, durationSeconds: 9000 };
}

async function settle() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(450);
  });
}

/** A planner with the four points set and their route planned. */
async function plannedHike(tripId: number) {
  const hook = renderHook(() => useTourPlanner({ tripId }));
  act(() => {
    for (const [lat, lng] of POINTS) hook.result.current.addWaypoint(lat, lng);
  });
  await settle();
  return hook;
}

describe('useTourPlanner, multi-day tours (MDT-01)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    draftStore.clear();
    routeWalkingTour.mockReset().mockResolvedValue(routed);
    routeRun.mockReset().mockResolvedValue(routed);
    enrichTourElevations.mockReset().mockResolvedValue(enriched);
    createTour.mockReset();
    detailTour.mockReset();
    updateTour.mockReset();
    paddlePlan.mockReset().mockImplementation(async (_trip: number, legs: LegAsked[]) => withPortage(legs));
  });

  afterEach(() => vi.useRealTimers());

  it('FE-TOUR-STAGES-001: a stage end splits the one route into stages, measured from its line, without planning it again', async () => {
    const { result } = await plannedHike(61);
    expect(result.current.stages.multiDay).toBe(false);
    expect(result.current.stages.stages).toEqual([]);
    const stop = result.current.waypoints[1].id;
    routeWalkingTour.mockClear();

    act(() => result.current.stages.toggleStageEnd(stop));
    await settle();
    expect(routeWalkingTour).not.toHaveBeenCalled();
    expect(result.current.waypoints[1].stageEnd).toBe(true);
    expect(result.current.stages.multiDay).toBe(true);
    expect(result.current.stages.stages.map((stage) => [stage.number, stage.gain, stage.loss])).toEqual([
      [1, 60, 0],
      [2, 80, 40],
    ]);
    expect(result.current.stages.stages[0].toId).toBe(stop);
    expect(result.current.stages.stages[1].fromId).toBe(stop);
    expect(result.current.hasUnsavedChanges).toBe(true);
    // One step of the history: undo takes the stage end back.
    act(() => result.current.undo());
    expect(result.current.waypoints[1].stageEnd).toBeUndefined();
    expect(result.current.stages.multiDay).toBe(false);
  });

  it('FE-TOUR-STAGES-002: a stage end whose stop is removed is said to be lost, and undo brings it back', async () => {
    const { result } = await plannedHike(62);
    const stop = result.current.waypoints[2].id;
    act(() => result.current.stages.toggleStageEnd(stop));
    act(() => result.current.removeWaypoint(stop));
    expect(result.current.stages.lost).toBe(1);
    expect(result.current.stages.endCount).toBe(0);
    act(() => result.current.undo());
    expect(result.current.stages.lost).toBe(0);
    expect(result.current.waypoints[2].stageEnd).toBe(true);
  });

  it('FE-TOUR-STAGES-003: a stop made a shaping point or moved to the end cannot end a stage, and says so', async () => {
    const { result } = await plannedHike(63);
    const stop = result.current.waypoints[1].id;
    act(() => result.current.stages.toggleStageEnd(stop));
    act(() => result.current.setWaypointShaping(stop, true));
    expect(result.current.waypoints[1].stageEnd).toBeUndefined();
    expect(result.current.stages.lost).toBe(1);
    act(() => result.current.undo());
    act(() => result.current.reorderWaypoint(stop, result.current.waypoints[3].id, 'after'));
    expect(result.current.waypoints[3].id).toBe(stop);
    expect(result.current.waypoints[3].stageEnd).toBeUndefined();
    expect(result.current.stages.lost).toBe(1);
    // A later change that loses nothing clears the notice.
    act(() => {
      result.current.setWaypointPosition(result.current.waypoints[1].id, 48.011, 11.021);
    });
    expect(result.current.stages.lost).toBe(0);
  });

  it('FE-TOUR-STAGES-004: a stage end taken away on purpose is no loss, and the order of the stages follows the route', async () => {
    const { result } = await plannedHike(64);
    const [, first, second] = result.current.waypoints.map((point) => point.id);
    act(() => result.current.stages.toggleStageEnd(second));
    act(() => result.current.stages.toggleStageEnd(first));
    expect(result.current.stages.stages.map((stage) => stage.toId)).toEqual([
      first,
      second,
      result.current.waypoints[3].id,
    ]);
    act(() => result.current.stages.toggleStageEnd(first));
    expect(result.current.stages.lost).toBe(0);
    expect(result.current.stages.endCount).toBe(1);
    // Reversed, the stages run the other way and keep their stops.
    act(() => result.current.reverse());
    expect(result.current.waypoints[1].id).toBe(second);
    expect(result.current.waypoints[1].stageEnd).toBe(true);
    // The tour keeps its one type for all its stages; another type keeps the stages.
    act(() => result.current.setTourType('kayak'));
    expect(result.current.tourType).toBe('kayak');
    expect(result.current.stages.endCount).toBe(1);
  });

  it('FE-TOUR-STAGES-005: choosing a multi-day tour changes nothing yet; back to a day tour removes every stage end as one step', async () => {
    const { result } = await plannedHike(65);
    act(() => result.current.stages.setMultiDay(true));
    expect(result.current.stages.multiDay).toBe(true);
    expect(result.current.stages.stages).toHaveLength(1);
    expect(result.current.waypoints.some((point) => point.stageEnd)).toBe(false);
    act(() => {
      result.current.stages.toggleStageEnd(result.current.waypoints[1].id);
      result.current.stages.toggleStageEnd(result.current.waypoints[2].id);
    });
    expect(result.current.stages.stages).toHaveLength(3);
    act(() => result.current.stages.setMultiDay(false));
    expect(result.current.stages.multiDay).toBe(false);
    expect(result.current.waypoints.some((point) => point.stageEnd)).toBe(false);
    expect(result.current.stages.lost).toBe(0);
    act(() => result.current.undo());
    expect(result.current.stages.endCount).toBe(2);
    // A fresh draft forgets the choice of a multi-day tour.
    act(() => result.current.startNewTour(true));
    act(() => result.current.stages.setMultiDay(true));
    expect(result.current.stages.multiDay).toBe(true);
    act(() => result.current.startNewTour(true));
    expect(result.current.stages.multiDay).toBe(false);
  });

  it('FE-TOUR-STAGES-006: saves the stage ends with their stops and opens a saved tour with its stages', async () => {
    detailTour.mockResolvedValue({
      tour: savedHike,
      waypoints: [
        { lat: 48, lng: 11, role: 'start', sequence: 0 },
        { lat: 48.01, lng: 11.02, role: 'via', sequence: 1, stage_end: true },
        { lat: 48.02, lng: 11.04, role: 'via', sequence: 2 },
        { lat: 48.03, lng: 11.06, role: 'end', sequence: 3 },
      ],
    });
    updateTour.mockResolvedValue({ tour: { ...savedHike, revision: 3 }, waypoints: [] });
    const { result } = renderHook(() => useTourPlanner({ tripId: 66 }));
    await act(async () => {
      await result.current.openTour({ place_id: 81 });
    });
    expect(result.current.stages.multiDay).toBe(true);
    expect(result.current.waypoints[1].stageEnd).toBe(true);
    act(() => result.current.setName('Hut to hut, three days'));
    act(() => result.current.stages.toggleStageEnd(result.current.waypoints[2].id));
    await settle();
    await act(async () => {
      await result.current.save();
    });
    const payload = updateTour.mock.calls[0]?.[2] as { waypoints: Array<{ stage_end?: boolean }> };
    expect(payload.waypoints.map((point) => point.stage_end ?? false)).toEqual([false, true, true, false]);
  });

  it('FE-TOUR-STAGES-007: a viewer who may not edit sets no stage end', () => {
    const { result } = renderHook(() => useTourPlanner({ tripId: 68, canEdit: false, canAssign: false }));
    act(() => result.current.stages.setMultiDay(true));
    expect(result.current.stages.multiDay).toBe(false);
    act(() => result.current.stages.toggleStageEnd('anything'));
    expect(result.current.stages.endCount).toBe(0);
  });

  it('FE-TOUR-STAGES-008: the draft kept between visits holds the stage ends, and one with a broken mark is dropped', async () => {
    const { result } = await plannedHike(69);
    act(() => result.current.stages.toggleStageEnd(result.current.waypoints[1].id));
    const draft = JSON.parse(draftStore.getItem('tour-draft-69') || 'null');
    expect(draft.waypoints[1].stageEnd).toBe(true);
    expect(validDraft(draft)).toBe(true);
    draft.waypoints[1].stageEnd = 'yes';
    expect(validDraft(draft)).toBe(false);
  });

  it('FE-TOUR-STAGES-009: on a paddle tour the loss stays said while the router lays its points in again', async () => {
    const { result } = await plannedHike(70);
    act(() => result.current.setTourType('kayak'));
    await settle();
    await settle();
    expect(result.current.waypoints.some((point) => point.auto)).toBe(true);
    const stop = result.current.waypoints.filter((point) => !point.auto)[1].id;
    act(() => result.current.stages.toggleStageEnd(stop));
    act(() => result.current.removeWaypoint(stop));
    const removed = result.current.waypoints;
    expect(result.current.stages.lost).toBe(1);
    await settle();
    await settle();
    await settle();
    // The router dropped and set its points around the gap without a step of the history.
    expect(result.current.waypoints).not.toBe(removed);
    expect(result.current.stages.lost).toBe(1);
    act(() => result.current.undo());
    expect(result.current.stages.lost).toBe(0);
    expect(result.current.waypoints.find((point) => point.id === stop)?.stageEnd).toBe(true);
  });

  it('FE-TOUR-STAGES-010: a run times every stage at the runner pace, as the whole run is timed, never by the router (RUN-01)', async () => {
    const { result } = await plannedHike(71);
    act(() => result.current.setTourType('run'));
    await settle();
    act(() => result.current.stages.toggleStageEnd(result.current.waypoints[1].id));
    // Without a pace the run has no time, and neither have its stages.
    expect(result.current.stages.stages.map((stage) => stage.minutes)).toEqual([null, null]);
    act(() => result.current.runPace.setPace(360));
    const stages = result.current.stages.stages;
    expect(stages.every((stage) => (stage.distanceKm ?? 0) > 0)).toBe(true);
    expect(stages.map((stage) => stage.minutes)).toEqual(
      stages.map((stage) => runMinutesAtPace(stage.distanceKm ?? 0, 360))
    );
  });
  it('FE-TOUR-STAGES-011: MDT-03 a suggestion plans the route once through all its new stops, then sets the stage ends in that same step', async () => {
    routeWalkingTour.mockImplementation(async (points: Array<{ lat: number; lng: number }>) => denseRoute(points));
    enrichTourElevations.mockImplementation(async (coordinates: Array<[number, number]>) =>
      coordinates.map(([lat, lng]) => [lat, lng, 500])
    );
    const { result } = renderHook(() => useTourPlanner({ tripId: 72 }));
    act(() => {
      result.current.setName('Along the river');
      result.current.addWaypoint(48, 11);
      result.current.addWaypoint(48.1, 11);
    });
    await settle();
    expect(result.current.canSave).toBe(true);
    routeWalkingTour.mockClear();

    // About 11 km, at most 4 km a stage: three stages, ending at two new stops.
    const preview = result.current.stages.preview({ measure: 'distance', perStage: 4000 });
    if (preview.kind !== 'staged') throw new Error(preview.kind);
    expect(preview.added).toBe(2);
    expect(result.current.waypoints).toHaveLength(2);

    act(() => {
      result.current.stages.suggest(preview);
    });
    // The stops are in, the stage ends wait for the route, and the tour cannot be saved without them.
    expect(result.current.waypoints).toHaveLength(4);
    expect(result.current.waypoints.some((point) => point.stageEnd)).toBe(false);
    expect(result.current.stages.settling).toBe(true);
    expect(result.current.canSave).toBe(false);

    await settle();
    await settle();
    expect(routeWalkingTour).toHaveBeenCalledTimes(1);
    expect(result.current.waypoints.filter((point) => point.stageEnd).map((point) => point.id)).toEqual(
      preview.points.filter((point) => point.stageEnd).map((point) => point.id)
    );
    expect(result.current.stages.stages).toHaveLength(3);
    expect(result.current.stages.suggestion.outcome).toEqual({
      kind: 'measured',
      stages: 3,
      added: 2,
      extraM: 1500,
      noticeable: true,
    });
    expect(result.current.canSave).toBe(true);
    // Setting the stage ends planned nothing again.
    expect(routeWalkingTour).toHaveBeenCalledTimes(1);

    // One step: undo takes the stops and the stage ends back together.
    act(() => result.current.undo());
    expect(result.current.waypoints).toHaveLength(2);
    expect(result.current.waypoints.some((point) => point.stageEnd)).toBe(false);
    expect(result.current.stages.suggestion.outcome).toBeNull();
  });

  it('FE-TOUR-STAGES-012: MDT-03 detail laid into a step without one of its own plans the route again only when the route depends on it', async () => {
    const { result } = await plannedHike(73);
    const stop = result.current.waypoints[1].id;
    routeWalkingTour.mockClear();
    act(() =>
      result.current.amendWaypoints((current) =>
        current.map((point) => (point.id === stop ? { ...point, stageEnd: true } : point))
      )
    );
    await settle();
    expect(routeWalkingTour).not.toHaveBeenCalled();
    expect(result.current.status).toBe('ready');
    expect(result.current.hasUnsavedChanges).toBe(true);
    act(() =>
      result.current.amendWaypoints((current) =>
        current.map((point) => (point.id === stop ? { ...point, lat: point.lat + 0.001 } : point))
      )
    );
    await settle();
    expect(routeWalkingTour).toHaveBeenCalledTimes(1);
  });
});
