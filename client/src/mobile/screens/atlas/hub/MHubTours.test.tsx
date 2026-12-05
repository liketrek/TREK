import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildGlobeState } from '../../../../../tests/helpers/atlasGlobeState';
import { fireEvent, render, screen } from '../../../../../tests/helpers/render';
import MHubTours from './MHubTours';

// The stats hook reads the server and the figures are covered by their own
// tests; here they are fixed so the tab's layout and wiring are what is tested.
const tours = vi.hoisted(() => ({
  stats: {} as Record<string, unknown>,
  active: [] as boolean[],
  figures: {} as Record<string, unknown>,
}));

vi.mock('../../../../components/Atlas/tourActivity/useTourActivityStats', () => ({
  useTourActivityStats: (active: boolean) => {
    tours.active.push(active);
    return tours.stats;
  },
}));
vi.mock('../../../../components/Atlas/tourActivity/tourHubFigures', () => ({
  tourHubFigures: () => tours.figures,
}));
vi.mock('../../../../components/Atlas/tourActivity/tourActivityReading', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDistanceUnit: () => 'metric',
  distanceReading: (x: { distanceKm: { value: number | null } }) =>
    x.distanceKm.value == null ? null : { text: `${x.distanceKm.value} km` },
}));
vi.mock('../../../../components/Atlas/tourActivity/tourActivityParts', () => ({
  ActivityStatusLine: ({ stats }: { stats: { status: string } }) => <p>status:{stats.status}</p>,
  BasisBadges: ({ byBasis }: { byBasis: Record<string, number> }) => <p>basis:{JSON.stringify(byBasis)}</p>,
  UncountedBadges: (p: { upcoming: number; unassigned: number; undated: number }) => (
    <p>
      uncounted:{p.upcoming}:{p.unassigned}:{p.undated}
    </p>
  ),
}));
vi.mock('../../../../components/Atlas/tourActivity/TourActivityStatsDialog', () => ({
  TourActivityStatsDialog: ({ open, onClose }: { open: boolean; onClose: () => void }) =>
    open ? (
      <div role="dialog" aria-label="tour list">
        <button type="button" onClick={onClose}>
          close list
        </button>
      </div>
    ) : null,
}));

function statsWith(over: Record<string, unknown> = {}) {
  tours.stats = {
    status: 'ready',
    data: { entries: [], uncounted: { unassigned: 0, undated: 0 } },
    summary: null,
    period: 'all',
    setPeriod: vi.fn(),
    periods: ['all', 'thisYear', 'last12', 'year:2023'],
    type: 'all',
    setType: vi.fn(),
    types: ['all'],
    ...over,
  };
  return tours.stats as Record<string, ReturnType<typeof vi.fn>>;
}

const TYPES = [
  { type: 'hike', count: 3, distanceKm: { value: 30 } },
  { type: 'bike', count: 2, distanceKm: { value: null } },
];

function summary(count: number, done: unknown[] = []) {
  return {
    totals: { count, byBasis: { plan: 2, track: 3 } },
    types: TYPES,
    done,
    upcoming: 1,
  };
}

beforeEach(() => {
  tours.active = [];
  tours.figures = {
    hero: { value: '42', unit: 'km' },
    ascent: { text: '1200 m' },
    descent: null,
    types: TYPES,
    maxKm: 30,
    uncounted: { unassigned: 2, undated: 4 },
  };
});

describe('MHubTours', () => {
  it('FE-ATLAS2-MOBILE-140: before the numbers are there it asks for them and shows where the read stands', () => {
    statsWith({ status: 'loading' });
    render(<MHubTours s={buildGlobeState()} />);
    expect(tours.active[0]).toBe(true);
    expect(screen.getByText('status:loading')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-141: the periods are chips, the chosen one pressed, a tap picks another', () => {
    const st = statsWith({ period: 'thisYear' });
    render(<MHubTours s={buildGlobeState()} />);
    const periods = screen.getByRole('group', { name: 'tours.stats.period' });
    expect(periods.textContent).toContain('2023');
    expect(screen.getByRole('button', { name: 'tours.stats.period.thisYear' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'tours.stats.period.last12' }));
    expect(st.setPeriod).toHaveBeenCalledWith('last12');
    // One type only: no type chips.
    expect(screen.queryByRole('group', { name: 'tours.filter.type' })).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-142: more than one type adds a row of type chips', () => {
    const st = statsWith({ types: ['all', 'hike'] });
    render(<MHubTours s={buildGlobeState()} />);
    expect(screen.getByRole('button', { name: 'tours.stats.allTypes' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'tourTypes.hike' }));
    expect(st.setType).toHaveBeenCalledWith('hike');
  });

  it('FE-ATLAS2-MOBILE-143: no tour in the period says none counts when there are tours at all', () => {
    statsWith({ summary: summary(0), data: { entries: [{ place_id: 1 }], uncounted: { unassigned: 0, undated: 0 } } });
    render(<MHubTours s={buildGlobeState()} />);
    expect(screen.getByText('tours.stats.none')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-144: no tour at all says there are none yet', () => {
    statsWith({ summary: summary(0), data: null });
    render(<MHubTours s={buildGlobeState()} />);
    expect(screen.getByText('tours.stats.empty')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-145: the distance is the headline, tours, climb and descent the tiles', () => {
    statsWith({ summary: summary(5) });
    render(<MHubTours s={buildGlobeState()} />);
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('km')).toBeInTheDocument();
    expect(screen.getByText('basis:{"plan":2,"track":3}')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('tours.mode.tours')).toBeInTheDocument();
    expect(screen.getByText('1200 m')).toBeInTheDocument();
    expect(screen.getByText('0')).toBeInTheDocument();
    expect(screen.getByText('uncounted:1:2:4')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-146: every type is a row with its count and a bar scaled to the longest', () => {
    statsWith({ summary: summary(5) });
    render(<MHubTours s={buildGlobeState()} />);
    expect(screen.getByRole('heading', { name: 'atlas.globe.byType' })).toBeInTheDocument();
    expect(screen.getByText('atlas.globe.tourCount:3')).toBeInTheDocument();
    expect(screen.getByText('30 km')).toBeInTheDocument();
    const bar = (label: string) =>
      (screen.getByText(label).closest('.flex-col') as HTMLElement).querySelector('.bg-m-act') as HTMLElement;
    expect(bar('tourTypes.hike').style.width).toBe('100%');
    // A type without a known distance keeps a sliver.
    expect(bar('tourTypes.bike').style.width).toBe('4%');
  });

  it('FE-ATLAS2-MOBILE-147: one type picked leaves the rows by type out, a headline without unit shows the figure alone', () => {
    tours.figures = { ...tours.figures, hero: { value: '5', unit: '' } };
    statsWith({ summary: summary(5), type: 'hike', types: ['all', 'hike'] });
    render(<MHubTours s={buildGlobeState()} />);
    expect(screen.queryByRole('heading', { name: 'atlas.globe.byType' })).toBeNull();
    expect(screen.queryByText('km')).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-148: done tours open their list in a dialog, which closes again', () => {
    statsWith({ summary: summary(5, [{ place_id: 1 }]) });
    render(<MHubTours s={buildGlobeState()} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'tours.stats.showTours' }));
    expect(screen.getByRole('dialog', { name: 'tour list' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'close list' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-149: without done tours there is no list to open', () => {
    statsWith({ summary: summary(5) });
    render(<MHubTours s={buildGlobeState()} />);
    expect(screen.queryByRole('button', { name: 'tours.stats.showTours' })).toBeNull();
  });
});
