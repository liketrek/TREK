import { useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildAtlasData } from '../../../../tests/helpers/atlas';
import { buildGlobeState } from '../../../../tests/helpers/atlasGlobeState';
import { act, fireEvent, render, screen } from '../../../../tests/helpers/render';
import { setSizeClass } from '../../../../tests/helpers/sizeClass';
import type { GlobeEngine } from '../../../components/AtlasGlobe/GlobeEngine';
import type { AtlasGlobeState } from '../../../pages/atlas/useAtlasGlobe';
import MAtlasGlobe from './MAtlasGlobe';

interface GlobeProps {
  fetchJson: unknown;
  dark: boolean;
  insetBottom: number;
  paintKey: unknown;
  onFrame: (e: GlobeEngine) => void;
  onError: (err: unknown) => void;
}

// jsdom has no WebGL: the globe, its sky and its pins are stand-ins that keep
// what they were handed, the overlays around them have their own tests.
const fake = vi.hoisted(() => ({
  state: null as unknown,
  hookArgs: [] as Array<Record<string, unknown>>,
  statsArg: null as unknown,
  globe: null as GlobeProps | null,
  skyLayout: [] as unknown[],
  pinsLayout: [] as unknown[],
  focus: [] as number[],
}));

vi.mock('../../../pages/atlas/useAtlasGlobe', () => ({
  useAtlasGlobe: (refs: Record<string, unknown>) => {
    fake.hookArgs.push(refs);
    return fake.state;
  },
}));
vi.mock('../../../pages/atlas/useGlobeStats', () => ({
  useGlobeStats: (s: unknown) => {
    fake.statsArg = s;
    return [{ key: 'countries', value: 1, label: 'Countries' }];
  },
}));
vi.mock('../../../components/AtlasGlobe/AtlasGlobe', () => ({
  default: (props: GlobeProps) => {
    fake.globe = props;
    return <div data-testid="globe" />;
  },
}));
vi.mock('../../../components/AtlasGlobe/GlobeSky', async () => {
  const { forwardRef, useImperativeHandle } = await import('react');
  return {
    default: forwardRef<unknown, { dark?: boolean }>(function Sky(_props, ref) {
      useImperativeHandle(ref, () => ({ layout: (e: unknown) => fake.skyLayout.push(e) }));
      return null;
    }),
  };
});
vi.mock('../../../components/AtlasGlobe/GlobePins', async () => {
  const { forwardRef, useImperativeHandle } = await import('react');
  return {
    default: forwardRef<unknown, { pins: unknown }>(function Pins(_props, ref) {
      useImperativeHandle(ref, () => ({ layout: (e: unknown) => fake.pinsLayout.push(e) }));
      return null;
    }),
  };
});
vi.mock('../../../pages/atlas/AtlasGlobeSearch', () => ({
  default: ({ focusSignal }: { focusSignal: number }) => {
    fake.focus.push(focusSignal);
    return <p>search:{focusSignal}</p>;
  },
}));
vi.mock('../../../pages/atlas/AtlasGlobeStatus', () => ({ default: () => null }));
vi.mock('../../../pages/atlas/AtlasGlobeTimeline', () => ({ default: () => null }));
vi.mock('../../../pages/atlas/AtlasBadgeUnlock', () => ({ default: () => null }));
vi.mock('./MAtlasCountrySheets', () => ({ default: () => null }));
vi.mock('./hub/MAtlasHub', () => ({ default: () => null }));
vi.mock('./MAtlasLayersSheet', () => ({
  default: ({ open, onClose }: { open: boolean; onClose: () => void }) =>
    open ? (
      <button type="button" onClick={onClose}>
        close layers
      </button>
    ) : null,
}));

function Where() {
  const l = useLocation();
  return <output data-testid="where">{`${l.pathname}${l.search}`}</output>;
}

function show(s: AtlasGlobeState, url = '/atlas') {
  fake.state = s;
  return render(
    <>
      <MAtlasGlobe />
      <Where />
    </>,
    { initialEntries: [url] }
  );
}

beforeEach(() => {
  fake.hookArgs = [];
  fake.globe = null;
  fake.skyLayout = [];
  fake.pinsLayout = [];
  fake.focus = [];
});

describe('MAtlasGlobe', () => {
  it('FE-ATLAS2-MOBILE-200: the phone globe reserves room for the Atlas progress card', () => {
    const s = buildGlobeState();
    show(s);
    expect(screen.getByTestId('globe')).toBeInTheDocument();
    const globe = fake.globe as GlobeProps;
    expect(globe.fetchJson).toBe(s.fetchJson);
    expect(globe.paintKey).toBe('k');
    expect(globe.dark).toBe(true);
    expect(globe.insetBottom).toBe(144);
    expect(Object.keys(fake.hookArgs[0] ?? {}).sort()).toEqual(['globeRef', 'skyRef']);
    expect(fake.statsArg).toBe(s);
    expect(screen.getByText('1 / 195')).toBeVisible();
    expect(screen.getByRole('button', { name: 'atlas.globe.hub' })).toHaveAccessibleDescription(
      /atlas.visitedCountries/
    );
  });

  it('keeps the statistics strip at wide widths', () => {
    setSizeClass('wide');
    show(buildGlobeState());
    expect(fake.globe?.insetBottom).toBe(170);
    expect(screen.getByRole('button', { name: '1 Countries' })).toBeVisible();
    expect(screen.queryByText('1 / 195')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-201: every frame lays out the sky and the pins on the engine', () => {
    show(buildGlobeState());
    const engine = { id: 'engine' } as unknown as GlobeEngine;
    act(() => (fake.globe as GlobeProps).onFrame(engine));
    expect(fake.skyLayout).toEqual([engine]);
    expect(fake.pinsLayout).toEqual([engine]);
  });

  it('FE-ATLAS2-MOBILE-202: a globe error is kept as its message, whatever was thrown', () => {
    const s = buildGlobeState();
    show(s);
    const globe = fake.globe as GlobeProps;
    globe.onError(new Error('no webgl'));
    expect(s.setError).toHaveBeenLastCalledWith('no webgl');
    globe.onError('lost context');
    expect(s.setError).toHaveBeenLastCalledWith('lost context');
  });

  it('FE-ATLAS2-MOBILE-203: the Atlas progress opens the hub on its last tab', () => {
    const s = buildGlobeState({ passportTab: 'badges' });
    const { unmount } = show(s);
    const hub = screen.getByRole('button', { name: 'atlas.globe.hub' });
    expect(hub).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(hub);
    expect(s.openPassport).toHaveBeenCalledWith('badges');
    unmount();
    show(buildGlobeState({ passportOpen: true }));
    expect(screen.getByRole('button', { name: 'atlas.globe.hub' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('FE-ATLAS2-MOBILE-204: the layers button opens the layers sheet, which closes again', () => {
    show(buildGlobeState());
    const layers = screen.getByRole('button', { name: 'atlas.globe.layers' });
    expect(screen.queryByText('close layers')).toBeNull();
    fireEvent.click(layers);
    expect(layers.className).toContain('bg-accent');
    fireEvent.click(screen.getByText('close layers'));
    expect(screen.queryByText('close layers')).toBeNull();
    expect(layers.className).not.toContain('bg-accent');
  });

  it('FE-ATLAS2-MOBILE-205: ?search=1 from the dock is taken off the address and focuses the search', () => {
    show(buildGlobeState(), '/atlas?search=1&year=2024');
    expect(screen.getByText('search:1')).toBeInTheDocument();
    expect(screen.getByTestId('where').textContent).toBe('/atlas?year=2024');
  });

  it('FE-ATLAS2-MOBILE-206: without the hand-over the search is left alone', () => {
    show(buildGlobeState(), '/atlas?year=2024');
    expect(screen.getByText('search:0')).toBeInTheDocument();
    expect(fake.focus.every((n) => n === 0)).toBe(true);
    expect(screen.getByTestId('where').textContent).toBe('/atlas?year=2024');
  });

  it('FE-ATLAS2-MOBILE-207: no comparison, no compare bar', () => {
    show(buildGlobeState());
    expect(screen.queryByText(/atlas\.globe\.compareWith/)).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-208: comparing counts the countries shared, theirs alone and mine alone', () => {
    const data = buildAtlasData({
      countries: [
        { code: 'FR', tripCount: 1, placeCount: 1, status: 'visited' },
        { code: 'DE', tripCount: 1, placeCount: 1 },
        { code: 'IT', tripCount: 1, placeCount: 0, status: 'planned' },
      ],
    });
    const s = buildGlobeState({ data, compareWith: { username: 'ann', codes: ['FR', 'JP', 'IT'] } });
    show(s);
    expect(screen.getByText('atlas.globe.compareWith:ann')).toBeInTheDocument();
    const count = (label: string) => screen.getByText(label).parentElement?.querySelector('b')?.textContent;
    expect(count('atlas.globe.together')).toBe('1');
    expect(count('atlas.globe.onlyThem:ann')).toBe('2');
    expect(count('atlas.globe.onlyYou')).toBe('1');
  });

  it('FE-ATLAS2-MOBILE-209: the gaps switch flips and the close button ends the comparison', () => {
    const s = buildGlobeState({ compareWith: { username: 'ann', codes: [] }, gaps: true, data: null });
    show(s);
    const gaps = screen.getByRole('button', { name: 'atlas.globe.gaps' });
    expect(gaps).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(gaps);
    expect(s.setGaps).toHaveBeenCalledWith(false);
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
    expect(s.stopCompare).toHaveBeenCalledOnce();
    expect(screen.getByText('atlas.globe.together').parentElement?.querySelector('b')?.textContent).toBe('0');
  });
});
