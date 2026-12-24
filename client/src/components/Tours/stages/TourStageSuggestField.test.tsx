import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '../../../../tests/helpers/render';
import { seedStore } from '../../../../tests/helpers/store';
import { useSettingsStore } from '../../../store/settingsStore';
import { sameWaypointSnapshot, type TourPlannerWaypoint } from '../planner/tourPlannerWaypoints';
import type { TourStage } from './tourStages';
import { TourStageSuggestField } from './TourStageSuggestField';
import { climbTyped, typedClimb } from './useStageSuggestion';
import { noticeableChange, type StageRouting, type StageSuggestionOutcome } from './useStageSuggestionApply';
import { useTourStages, type StagePreview, type TourStagesController } from './useTourStages';

// MDT-03-10 to MDT-03-34: the field that suggests stages, its preview, and the step it takes.

const tourPoints: TourPlannerWaypoint[] = [
  { id: 'a', lat: 47, lng: 11, role: 'start', name: 'Basel' },
  { id: 'b', lat: 47.5, lng: 11, role: 'end', name: 'Konstanz' },
];

function stageOf(number: number, fromId: string, toId: string): TourStage {
  return {
    number,
    from: number - 1,
    to: number,
    fromId,
    toId,
    distanceKm: 25,
    gain: null,
    loss: null,
    minutes: null,
    fromM: null,
    toM: null,
    overDay: false,
  };
}

const staged: StagePreview = {
  kind: 'staged',
  points: [tourPoints[0], { id: 'new', lat: 47.25, lng: 11, role: 'via', stageEnd: true }, tourPoints[1]],
  stages: 2,
  added: 1,
  over: false,
  measured: [stageOf(1, 'a', 'new'), stageOf(2, 'new', 'b')],
};

function stagesOf(overrides: Partial<TourStagesController> = {}): TourStagesController {
  return {
    multiDay: true,
    stages: [],
    endCount: 0,
    lost: 0,
    setMultiDay: vi.fn(),
    toggleStageEnd: vi.fn(),
    canEnd: vi.fn(() => true),
    preview: vi.fn(() => staged),
    suggest: vi.fn(() => true),
    suggestable: { route: true, gain: true },
    suggestion: { outcome: null, dismiss: vi.fn(), undoable: false },
    ...overrides,
  };
}

/** The field, unfolded unless `folded`. */
function field(stages: TourStagesController, locked = false, undo = vi.fn(), folded = false) {
  const view = render(
    <TourStageSuggestField planner={{ tourType: 'bike', stages, undo, waypoints: tourPoints }} locked={locked} />
  );
  if (!folded) fireEvent.click(foldButton());
  return view;
}

const foldButton = () => screen.getByRole('button', { name: 'Suggest stages' });

const perStage = () => screen.getByRole('textbox', { name: 'Per stage at most' });
const suggestButton = () => screen.getByRole('button', { name: 'Suggest' });
const previewBox = () => screen.queryByTestId('tour-stage-suggest-preview');

describe('TourStageSuggestField', () => {
  beforeEach(() => seedStore(useSettingsStore, { settings: { distance_unit: 'metric' } }));

  it('MDT-03-31: starts folded and unfolds on its chevron', () => {
    field(stagesOf(), false, vi.fn(), true);
    expect(foldButton()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('textbox', { name: 'Per stage at most' })).not.toBeInTheDocument();
    fireEvent.click(foldButton());
    expect(foldButton()).toHaveAttribute('aria-expanded', 'true');
    expect(perStage()).toBeVisible();
  });

  it('MDT-03-10: starts from a day of the tour type and previews by distance, changing nothing', () => {
    const stages = stagesOf();
    field(stages);
    expect(perStage()).toHaveValue('60');
    expect(previewBox()).not.toBeInTheDocument();
    fireEvent.click(suggestButton());
    expect(stages.preview).toHaveBeenCalledWith({ measure: 'distance', perStage: 60_000 });
    expect(previewBox()).toBeInTheDocument();
    expect(stages.suggest).not.toHaveBeenCalled();
  });

  it('MDT-03-11: previews by climb, typed and sent with Enter', () => {
    const stages = stagesOf();
    field(stages);
    fireEvent.click(screen.getByRole('button', { name: 'Climb' }));
    expect(perStage()).toHaveValue('1000');
    fireEvent.change(perStage(), { target: { value: '800' } });
    fireEvent.keyDown(perStage(), { key: 'Enter' });
    expect(stages.preview).toHaveBeenLastCalledWith({ measure: 'gain', perStage: 800 });
  });

  it('MDT-03-12: reads miles and feet for imperial', () => {
    seedStore(useSettingsStore, { settings: { distance_unit: 'imperial' } });
    field(stagesOf());
    expect(perStage()).toHaveValue('37.3');
    expect(screen.getByText('mi')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Climb' }));
    expect(perStage()).toHaveValue('3281');
    expect(screen.getByText('ft')).toBeInTheDocument();
  });

  it('MDT-03-13: offers no climb where the line has no heights', () => {
    field(stagesOf({ suggestable: { route: true, gain: false } }));
    expect(screen.queryByRole('button', { name: 'Climb' })).not.toBeInTheDocument();
  });

  it('MDT-03-14: waits for the route and for a value it can split by', () => {
    const { unmount } = field(stagesOf({ suggestable: { route: false, gain: false } }));
    expect(suggestButton()).toBeDisabled();
    expect(screen.getByText('Stages can be suggested once the route is planned.')).toBeInTheDocument();
    unmount();
    field(stagesOf());
    fireEvent.change(perStage(), { target: { value: 'far' } });
    expect(suggestButton()).toBeDisabled();
    expect(perStage()).toHaveAttribute('aria-invalid', 'true');
  });

  it('MDT-03-15: says when the whole tour fits into one stage, and offers nothing to apply', () => {
    field(stagesOf({ preview: vi.fn(() => ({ kind: 'too-short' as const })) }));
    fireEvent.click(suggestButton());
    expect(screen.getByText('The whole tour fits into one stage.')).toBeInTheDocument();
    expect(previewBox()).not.toBeInTheDocument();
  });

  it('MDT-03-33: says when no stage can end along the route, and when some come out longer than asked', () => {
    const { unmount } = field(stagesOf({ preview: vi.fn(() => ({ kind: 'no-place' as const })) }));
    fireEvent.click(suggestButton());
    expect(screen.getByText(/^No stage can end along this route/)).toBeInTheDocument();
    unmount();
    field(stagesOf({ preview: vi.fn(() => ({ ...staged, over: true })) }));
    fireEvent.click(suggestButton());
    expect(previewBox()).toHaveTextContent('Some stages come out longer than that.');
    expect(previewBox()).toHaveTextContent('at most 60 stages');
  });

  it('MDT-03-16: stays closed while the planner is locked', () => {
    field(stagesOf(), true);
    expect(perStage()).toBeDisabled();
  });

  it('MDT-03-20: the preview lists every stage, names a new stop as new and says the route is planned again', () => {
    field(stagesOf());
    fireEvent.click(suggestButton());
    const rows = within(screen.getByTestId('tour-stage-suggest-preview')).getAllByTestId('tour-stage-suggest-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Basel');
    expect(rows[0]).toHaveTextContent('New stop');
    expect(rows[0]).toHaveAttribute('data-new-end', 'true');
    expect(rows[1]).not.toHaveAttribute('data-new-end');
    expect(previewBox()).toHaveTextContent('the route is planned again');
  });

  it('MDT-03-21: says the route stays when every stage ends at a stop the tour has', () => {
    const atStops: StagePreview = { ...staged, added: 0, points: tourPoints };
    field(stagesOf({ preview: vi.fn(() => atStops) }));
    fireEvent.click(suggestButton());
    expect(previewBox()).toHaveTextContent('The route stays as it is.');
  });

  it('MDT-03-22: Apply puts the previewed suggestion on the tour and closes the preview; Cancel only closes it', () => {
    const stages = stagesOf();
    field(stages);
    fireEvent.click(suggestButton());
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(previewBox()).not.toBeInTheDocument();
    expect(stages.suggest).not.toHaveBeenCalled();
    fireEvent.click(suggestButton());
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(stages.suggest).toHaveBeenCalledWith(staged);
    expect(previewBox()).not.toBeInTheDocument();
  });

  it('MDT-03-23: tells a noticeable change of the route with its length, and undoes the suggestion as one step', () => {
    const outcome: StageSuggestionOutcome = { kind: 'measured', stages: 3, added: 2, extraM: 1200, noticeable: true };
    const undo = vi.fn();
    field(stagesOf({ suggestion: { outcome, dismiss: vi.fn(), undoable: true } }), false, undo);
    const notice = screen.getByTestId('tour-stage-suggest-outcome');
    expect(notice).toHaveTextContent('The new stops change the route by:');
    expect(notice).toHaveTextContent('+1.2 km');
    fireEvent.click(within(notice).getByTestId('tour-stage-suggest-undo'));
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it('MDT-03-24: says the route is being planned, no figure for a slight change, and no undo while the planner is locked', () => {
    const measuring: StageSuggestionOutcome = { kind: 'measuring', stages: 3, added: 2 };
    const { unmount } = field(stagesOf({ suggestion: { outcome: measuring, dismiss: vi.fn(), undoable: true } }), true);
    expect(screen.getByTestId('tour-stage-suggest-outcome')).toHaveTextContent('The route is being planned again');
    expect(screen.queryByTestId('tour-stage-suggest-undo')).not.toBeInTheDocument();
    unmount();
    const slight: StageSuggestionOutcome = { kind: 'measured', stages: 3, added: 2, extraM: 80, noticeable: false };
    field(stagesOf({ suggestion: { outcome: slight, dismiss: vi.fn(), undoable: true } }));
    const notice = screen.getByTestId('tour-stage-suggest-outcome');
    expect(notice).toHaveTextContent('about as it was');
    expect(notice).not.toHaveTextContent('km');
  });
});

describe('climb typing', () => {
  it('MDT-03-17: reads metres and feet, and nothing that is not a number', () => {
    expect(climbTyped('1200', 'metric')).toBe(1200);
    expect(climbTyped('3281', 'imperial')).toBeCloseTo(1000, 0);
    expect(climbTyped(' ', 'metric')).toBeNull();
    expect(typedClimb(1000, 'imperial')).toBe('3281');
  });

  it('MDT-03-25: calls a change of 200 m or one percent of the route, whichever is more, noticeable', () => {
    expect(noticeableChange(10_000, 199)).toBe(false);
    expect(noticeableChange(10_000, -200)).toBe(true);
    expect(noticeableChange(100_000, 900)).toBe(false);
    expect(noticeableChange(100_000, 1000)).toBe(true);
  });
});

describe('useTourStages suggestion', () => {
  // 50 km due north, a vertex every 100 m.
  const line = Array.from({ length: 501 }, (_, i) => [47 + i / 1111.95, 11]);
  const ends: TourPlannerWaypoint[] = [
    { id: 'a', lat: 47, lng: 11, role: 'start' },
    { id: 'b', lat: line[500][0], lng: 11, role: 'end' },
  ];
  const withStops: TourPlannerWaypoint[] = [
    ends[0],
    { id: 's1', lat: line[167][0], lng: 11, role: 'via' },
    { id: 's2', lat: line[333][0], lng: 11, role: 'via' },
    ends[1],
  ];

  /** The planner as far as the stages see it: its points, its history's mark and its route, planned when told. */
  function plannerHarness(start: TourPlannerWaypoint[], mayEdit = true) {
    const state = {
      points: start,
      mark: 0,
      routing: { current: true, failed: false, distanceM: 50_000 } as StageRouting,
    };
    const commit = vi.fn((change: (value: TourPlannerWaypoint[]) => TourPlannerWaypoint[]) => {
      const next = change(state.points);
      if (sameWaypointSnapshot(state.points, next)) return;
      // A new stop plans the route again; a stage end alone does not.
      const replanned = next.length !== state.points.length;
      state.points = next;
      state.mark += 1;
      if (replanned) state.routing = { current: false, failed: false, distanceM: null };
    });
    const hook = renderHook(() =>
      useTourStages({
        waypoints: state.points,
        line: state.routing.current ? line : null,
        tourType: 'bike',
        routerSeconds: null,
        paddle: null,
        runPaceSecondsPerKm: null,
        commit,
        routing: state.routing,
        historyMark: state.mark,
        mayEdit: () => mayEdit,
        draftKey: 'draft',
        lost: 0,
      })
    );
    const route = (routing: StageRouting) => {
      state.routing = routing;
      hook.rerender();
    };
    const apply = (perStage: number) => {
      const preview = hook.result.current.preview({ measure: 'distance', perStage });
      if (preview.kind !== 'staged') throw new Error(preview.kind);
      let applied = false;
      act(() => {
        applied = hook.result.current.suggest(preview);
      });
      hook.rerender();
      return { preview, applied };
    };
    return { hook, state, commit, route, apply };
  }

  const stageEndIds = (points: TourPlannerWaypoint[]) => points.filter((point) => point.stageEnd).map((p) => p.id);

  it('MDT-03-18: a preview measures every stage on the route as it is and changes nothing', () => {
    const { hook, commit } = plannerHarness(ends);
    const preview = hook.result.current.preview({ measure: 'distance', perStage: 20_000 });
    expect(preview.kind).toBe('staged');
    if (preview.kind !== 'staged') return;
    expect(preview.added).toBe(2);
    expect(preview.measured.map((stage) => Math.round(stage.distanceKm ?? 0))).toEqual([17, 17, 17]);
    expect(commit).not.toHaveBeenCalled();
  });

  it('MDT-03-19: puts the new stops and the stage ends on the tour in one edit, then tells what the route did', () => {
    const { hook, state, commit, route, apply } = plannerHarness(ends);
    const { preview } = apply(20_000);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(state.mark).toBe(1);
    expect(state.points).toEqual(preview.points);
    expect(stageEndIds(state.points)).toHaveLength(2);
    expect(hook.result.current.multiDay).toBe(true);
    expect(hook.result.current.suggestion.outcome).toEqual({ kind: 'measuring', stages: 3, added: 2 });
    expect(hook.result.current.suggestion.undoable).toBe(true);

    route({ current: true, failed: false, distanceM: 51_200 });
    const measured = { kind: 'measured', stages: 3, added: 2, extraM: 1200, noticeable: true };
    expect(hook.result.current.suggestion.outcome).toEqual(measured);
    // Planned again for another reason, without a step of the history: not the suggestion's doing.
    route({ current: true, failed: false, distanceM: 58_000 });
    expect(hook.result.current.suggestion.outcome).toEqual(measured);
  });

  it('MDT-03-34: the same suggestion applied again takes no step, and the next edit is not taken for it', () => {
    const { hook, state, apply } = plannerHarness(withStops);
    apply(20_000);
    apply(20_000);
    expect(state.mark).toBe(1);
    expect(hook.result.current.suggestion.outcome).toEqual({ kind: 'set', stages: 3 });
    expect(hook.result.current.suggestion.undoable).toBe(false);
    act(() => hook.result.current.toggleStageEnd('s1'));
    hook.rerender();
    expect(stageEndIds(state.points)).toEqual(['s2']);
    expect(hook.result.current.suggestion.outcome).toBeNull();
  });

  it('MDT-03-26: sets stage ends on the stops the tour has in one edit that plans nothing again', () => {
    const { hook, state, commit, apply } = plannerHarness(withStops);
    const { preview } = apply(20_000);
    expect(preview.added).toBe(0);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(stageEndIds(state.points)).toEqual(['s1', 's2']);
    expect(hook.result.current.suggestion.outcome).toEqual({ kind: 'set', stages: 3 });
  });

  it('MDT-03-27: an undo before the route comes in leaves nothing of the suggestion', () => {
    const { hook, state, route, apply } = plannerHarness(ends);
    apply(20_000);
    state.mark += 1;
    state.points = ends;
    hook.rerender();
    route({ current: true, failed: false, distanceM: 50_000 });
    expect(stageEndIds(state.points)).toEqual([]);
    expect(hook.result.current.suggestion.outcome).toBeNull();
  });

  it('MDT-03-28: gives no figure where the route could not be planned', () => {
    const { hook, state, route, apply } = plannerHarness(ends);
    apply(20_000);
    route({ current: false, failed: true, distanceM: null });
    expect(stageEndIds(state.points)).toHaveLength(2);
    expect(hook.result.current.suggestion.outcome).toEqual({ kind: 'unmeasured', stages: 3, added: 2 });
  });

  it('MDT-03-29: changes nothing when the tour is too short or may not be edited', () => {
    const short = plannerHarness(ends);
    expect(short.hook.result.current.preview({ measure: 'distance', perStage: 80_000 }).kind).toBe('too-short');
    const locked = plannerHarness(ends, false);
    expect(locked.apply(20_000).applied).toBe(false);
    expect(locked.commit).not.toHaveBeenCalled();
  });
});
