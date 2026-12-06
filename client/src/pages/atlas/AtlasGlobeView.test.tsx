// FE-ATLAS2-VIEWA-120 to FE-ATLAS2-VIEWA-143: the desktop globe Atlas layout over a faked useAtlasGlobe,
// with the WebGL globe and the hub surfaces stubbed (each has its own tests).
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { buildAtlasData } from '../../../tests/helpers/atlas';
import { buildViewState } from '../../../tests/helpers/atlasViewState';
import type { GlobeEngine } from '../../components/AtlasGlobe/GlobeEngine';
import AtlasGlobeView from './AtlasGlobeView';
import { countryColor } from './atlasModel';
import type { AtlasGlobeState } from './useAtlasGlobe';

interface GlobeProps {
  dark: boolean;
  fetchJson: unknown;
  paint: unknown;
  paintKey: unknown;
  onHover: unknown;
  onSelect: unknown;
  onReady: unknown;
  labelFor: unknown;
  labelRegionsOf: unknown;
  onFrame: (e: GlobeEngine) => void;
  onError: (err: unknown) => void;
}

const view = vi.hoisted(() => ({
  state: null as unknown,
  stats: { countries: 3 } as unknown,
  hookArgs: [] as Array<{ globeRef: unknown; skyRef: unknown }>,
  globeProps: null as unknown,
  statsProp: null as unknown,
  skyLayout: vi.fn(),
  pinsLayout: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock('./useAtlasGlobe', () => ({
  useAtlasGlobe: (args: { globeRef: unknown; skyRef: unknown }) => {
    view.hookArgs.push(args);
    return view.state;
  },
}));
vi.mock('./useGlobeStats', () => ({ useGlobeStats: () => view.stats }));
vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useNavigate: () => view.navigate,
}));
vi.mock('../../components/AtlasGlobe/AtlasGlobe', () => ({
  default: (props: unknown) => {
    view.globeProps = props;
    return <div data-testid="globe" />;
  },
}));
vi.mock('../../components/AtlasGlobe/GlobeSky', async () => {
  const { useImperativeHandle } = await import('react');
  return {
    default: function GlobeSkyStub({ ref }: { ref?: import('react').Ref<{ layout: (e: unknown) => void }> }) {
      useImperativeHandle(ref, () => ({ layout: view.skyLayout }));
      return null;
    },
  };
});
vi.mock('../../components/AtlasGlobe/GlobePins', async () => {
  const { useImperativeHandle } = await import('react');
  return {
    default: function GlobePinsStub({ ref }: { ref?: import('react').Ref<{ layout: (e: unknown) => void }> }) {
      useImperativeHandle(ref, () => ({ layout: view.pinsLayout }));
      return null;
    },
  };
});
vi.mock('../../components/AtlasGlobe/GlobeStatsBar', () => ({
  default: ({ stats }: { stats: unknown }) => {
    view.statsProp = stats;
    return <div data-testid="stats-bar" />;
  },
}));
vi.mock('../../components/Layout/Navbar', () => ({ default: () => <nav data-testid="navbar" /> }));
vi.mock('./AtlasGlobeSearch', () => ({ default: () => <div data-testid="search" /> }));
vi.mock('./AtlasHubRail', () => ({ default: () => <div data-testid="hub-rail" /> }));
vi.mock('./AtlasGlobeTimeline', () => ({ default: () => <div data-testid="timeline" /> }));
vi.mock('./AtlasBadgeUnlock', () => ({ default: () => <div data-testid="badge-unlock" /> }));
vi.mock('./AtlasGlobePassport', () => ({ default: () => <div data-testid="passport" /> }));
vi.mock('./AtlasGlobeStatus', () => ({ default: () => <div data-testid="status" /> }));
vi.mock('./AtlasGlobeDialogs', () => ({
  GlobeCountryDialogs: ({ onOpenTrip }: { onOpenTrip: (id: number) => void }) => (
    <button type="button" onClick={() => onOpenTrip(42)}>
      open-trip
    </button>
  ),
  GlobeLayersDialog: ({ onClose }: { onClose: () => void }) => (
    <div data-testid="layers-dialog">
      <button type="button" onClick={onClose}>
        close-layers
      </button>
    </div>
  ),
}));

const MANIFEST = {
  countries: [
    { a2: 'FR', a3: 'FRA', name: 'France' },
    { a2: 'DE', a3: 'DEU', name: 'Germany' },
  ],
  attribution: ['Natural Earth', 'geoBoundaries'],
};

function mount(over: Record<string, unknown> = {}): AtlasGlobeState {
  const s = buildViewState({ manifest: MANIFEST, ...over });
  view.state = s;
  render(<AtlasGlobeView />);
  return s;
}

function globeProps(): GlobeProps {
  return view.globeProps as GlobeProps;
}

function engine(morphing: boolean): GlobeEngine {
  return { isMorphing: () => morphing } as unknown as GlobeEngine;
}

/** The hover chip: the one absolutely placed box at the pointer. */
function chip(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.atlas-globe .z-30.whitespace-nowrap.rounded-xl');
}

/** How jsdom writes a colour back, so a hex and its rgb() compare equal. */
function cssColor(c: string): string {
  const probe = document.createElement('span');
  probe.style.background = c;
  return probe.style.background;
}

beforeEach(() => {
  view.hookArgs = [];
  view.globeProps = null;
  view.skyLayout.mockClear();
  view.pinsLayout.mockClear();
  view.navigate.mockClear();
});

describe('AtlasGlobeView layout', () => {
  it('keeps the globe mounted through a rerender and restarts it for a new attempt', () => {
    view.state = buildViewState({ manifest: MANIFEST, globeAttempt: 0 });
    const { rerender } = render(<AtlasGlobeView />);
    const globe = screen.getByTestId('globe');

    view.state = buildViewState({ manifest: MANIFEST, globeAttempt: 0, dark: false });
    rerender(<AtlasGlobeView />);
    expect(screen.getByTestId('globe')).toBe(globe);

    view.state = buildViewState({ manifest: null, globeAttempt: 1 });
    rerender(<AtlasGlobeView />);
    expect(screen.getByTestId('globe')).not.toBe(globe);
  });

  it('FE-ATLAS2-VIEWA-120: hands the hook its refs and the globe the state it paints with', () => {
    const s = mount();
    expect(view.hookArgs[0]).toHaveProperty('globeRef');
    expect(view.hookArgs[0]).toHaveProperty('skyRef');
    const p = globeProps();
    expect(p.dark).toBe(true);
    expect(p.fetchJson).toBe(s.fetchJson);
    expect(p.paint).toBe(s.paint);
    expect(p.paintKey).toBe('k');
    expect(p.onHover).toBe(s.onHover);
    expect(p.onSelect).toBe(s.onSelect);
    expect(p.onReady).toBe(s.onReady);
    expect(p.labelFor).toBe(s.labelFor);
    expect(p.labelRegionsOf).toBe(s.labelRegionsOf);
    expect(view.statsProp).toBe(view.stats);
    for (const id of [
      'navbar',
      'globe',
      'stats-bar',
      'search',
      'hub-rail',
      'timeline',
      'badge-unlock',
      'passport',
      'status',
    ])
      expect(screen.getByTestId(id)).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-121: names the map data sources', () => {
    mount();
    expect(screen.getByText('Natural Earth')).toBeInTheDocument();
    expect(screen.getByText('geoBoundaries')).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-122: no manifest yet means no attribution', () => {
    mount({ manifest: null });
    expect(screen.queryByText('Natural Earth')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-123: a globe error is reported as text, an Error by its message', () => {
    const s = mount();
    globeProps().onError(new Error('WebGL lost'));
    globeProps().onError('no context');
    expect(s.setError).toHaveBeenNthCalledWith(1, 'WebGL lost');
    expect(s.setError).toHaveBeenNthCalledWith(2, 'no context');
  });

  it('FE-ATLAS2-VIEWA-124: every frame lays out sky and pins and marks the root while the globe moves', () => {
    mount();
    const root = document.querySelector<HTMLElement>('.atlas-globe') as HTMLElement;
    const moving = engine(true);
    globeProps().onFrame(moving);
    expect(view.skyLayout).toHaveBeenCalledWith(moving);
    expect(view.pinsLayout).toHaveBeenCalledWith(moving);
    expect(root.dataset.moving).toBe('1');
    globeProps().onFrame(moving);
    expect(root.dataset.moving).toBe('1');
    globeProps().onFrame(engine(false));
    expect(root.dataset.moving).toBe('0');
    expect(view.skyLayout).toHaveBeenCalledTimes(3);
  });

  it('FE-ATLAS2-VIEWA-125: the layers button opens and closes the layers dialog', () => {
    mount();
    const button = screen.getByTitle('atlas.globe.layers');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('layers-dialog')).not.toBeInTheDocument();
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('layers-dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByText('close-layers'));
    expect(screen.queryByTestId('layers-dialog')).not.toBeInTheDocument();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(screen.queryByTestId('layers-dialog')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-126: the zoom buttons zoom in and out', () => {
    const s = mount();
    fireEvent.click(screen.getByRole('button', { name: '+' }));
    fireEvent.click(screen.getByRole('button', { name: '-' }));
    expect(s.zoomIn).toHaveBeenCalledTimes(1);
    expect(s.zoomOut).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-VIEWA-127: opening a trip from a country dialog navigates to it', () => {
    mount();
    fireEvent.click(screen.getByText('open-trip'));
    expect(view.navigate).toHaveBeenCalledWith('/trips/42');
  });
});

describe('AtlasGlobeView hover chip', () => {
  it('FE-ATLAS2-VIEWA-128: nothing hovered shows no chip', () => {
    mount();
    expect(chip()).toBeNull();
  });

  it('FE-ATLAS2-VIEWA-129: a visited country names itself, its trips, places and years, at the pointer', () => {
    mount({ hover: { hit: { kind: 'country', index: 0, a2: 'FR' }, x: 120, y: 80 } });
    const c = chip() as HTMLElement;
    expect(c).toHaveTextContent('France');
    expect(c).toHaveTextContent('atlas.globe.visited');
    expect(c).toHaveTextContent('2 atlas.trips(count=2), 5 atlas.places(count=5)');
    expect(c).toHaveTextContent('2023 → 2024');
    expect(c.style.left).toBe('120px');
    expect(c.style.top).toBe('80px');
    expect(c.querySelector('img')).toHaveAttribute('alt', 'FR');
    const dot = c.querySelector<HTMLElement>('.rounded-full') as HTMLElement;
    expect(dot.style.background).toBe(cssColor(countryColor('FRA')));
  });

  it('FE-ATLAS2-VIEWA-130: first and last visit in one year show that year alone', () => {
    const data = buildAtlasData({
      countries: [
        {
          code: 'FR',
          tripCount: 1,
          placeCount: 0,
          firstVisit: '2023-03-01',
          lastVisit: '2023-09-01',
          status: 'visited',
        },
      ],
    });
    mount({ data, hover: { hit: { kind: 'country', index: 0, a2: 'FR' }, x: 0, y: 0 } });
    expect(chip()).toHaveTextContent('2023');
    expect(chip()).not.toHaveTextContent('→');
  });

  it('FE-ATLAS2-VIEWA-131: a first visit without a last one shows the first year', () => {
    const data = buildAtlasData({
      countries: [{ code: 'DE', tripCount: 0, placeCount: 2, firstVisit: '2021-01-01', lastVisit: null }],
    });
    mount({ data, hover: { hit: { kind: 'country', index: 1, a2: 'DE' }, x: 0, y: 0 } });
    const c = chip() as HTMLElement;
    expect(c).toHaveTextContent('Germany');
    // No status on the row reads as visited.
    expect(c).toHaveTextContent('atlas.globe.visited');
    expect(c).toHaveTextContent('0 atlas.trips(count=0), 2 atlas.places(count=2)');
    expect(c).toHaveTextContent('2021');
  });

  it('FE-ATLAS2-VIEWA-132: a planned country says planned in the planned colour; no counts mean no facts', () => {
    const data = buildAtlasData({
      countries: [{ code: 'FR', tripCount: 0, placeCount: 0, status: 'planned' }],
    });
    mount({ data, hover: { hit: { kind: 'country', index: 0, a2: 'FR' }, x: 0, y: 0 } });
    const c = chip() as HTMLElement;
    expect(c).toHaveTextContent('atlas.planned');
    expect(c).not.toHaveTextContent('atlas.trips');
    expect(c.querySelectorAll('.ag-muted')).toHaveLength(0);
    const dot = c.querySelector<HTMLElement>('.rounded-full') as HTMLElement;
    expect(dot.style.background).toBe(cssColor('#818cf8'));
  });

  it('FE-ATLAS2-VIEWA-133: a country not in the Atlas shows only its name', () => {
    mount({ hover: { hit: { kind: 'country', index: 1, a2: 'DE' }, x: 0, y: 0 } });
    const c = chip() as HTMLElement;
    expect(c).toHaveTextContent('Germany');
    expect(c).not.toHaveTextContent('atlas.globe.visited');
    expect(c).not.toHaveTextContent('atlas.planned');
  });

  it('FE-ATLAS2-VIEWA-134: a visited country outside the manifest falls back to the accent dot', () => {
    mount({ hover: { hit: { kind: 'country', index: 9, a2: 'FR' }, x: 0, y: 0 } });
    const dot = (chip() as HTMLElement).querySelector<HTMLElement>('.rounded-full') as HTMLElement;
    expect(dot.style.background).toBe('var(--ag-accent)');
  });

  it('FE-ATLAS2-VIEWA-135: water or a country without a code or name shows no chip', () => {
    mount({ hover: { hit: { kind: 'country', index: 0, a2: null }, x: 0, y: 0 } });
    expect(chip()).toBeNull();
  });

  it('FE-ATLAS2-VIEWA-136: a region names its country, its places and its status', () => {
    const regions = { DE: [{ code: 'DE-BY', name: 'Bayern', placeCount: 3, status: 'planned' }] };
    mount({ regions, hover: { hit: { kind: 'region', a2: 'DE', code: 'DE-BY', name: 'Bavaria' }, x: 0, y: 0 } });
    const c = chip() as HTMLElement;
    expect(c).toHaveTextContent('Bavaria');
    expect(c).toHaveTextContent('atlas.planned');
    expect(c).toHaveTextContent('Germany');
    expect(c).toHaveTextContent('3 atlas.places(count=3)');
    // Regions get no flag.
    expect(c.querySelector('img')).toBeNull();
  });

  it('FE-ATLAS2-VIEWA-137: a region row without status is visited; one without places or row shows just its country', () => {
    const regions = { DE: [{ code: 'DE-BY', name: 'Bayern', placeCount: 0 }] };
    mount({ regions, hover: { hit: { kind: 'region', a2: 'DE', code: 'DE-BY', name: 'Bavaria' }, x: 0, y: 0 } });
    const c = chip() as HTMLElement;
    expect(c).toHaveTextContent('atlas.globe.visited');
    expect(c).not.toHaveTextContent('atlas.places');
    const dot = c.querySelector<HTMLElement>('.rounded-full') as HTMLElement;
    expect(dot.style.background).toBe('var(--ag-accent)');
  });

  it('FE-ATLAS2-VIEWA-138: an unvisited region shows its name and country only', () => {
    mount({ hover: { hit: { kind: 'region', a2: 'DE', code: 'DE-BE', name: 'Berlin' }, x: 0, y: 0 } });
    const c = chip() as HTMLElement;
    expect(c).toHaveTextContent('Berlin');
    expect(c).toHaveTextContent('Germany');
    expect(c).not.toHaveTextContent('atlas.globe.visited');
  });

  it('FE-ATLAS2-VIEWA-139: a region without a name shows no chip', () => {
    mount({ hover: { hit: { kind: 'region', a2: 'DE', code: null, name: null }, x: 0, y: 0 } });
    expect(chip()).toBeNull();
  });
});

describe('AtlasGlobeView compare banner', () => {
  const ALICE = { username: 'alice', codes: ['FR', 'IT'] };
  const MINE = buildAtlasData({
    countries: [
      { code: 'FR', tripCount: 1, placeCount: 1, status: 'visited' },
      { code: 'DE', tripCount: 1, placeCount: 1 },
      { code: 'JP', tripCount: 1, placeCount: 0, status: 'planned' },
    ],
  });

  it('FE-ATLAS2-VIEWA-140: no comparison shows no banner', () => {
    mount();
    expect(screen.queryByText('atlas.globe.together')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-141: comparing counts the countries both, only they and only I visited', () => {
    mount({ data: MINE, compareWith: ALICE });
    expect(screen.getByText('A')).toBeInTheDocument();
    expect(screen.getByText('alice')).toBeInTheDocument();
    const count = (label: string) => screen.getByText(label).previousElementSibling?.textContent;
    expect(count('atlas.globe.together')).toBe('1');
    expect(count('atlas.globe.onlyThem(name=alice)')).toBe('1');
    // Planned countries are not mine to compare.
    expect(count('atlas.globe.onlyYou')).toBe('1');
  });

  it('FE-ATLAS2-VIEWA-142: the gaps switch flips and the close button stops comparing', () => {
    const s = mount({ data: MINE, compareWith: ALICE, gaps: false });
    const gaps = screen.getByRole('button', { name: 'atlas.globe.gaps' });
    expect(gaps).toHaveAttribute('data-on', '0');
    fireEvent.click(gaps);
    expect(s.setGaps).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(s.stopCompare).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-VIEWA-143: with gaps on the switch shows on and turns them off; no data counts nothing as mine', () => {
    const s = mount({ data: null, compareWith: ALICE, gaps: true });
    const gaps = screen.getByRole('button', { name: 'atlas.globe.gaps' });
    expect(gaps).toHaveAttribute('data-on', '1');
    fireEvent.click(gaps);
    expect(s.setGaps).toHaveBeenCalledWith(false);
    const count = (label: string) => screen.getByText(label).previousElementSibling?.textContent;
    expect(count('atlas.globe.together')).toBe('0');
    expect(count('atlas.globe.onlyThem(name=alice)')).toBe('2');
    expect(count('atlas.globe.onlyYou')).toBe('0');
  });
});
