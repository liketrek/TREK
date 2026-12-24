import { act, renderHook } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { TourListItem } from '@trek/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '../../../../tests/helpers/render';
import { resetAllStores, seedStore } from '../../../../tests/helpers/store';
import { plannerFocusOf } from '../../../pages/tripPlanner/tourMapFocus';
import { useMapLocationSearch } from '../../../pages/tripPlanner/useMapLocationSearch';
import { useSettingsStore } from '../../../store/settingsStore';
import type { TourPlannerController } from '../planner/useTourPlanner';
import type { TrackPoint } from './gpxConversion';
import TourConversionSection from './TourConversionSection';
import { useGpxConversion } from './useGpxConversion';
import type { MergeSource } from './useMergePieces';

const routing = vi.hoisted(() => ({ route: vi.fn(), bike: vi.fn() }));
vi.mock('../planner/tourRouting', () => ({ routeWalkingTour: routing.route, routeBikeTour: routing.bike }));
vi.mock('../../shared/Toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }) }));

function importOf(placeId: number, name: string, extra: Partial<TourListItem> = {}): TourListItem {
  return {
    place_id: placeId,
    name,
    description: null,
    website: null,
    tour_type: 'hike',
    distance: 2,
    elevation_gain: 0,
    elevation_loss: 0,
    duration: null,
    difficulty: null,
    max_hiking_difficulty: 2,
    planned: false,
    caution: false,
    has_waypoints: false,
    ...extra,
  } as TourListItem;
}

/** Two kilometres north from `fromLat`, a point every ~11 m. */
function northFrom(fromLat: number): [number, number][] {
  return Array.from({ length: 181 }, (_, i) => [fromLat + (i * 2) / 180 / 111.2, 11]);
}

const shown = importOf(14, 'Recorded ridge');
const second = importOf(15, 'Second day');
const ownTrack = northFrom(47);
/** Recorded the other way round, starting 300 m past where the shown one ends. */
const secondTrack = northFrom(47 + 2.3 / 111.2).reverse();

const asPoints = (line: [number, number][]): TrackPoint[] => line.map(([lat, lng]) => ({ lat, lng }));

const source: MergeSource = {
  tours: [
    shown,
    second,
    importOf(16, 'Planned already', { has_waypoints: true }),
    importOf(17, 'A ride', { tour_type: 'bike' }),
  ],
  trackOf: (placeId) => (placeId === 15 ? asPoints(secondTrack) : null),
};

function planner(tour: TourListItem = shown): TourPlannerController {
  return {
    canEdit: true,
    mode: { type: 'view-gpx', placeId: tour.place_id, tour },
    readOnlyGpxTour: { tour, routeGeometry: null },
    readOnlyGpxAnalysis: { routeCoordinates: ownTrack },
    startDerivedTour: vi.fn().mockReturnValue(true),
  } as unknown as TourPlannerController;
}

beforeEach(() => {
  resetAllStores();
  vi.clearAllMocks();
  seedStore(useSettingsStore, { settings: { distance_unit: 'metric' } });
  routing.route.mockImplementation(async (points: TrackPoint[]) => ({
    coordinates: points.map((point) => [point.lat, point.lng]),
    distanceMeters: 4300,
    durationSeconds: 3600,
  }));
});

describe('useGpxConversion with several imports', () => {
  it('MRG-10: offers only the other imports of the same kind of tour', () => {
    const { result } = renderHook(() => useGpxConversion(planner(), source));
    expect(result.current.merge.candidates.map((tour) => tour.place_id)).toEqual([15]);
    expect(result.current.merge.merging).toBe(false);
    expect(result.current.importLines).toBeNull();
    expect(result.current.merge.frame).toBeNull();
  });

  it('MRG-11: turns an added import to run on from where the shown one ends', () => {
    const { result } = renderHook(() => useGpxConversion(planner(), source));
    act(() => result.current.merge.add(15));
    expect(result.current.merge.pieces.map((piece) => [piece.placeId, piece.reversed])).toEqual([
      [14, false],
      [15, true],
    ]);
    expect(result.current.merge.candidates).toEqual([]);
    expect(result.current.merge.gapsM[0]).toBeGreaterThan(280);
    expect(result.current.importLines).toHaveLength(2);
    expect(result.current.merge.frame?.key).toBe('merge:14,15');
  });

  it('MRG-12: routes through the points of every piece and compares the route to all of them', async () => {
    const { result } = renderHook(() => useGpxConversion(planner(), source));
    act(() => result.current.merge.add(15));
    await act(() => result.current.analyze());
    const asked = routing.route.mock.calls[0][0] as TrackPoint[];
    expect(asked[0]).toEqual({ lat: ownTrack[0][0], lng: ownTrack[0][1] });
    expect(asked[asked.length - 1]).toEqual({ lat: secondTrack[0][0], lng: secondTrack[0][1] });
    expect(result.current.status).toBe('ready');
    expect(result.current.comparison?.originalKm).toBeGreaterThan(3.9);
  });

  it('MRG-13: opens a merge only as a new tour, named after its pieces and tied to none of them', async () => {
    const plan = planner();
    const { result } = renderHook(() => useGpxConversion(plan, source));
    act(() => result.current.merge.add(15));
    await act(() => result.current.analyze());
    expect(result.current.adopt('replace')).toBe(false);
    act(() => {
      result.current.adopt('new');
    });
    const draft = vi.mocked(plan.startDerivedTour).mock.calls[0][0];
    expect(draft.name).toBe('Recorded ridge + Second day');
    expect(draft.inPlace).toBe(false);
    expect(draft).not.toHaveProperty('sourcePlaceId');
  });

  it('MRG-14: lets a suggestion go once the pieces change', async () => {
    const { result } = renderHook(() => useGpxConversion(planner(), source));
    act(() => result.current.merge.add(15));
    await act(() => result.current.analyze());
    expect(result.current.status).toBe('ready');
    act(() => result.current.merge.flip(15));
    expect(result.current.status).toBe('idle');
    act(() => result.current.merge.remove(15));
    expect(result.current.merge.merging).toBe(false);
  });

  it('MRG-15: puts no paddle track together with another', () => {
    const paddle = importOf(14, 'River', { tour_type: 'kayak' });
    const { result } = renderHook(() =>
      useGpxConversion(planner(paddle), {
        ...source,
        tours: [paddle, importOf(18, 'More river', { tour_type: 'kayak' })],
      })
    );
    expect(result.current.merge.candidates).toEqual([]);
  });
});

function Card() {
  const conversion = useGpxConversion(planner(), source);
  return <TourConversionSection conversion={conversion} />;
}

describe('TourMergeList', () => {
  it('MRG-20: adds an import, lists both in order and keeps the shown one from leaving', async () => {
    const user = userEvent.setup();
    render(<Card />);
    await user.click(screen.getByRole('button', { name: 'Plan together with other tracks' }));
    await user.click(screen.getByRole('button', { name: 'Add Second day' }));
    const rows = within(screen.getByTestId('merge-pieces')).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Recorded ridge'),
      expect.stringContaining('Second day'),
    ]);
    expect(within(rows[0]).getByRole('button', { name: 'Remove track' })).toBeDisabled();
    expect(within(rows[0]).getByRole('button', { name: 'Move track up' })).toBeDisabled();
    expect(within(rows[1]).getByRole('button', { name: 'Reverse direction' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('MRG-21: moves an import up and takes it out again', async () => {
    const user = userEvent.setup();
    render(<Card />);
    await user.click(screen.getByRole('button', { name: 'Plan together with other tracks' }));
    await user.click(screen.getByRole('button', { name: 'Add Second day' }));
    const list = screen.getByTestId('merge-pieces');
    await user.click(within(within(list).getAllByRole('listitem')[1]).getByRole('button', { name: 'Move track up' }));
    expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent('Second day');
    await user.click(within(within(list).getAllByRole('listitem')[0]).getByRole('button', { name: 'Remove track' }));
    expect(screen.queryByTestId('merge-pieces')).toBeNull();
    expect(screen.getByRole('button', { name: 'Add Second day' })).toBeInTheDocument();
  });

  it('MRG-22: shows the pieces and the closed gaps, and offers no replacing for a merge', async () => {
    const user = userEvent.setup();
    render(<Card />);
    await user.click(screen.getByRole('button', { name: 'Plan together with other tracks' }));
    await user.click(screen.getByRole('button', { name: 'Add Second day' }));
    await user.click(screen.getByRole('button', { name: 'Plan an editable version' }));
    expect(await screen.findByText('Gaps closed')).toBeInTheDocument();
    expect(screen.getByText('Tracks')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Replace the import' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Plan as new tour' })).toBeInTheDocument();
  });

  it('MRG-23: shows each gap under the piece it leads into, flagged only where it is long', async () => {
    const user = userEvent.setup();
    render(<Card />);
    await user.click(screen.getByRole('button', { name: 'Plan together with other tracks' }));
    await user.click(screen.getByRole('button', { name: 'Add Second day' }));
    const gap = screen.getByTestId('merge-gap');
    expect(gap).toHaveTextContent('300 m gap before this track');
    expect(gap).not.toHaveAttribute('data-large');
    await user.click(screen.getByRole('button', { name: 'Plan an editable version' }));
    await screen.findByText('Gaps closed');
    expect(screen.queryByText(/Long gap of/)).toBeNull();
  });
});

describe('a long gap between two imports', () => {
  /** Starts 5 km past where the shown one ends. */
  const farTrack = northFrom(47 + 7 / 111.2);
  const far: MergeSource = { ...source, trackOf: (placeId) => (placeId === 15 ? asPoints(farTrack) : null) };
  function FarCard() {
    const conversion = useGpxConversion(planner(), far);
    return <TourConversionSection conversion={conversion} />;
  }

  it('MRG-24: is flagged in the list and again above the buttons that adopt the tour', async () => {
    const user = userEvent.setup();
    render(<FarCard />);
    await user.click(screen.getByRole('button', { name: 'Plan together with other tracks' }));
    await user.click(screen.getByRole('button', { name: 'Add Second day' }));
    expect(screen.getByTestId('merge-gap')).toHaveAttribute('data-large', 'true');
    await user.click(screen.getByRole('button', { name: 'Plan an editable version' }));
    const warning = await screen.findByText(/Long gap of 5(\.0)? km between Recorded ridge and Second day/);
    expect(warning).toBeInTheDocument();
    const buttons = screen.getByRole('button', { name: 'Plan as new tour' });
    expect(warning.compareDocumentPosition(buttons) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('the control point budget', () => {
  it('MRG-25: offers no more imports once every piece would not get its start and end', () => {
    const many = Array.from({ length: 14 }, (_, n) => importOf(20 + n, `Day ${n + 2}`));
    const budgeted: MergeSource = {
      tours: [shown, ...many],
      trackOf: (placeId) => asPoints(northFrom(47 + ((placeId - 19) * 2.3) / 111.2)),
    };
    const { result } = renderHook(() => useGpxConversion(planner(), budgeted));
    for (let n = 0; n < 11; n += 1) act(() => result.current.merge.add(20 + n));
    expect(result.current.merge.pieces).toHaveLength(12);
    expect(result.current.merge.candidates).toEqual([]);
    expect(result.current.merge.budgetSpent).toBe(true);
    act(() => result.current.merge.add(31));
    expect(result.current.merge.pieces).toHaveLength(12);
  });

  it('MRG-26: says so in the list instead of offering the imports that no longer fit', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 12 }, (_, n) => importOf(20 + n, `Day ${n + 2}`));
    const budgeted: MergeSource = {
      tours: [shown, ...many],
      trackOf: (placeId) => asPoints(northFrom(47 + ((placeId - 19) * 2.3) / 111.2)),
    };
    function Full() {
      const conversion = useGpxConversion(planner(), budgeted);
      return <TourConversionSection conversion={conversion} />;
    }
    render(<Full />);
    await user.click(screen.getByRole('button', { name: 'Plan together with other tracks' }));
    expect(screen.queryByTestId('merge-full')).toBeNull();
    for (let n = 0; n < 11; n += 1) await user.click(screen.getByRole('button', { name: `Add Day ${n + 2}` }));
    expect(within(screen.getByTestId('merge-pieces')).getAllByRole('listitem')).toHaveLength(12);
    expect(screen.getByTestId('merge-full')).toHaveTextContent('No more tracks fit');
    expect(screen.queryByRole('button', { name: 'Add Day 13' })).toBeNull();
  });
});

describe('review follow-ups', () => {
  /** A straight line north from `fromLat`, `km` long, a point every ~110 m. */
  function longNorth(fromLat: number, km: number): [number, number][] {
    const steps = Math.round(km * 9);
    return Array.from({ length: steps + 1 }, (_, i) => [fromLat + (i * km) / steps / 111.2, 11]);
  }

  it('MRG-40: plans a merged city walk within the cap of the hike draft it opens as', async () => {
    const walk = importOf(14, 'Old town', { tour_type: 'walk' });
    const tracks: Record<number, [number, number][]> = {
      15: longNorth(47 + 20.2 / 111.2, 20),
      16: longNorth(47 + 40.4 / 111.2, 20),
    };
    const walks: MergeSource = {
      tours: [walk, importOf(15, 'Harbour', { tour_type: 'walk' }), importOf(16, 'Hills', { tour_type: 'walk' })],
      trackOf: (placeId) => (tracks[placeId] ? asPoints(tracks[placeId]) : null),
    };
    const plan = {
      ...planner(walk),
      readOnlyGpxAnalysis: { routeCoordinates: longNorth(47, 20) },
    } as unknown as TourPlannerController;
    const { result } = renderHook(() => useGpxConversion(plan, walks));
    act(() => result.current.merge.add(15));
    act(() => result.current.merge.add(16));
    await act(() => result.current.analyze());
    const asked = routing.route.mock.calls[0][0] as TrackPoint[];
    expect(asked.length).toBeLessThanOrEqual(25);
    act(() => {
      result.current.adopt('new');
    });
    const draft = vi.mocked(plan.startDerivedTour).mock.calls[0][0];
    expect(draft.points.length).toBeLessThanOrEqual(25);
    expect(draft).not.toHaveProperty('tourType');
  });

  it('MRG-41: lets a failed merge go back to the list, where the piece the router cannot reach can leave', async () => {
    routing.route.mockResolvedValue(null);
    const user = userEvent.setup();
    render(<Card />);
    await user.click(screen.getByRole('button', { name: 'Plan together with other tracks' }));
    await user.click(screen.getByRole('button', { name: 'Add Second day' }));
    await user.click(screen.getByRole('button', { name: 'Plan an editable version' }));
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    const rows = within(screen.getByTestId('merge-pieces')).getAllByRole('listitem');
    await user.click(within(rows[1]).getByRole('button', { name: 'Remove track' }));
    expect(screen.queryByTestId('merge-pieces')).toBeNull();
    expect(screen.getByRole('button', { name: 'Plan an editable version' })).toBeInTheDocument();
  });

  it('MRG-42: gives a merge the length of what was recorded, the gaps left out', async () => {
    const farTrack = northFrom(47 + 7 / 111.2);
    const far: MergeSource = { ...source, trackOf: (placeId) => (placeId === 15 ? asPoints(farTrack) : null) };
    const { result } = renderHook(() => useGpxConversion(planner(), far));
    act(() => result.current.merge.add(15));
    await act(() => result.current.analyze());
    expect(result.current.comparison?.originalKm).toBeGreaterThan(3.9);
    expect(result.current.comparison?.originalKm).toBeLessThan(4.1);
  });

  it('MRG-43: drops an import that left the trip, and the analysis made with it', async () => {
    const plan = planner();
    const { result, rerender } = renderHook(({ from }) => useGpxConversion(plan, from), {
      initialProps: { from: source },
    });
    act(() => result.current.merge.add(15));
    await act(() => result.current.analyze());
    expect(result.current.status).toBe('ready');
    rerender({ from: { ...source, tours: source.tours.filter((tour) => tour.place_id !== 15) } });
    expect(result.current.merge.merging).toBe(false);
    expect(result.current.status).toBe('idle');
  });

  it('MRG-44: takes an added import with its current name, and keeps the merge the same object while nothing changes', () => {
    const plan = planner();
    const { result, rerender } = renderHook(({ from }) => useGpxConversion(plan, from), {
      initialProps: { from: source },
    });
    act(() => result.current.merge.add(15));
    const merge = result.current.merge;
    rerender({ from: source });
    expect(result.current.merge).toBe(merge);
    const renamed = source.tours.map((tour) => (tour.place_id === 15 ? { ...tour, name: 'Day two' } : tour));
    rerender({ from: { ...source, tours: renamed } });
    expect(result.current.merge.pieces.map((piece) => piece.name)).toEqual(['Recorded ridge', 'Day two']);
  });
});

describe('imports that differ from the one shown', () => {
  const withSecond = (extra: Partial<TourListItem>, own = shown): MergeSource => ({
    ...source,
    tours: [own, importOf(15, 'Second day', { tour_type: own.tour_type, ...extra })],
  });

  it('MRG-45: routes a merge with the grade of its hardest piece and hands that to the draft', async () => {
    const plan = planner();
    const { result } = renderHook(() => useGpxConversion(plan, withSecond({ max_hiking_difficulty: 5 })));
    act(() => result.current.merge.add(15));
    await act(() => result.current.analyze());
    expect(routing.route.mock.calls[0][2]).toBe(5);
    act(() => {
      result.current.adopt('new');
    });
    expect(vi.mocked(plan.startDerivedTour).mock.calls[0][0].difficulty).toBe(5);
  });

  it('MRG-46: tries harder paths for a merge in which one import has no grade', async () => {
    routing.route.mockResolvedValue(null);
    const { result } = renderHook(() => useGpxConversion(planner(), withSecond({ max_hiking_difficulty: null })));
    act(() => result.current.merge.add(15));
    await act(() => result.current.analyze());
    expect(routing.route.mock.calls.map((call) => call[2])).toEqual([3, 6]);
  });

  it('MRG-47: offers a ride only the rides of its own profile', () => {
    const ride = importOf(14, 'Road ride', { tour_type: 'bike', bike_profile: 'road' });
    const offered = (extra: Partial<TourListItem>) =>
      renderHook(() => useGpxConversion(planner(ride), withSecond(extra, ride))).result.current.merge.candidates;
    expect(offered({ bike_profile: 'mtb' })).toEqual([]);
    expect(offered({ bike_profile: 'road' })).toHaveLength(1);
  });

  it('MRG-48: offers no import whose track this device does not have', () => {
    const { result } = renderHook(() => useGpxConversion(planner(), { ...source, trackOf: () => null }));
    expect(result.current.merge.candidates).toEqual([]);
    expect(result.current.merge.budgetSpent).toBe(false);
  });

  it('MRG-49: starts from the one import again once a merge was adopted', async () => {
    const plan = planner();
    const { result } = renderHook(() => useGpxConversion(plan, source));
    act(() => result.current.merge.add(15));
    await act(() => result.current.analyze());
    act(() => {
      result.current.adopt('new');
    });
    expect(result.current.merge.merging).toBe(false);
    expect(result.current.importLines).toBeNull();
  });
});

describe('what the map frames during a merge', () => {
  const own: [number, number][] = [[47, 11]];
  const frame = {
    key: 'merge:14,15',
    points: [
      [47, 11],
      [48, 12],
    ] as [number, number][],
  };

  it('MRG-50: is all the imports, unless a wanderer trail is being browsed', () => {
    expect(plannerFocusOf(3, own, frame, false)).toEqual({ key: '3:merge:14,15', points: frame.points });
    expect(plannerFocusOf(3, own, frame, true)).toEqual({ key: 3, points: own });
    expect(plannerFocusOf(3, own, null, false)).toEqual({ key: 3, points: own });
  });

  it('MRG-51: gives way to a place searched for, until another import joins', () => {
    const { result, rerender } = renderHook(
      ({ merge }) => {
        const focus = plannerFocusOf(3, own, merge, false);
        return useMapLocationSearch(focus.key, focus.points);
      },
      { initialProps: { merge: frame } }
    );
    act(() => result.current.locationSearch.onChange({ name: 'Hut', lat: 47.4, lng: 10.9 }));
    expect(result.current.mapFocusPoints).toEqual([[47.4, 10.9]]);
    rerender({ merge: { ...frame, key: 'merge:14,15,16' } });
    expect(result.current.mapFocusPoints).toEqual(frame.points);
  });
});
