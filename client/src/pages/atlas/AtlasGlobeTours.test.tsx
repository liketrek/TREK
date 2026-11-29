// FE-ATLAS2-VIEWB-110 to FE-ATLAS2-VIEWB-117: the tours tab of the Atlas hub.
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { viewState } from '../../../tests/helpers/atlasGlobeViews';
import AtlasGlobeTours from './AtlasGlobeTours';

interface FakeType {
  type: string;
  count: number;
  distanceKm: { value: number | null; known: number; of: number };
}

interface FakeFigures {
  hero: { value: string; unit: string };
  ascent: { text: string } | null;
  descent: { text: string } | null;
  types: FakeType[];
  maxKm: number;
  uncounted: { unassigned: number; undated: number };
}

const fake = vi.hoisted(() => ({
  stats: {} as Record<string, unknown>,
  figures: null as FakeFigures | null,
  statsActive: [] as boolean[],
  uncounted: [] as Array<Record<string, unknown>>,
  basis: [] as unknown[],
  dialog: [] as Array<{ open: boolean; onClose: () => void }>,
}));

vi.mock('../../components/Atlas/tourActivity/useTourActivityStats', () => ({
  useTourActivityStats: (active: boolean) => {
    fake.statsActive.push(active);
    return fake.stats;
  },
}));

vi.mock('../../components/Atlas/tourActivity/tourHubFigures', () => ({
  tourHubFigures: () => fake.figures,
}));

vi.mock('../../components/Atlas/tourActivity/tourActivityReading', async () => {
  const { Footprints } = await import('lucide-react');
  return {
    useDistanceUnit: () => 'metric',
    typeLabel: (type: string) => `label-${type}`,
    typeIcon: () => Footprints,
    distanceReading: (x: FakeType) => (x.distanceKm.value === null ? null : { text: `${x.distanceKm.value} km` }),
  };
});

vi.mock('../../components/Atlas/tourActivity/tourActivityParts', () => ({
  ActivityFilters: () => <div>filters</div>,
  ActivityStatusLine: () => <div>status-line</div>,
  BasisBadges: (props: { byBasis: unknown }) => {
    fake.basis.push(props.byBasis);
    return <div>basis</div>;
  },
  UncountedBadges: (props: Record<string, unknown>) => {
    fake.uncounted.push(props);
    return <div>uncounted</div>;
  },
}));

vi.mock('../../components/Atlas/tourActivity/TourActivityStatsDialog', () => ({
  TourActivityStatsDialog: (props: { open: boolean; onClose: () => void }) => {
    fake.dialog.push(props);
    return props.open ? (
      <button type="button" onClick={props.onClose}>
        close-list
      </button>
    ) : null;
  },
}));

vi.mock('../../components/Tours/tourParts', () => ({
  InfoDot: (props: { label: string; description: string }) => <span>{`${props.label}|${props.description}`}</span>,
}));

const byBasis = { plan: 2, track: 1 };

function summary(count: number, done: unknown[] = []) {
  return {
    totals: { count, byBasis },
    types: [],
    done,
    upcoming: 4,
  };
}

function figures(over: Partial<FakeFigures> = {}): FakeFigures {
  return {
    hero: { value: '128.4', unit: 'km' },
    ascent: { text: '2,300 m' },
    descent: { text: '2,100 m' },
    types: [],
    maxKm: 100,
    uncounted: { unassigned: 1, undated: 2 },
    ...over,
  };
}

beforeEach(() => {
  fake.stats = { summary: null, data: null, type: 'all' };
  fake.figures = figures();
  fake.statsActive = [];
  fake.uncounted = [];
  fake.basis = [];
  fake.dialog = [];
});

describe('AtlasGlobeTours', () => {
  it('FE-ATLAS2-VIEWB-110: before the first read it shows the filters and the status line, reading live', () => {
    render(<AtlasGlobeTours s={viewState()} />);
    expect(screen.getByText('filters')).toBeInTheDocument();
    expect(screen.getByText('status-line')).toBeInTheDocument();
    expect(fake.statsActive.every(Boolean)).toBe(true);
    expect(fake.statsActive.length).toBeGreaterThan(0);
  });

  it('FE-ATLAS2-VIEWB-111: with no tours at all it says there are none yet', () => {
    fake.stats = { summary: summary(0), data: { entries: [] }, type: 'all' };
    render(<AtlasGlobeTours s={viewState()} />);
    expect(screen.getByText('tours.stats.empty')).toBeInTheDocument();
    expect(screen.queryByText('status-line')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-112: with tours but none in the filter it says none match', () => {
    fake.stats = { summary: summary(0), data: { entries: [{ place_id: 1 }] }, type: 'all' };
    render(<AtlasGlobeTours s={viewState()} />);
    expect(screen.getByText('tours.stats.none')).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-113: the headline is the distance with its unit, the tiles the count and the climbs', () => {
    fake.stats = { summary: summary(7), data: { entries: [] }, type: 'all' };
    render(<AtlasGlobeTours s={viewState()} />);
    expect(screen.getByText('128.4')).toBeInTheDocument();
    expect(screen.getByText('km')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByText('tours.mode.tours')).toBeInTheDocument();
    expect(screen.getByText('2,300 m')).toBeInTheDocument();
    expect(screen.getByText('2,100 m')).toBeInTheDocument();
    expect(screen.getByText('tours.stats.title|tours.stats.basisInfo')).toBeInTheDocument();
    expect(fake.basis.slice(-1)[0]).toBe(byBasis);
    expect(fake.uncounted.slice(-1)[0]).toEqual({ upcoming: 4, unassigned: 1, undated: 2 });
    // No type bars without types, and no list button without done tours.
    expect(screen.queryByText('atlas.globe.byType')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'tours.stats.showTours' })).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-114: a count-only headline has no unit and missing climbs read zero', () => {
    fake.stats = { summary: summary(3), data: null, type: 'all' };
    fake.figures = figures({ hero: { value: '3', unit: '' }, ascent: null, descent: null });
    render(<AtlasGlobeTours s={viewState()} />);
    expect(screen.getAllByText('0')).toHaveLength(2);
    expect(screen.queryByText('km')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-115: every type gets a bar scaled to the longest, at least a sliver', () => {
    fake.stats = { summary: summary(5), data: null, type: 'all' };
    fake.figures = figures({
      maxKm: 80,
      types: [
        { type: 'hiking', count: 3, distanceKm: { value: 80, known: 3, of: 3 } },
        { type: 'cycling', count: 1, distanceKm: { value: 20, known: 1, of: 1 } },
        { type: 'paddling', count: 1, distanceKm: { value: null, known: 0, of: 1 } },
      ],
    });
    const { container } = render(<AtlasGlobeTours s={viewState()} />);
    expect(screen.getByRole('heading', { name: 'atlas.globe.byType' })).toBeInTheDocument();
    expect(screen.getByText('label-hiking')).toBeInTheDocument();
    expect(screen.getByText('atlas.globe.tourCount[count=3]')).toBeInTheDocument();
    expect(screen.getByText('80 km')).toBeInTheDocument();
    expect(screen.getByText('20 km')).toBeInTheDocument();
    const bars = container.querySelectorAll<HTMLElement>('.h-2 > div');
    expect([...bars].map((b) => b.style.width)).toEqual(['100%', '25%', '4%']);
  });

  it('FE-ATLAS2-VIEWB-116: narrowed to one type it leaves the type bars out', () => {
    fake.stats = { summary: summary(5), data: null, type: 'hiking' };
    fake.figures = figures({ types: [{ type: 'hiking', count: 5, distanceKm: { value: 9, known: 5, of: 5 } }] });
    render(<AtlasGlobeTours s={viewState()} />);
    expect(screen.queryByText('atlas.globe.byType')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-117: with done tours the list opens in its dialog and closes again', () => {
    fake.stats = { summary: summary(2, [{ place_id: 1 }]), data: null, type: 'all' };
    render(<AtlasGlobeTours s={viewState()} />);
    expect(fake.dialog.slice(-1)[0]?.open).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'tours.stats.showTours' }));
    expect(fake.dialog.slice(-1)[0]?.open).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'close-list' }));
    expect(fake.dialog.slice(-1)[0]?.open).toBe(false);
  });
});
