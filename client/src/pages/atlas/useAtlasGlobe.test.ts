// FE-ATLAS2-HOOK-001 to FE-ATLAS2-HOOK-076: the state behind the globe Atlas (useAtlasGlobe),
// driven through renderHook with the repos mocked and a hand-written fake of the globe engine.
import { act, renderHook, waitFor } from '@testing-library/react';
import { computeBadges, continentForCountry } from '@trek/shared';
import type { RefObject } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildAtlasData, buildBucketItem } from '../../../tests/helpers/atlas';
import { resetAllStores, seedInstanceAddons, seedStore } from '../../../tests/helpers/store';
import type { AtlasGlobeHandle } from '../../components/AtlasGlobe/AtlasGlobe';
import type { AtlasMeshManifest, GlobeEngine, GlobeHit, RegionIndex } from '../../components/AtlasGlobe/GlobeEngine';
import type { ArcLayer } from '../../components/AtlasGlobe/GlobeRenderer';
import type { GlobeSkyHandle } from '../../components/AtlasGlobe/GlobeSky';
import { GeoOnceError, getCurrentPositionOnce, type GeoPosition } from '../../hooks/useGeolocation';
import { isNativeApp } from '../../native/platform';
import { atlasBucketRepo } from '../../repo/atlasBucketRepo';
import { atlasPluginLayersRepo, type PluginAtlasLayer } from '../../repo/atlasPluginLayersRepo';
import { atlasRepo, type AtlasFlights, type AtlasRegionRow } from '../../repo/atlasRepo';
import { useAuthStore } from '../../store/authStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useServerPing } from '../../sync/useServerPing';
import { PLUGIN_TONES, paintGlobe, type GlobePaintInput } from './atlasGlobePaint';
import type { AtlasData, BucketItem } from './atlasModel';
import { useAtlasGlobe } from './useAtlasGlobe';

vi.mock('../../repo/atlasRepo', () => ({
  atlasRepo: {
    stats: vi.fn(),
    regions: vi.fn(),
    bucketList: vi.fn(),
    flights: vi.fn(),
    meshBase: vi.fn(),
    mesh: vi.fn(),
    countryDetail: vi.fn(),
    markCountry: vi.fn(),
    unmarkCountry: vi.fn(),
    people: vi.fn(),
    addBucketItem: vi.fn(),
    deleteBucketItem: vi.fn(),
  },
}));
vi.mock('../../repo/atlasPluginLayersRepo', () => ({ atlasPluginLayersRepo: { layers: vi.fn() } }));
vi.mock('../../repo/atlasBucketRepo', () => ({
  atlasBucketRepo: { searchPlaces: vi.fn(), locate: vi.fn(), clearVisit: vi.fn() },
}));
vi.mock('../../hooks/useGeolocation', { spy: true });
vi.mock('../../native/platform', { spy: true });
vi.mock('../../sync/useServerPing', () => ({ useServerPing: vi.fn() }));
// One toast object for the life of the test, as the real hook keeps one per component.
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
vi.mock('../../components/shared/Toast', () => ({ useToast: () => toast }));
vi.mock('./atlasGlobePaint', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./atlasGlobePaint')>()),
  paintGlobe: vi.fn(),
}));

// ---- fixtures

const MANIFEST: AtlasMeshManifest = {
  version: 1,
  lods: ['l0'],
  regionLods: ['r0'],
  world: {},
  countries: [
    { a2: 'FR', a3: 'FRA', name: 'France', anchor: [2, 46], bbox: [-5, 41, 9, 51], area: 1 },
    { a2: 'DE', a3: 'DEU', name: 'Germany', anchor: [10, 51], bbox: [5, 47, 15, 55], area: 1 },
    { a2: 'JP', a3: 'JPN', name: 'Japan', anchor: [138, 36], bbox: [129, 31, 146, 45], area: 1 },
    { a2: 'VA', a3: 'VAT', name: 'Vatican City', anchor: null, bbox: [12.4, 41.9, 12.5, 41.91], area: 0 },
    { a2: 'NL', a3: 'NLD', name: 'Netherlands', anchor: [5, 52], bbox: [3, 50, 7, 54], area: 1 },
    { a2: 'ES', a3: 'ESP', name: 'Spain', anchor: [-4, 40], bbox: [-9, 36, 3, 44], area: 1 },
    { a2: null, a3: 'XKX', name: 'Nowhere', anchor: null, bbox: [], area: 0 },
  ],
  regions: { FR: { bbox: [], counted: 13, total: 13, index: 'fr.json' } },
  regionSearch: 'regions.json',
  attribution: [],
};

const DATA: AtlasData = buildAtlasData({
  countries: [
    { code: 'FR', tripCount: 2, placeCount: 5, firstVisit: '2019-05-01', lastVisit: '2024-06-01', status: 'visited' },
    { code: 'ES', tripCount: 0, placeCount: 0, firstVisit: null, status: 'visited' },
    { code: 'DE', tripCount: 1, placeCount: 0, status: 'planned' },
  ],
});

const REGIONS: Record<string, AtlasRegionRow[]> = {
  FR: [
    { code: 'FR-IDF', name: 'Île-de-France', placeCount: 2 },
    { code: 'FR-BRE', name: 'Bretagne', placeCount: 0, status: 'planned' },
  ],
};

const NO_FLIGHTS: AtlasFlights = {
  routes: [],
  airports: [],
  totals: { flights: 0, km: 0, airports: 0, longestKm: 0 },
};

function airport(code: string, lng: number, lat: number) {
  return { code, name: code, lat, lng };
}

function route(a: ReturnType<typeof airport>, b: ReturnType<typeof airport>, count: number) {
  return { a, b, count, km: 1000, firstDate: null, lastDate: null };
}

type RegionRowTuple = [string, string | null, string | null, string | null, number, number];

function person(id: number, username: string, countries: number, continents: number, codes: string[] = []) {
  return { id, username, avatar_url: null, countries, continents, regions: 0, flightKm: 0, codes, badges: [] };
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (err: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// ---- the fake engine and the mount

function fakeEngine() {
  return {
    manifest: MANIFEST as AtlasMeshManifest | null,
    zoom: 2,
    regionIndex: new Map<string, RegionIndex>(),
    setArcs: vi.fn<(layers: ArcLayer[]) => void>(),
    prefetchRegions: vi.fn<(codes: string[]) => void>(),
    setSelected: vi.fn<(id: number, hover: number | null) => void>(),
    centerInitiallyOnCountry: vi.fn<(a2: string) => void>(),
    flyTo: vi.fn<(lon: number, lat: number, zoom: number) => void>(),
    flyToBox: vi.fn<(bbox: number[], minZoom: number, maxZoom: number) => void>(),
    loadRegionIndex: vi.fn<(a2: string) => Promise<RegionIndex | null>>(() => Promise.resolve(null)),
    idOf: vi.fn<(hit: GlobeHit) => number>(() => 600),
    startInk: vi.fn<(id: number, lon: number, lat: number) => void>(),
    zoomBy: vi.fn<(factor: number) => void>(),
    setPinnedRegions: vi.fn<(a2s: readonly string[]) => void>(),
  };
}

function mount(reactStrictMode = false) {
  const engine = fakeEngine();
  const sky = { layout: vi.fn<(e: GlobeEngine) => void>(), shootingStar: vi.fn<() => void>() };
  const globeRef: RefObject<AtlasGlobeHandle | null> = { current: { engine: engine as unknown as GlobeEngine } };
  const skyRef: RefObject<GlobeSkyHandle | null> = { current: sky };
  const view = renderHook(() => useAtlasGlobe({ globeRef, skyRef }), { reactStrictMode });
  return { ...view, engine, sky, globeRef, asEngine: engine as unknown as GlobeEngine };
}

async function mountLoaded() {
  const view = mount();
  await waitFor(() => expect(view.result.current.data).not.toBeNull());
  return view;
}

async function mountReady() {
  const view = await mountLoaded();
  act(() => view.result.current.onReady(MANIFEST));
  return view;
}

/** The reload useAtlasGlobe handed to useServerPing on its last render. */
function serverPing(): () => Promise<void> {
  const cb = vi.mocked(useServerPing).mock.lastCall?.[2];
  if (!cb) throw new Error('useServerPing was not called');
  return cb;
}

/** What the last paint handed to paintGlobe. */
function lastPaintInput(view: ReturnType<typeof mount>): GlobePaintInput {
  vi.mocked(paintGlobe).mockClear();
  view.result.current.paint(view.asEngine);
  const input = vi.mocked(paintGlobe).mock.lastCall?.[1];
  if (!input) throw new Error('paintGlobe was not called');
  return input;
}

beforeEach(() => {
  resetAllStores();
  vi.mocked(atlasRepo.stats).mockResolvedValue(DATA);
  vi.mocked(atlasRepo.regions).mockResolvedValue(REGIONS);
  vi.mocked(atlasRepo.bucketList).mockResolvedValue([]);
  vi.mocked(atlasRepo.flights).mockResolvedValue(NO_FLIGHTS);
  vi.mocked(atlasRepo.mesh).mockResolvedValue([]);
  vi.mocked(atlasRepo.countryDetail).mockResolvedValue({ places: [], trips: [{ id: 1, title: 'Paris' }] });
  vi.mocked(atlasRepo.markCountry).mockResolvedValue(undefined);
  vi.mocked(atlasRepo.unmarkCountry).mockResolvedValue(undefined);
  vi.mocked(atlasRepo.people).mockResolvedValue([]);
  vi.mocked(atlasRepo.deleteBucketItem).mockResolvedValue(undefined);
  vi.mocked(atlasPluginLayersRepo.layers).mockResolvedValue([]);
  vi.mocked(atlasBucketRepo.searchPlaces).mockResolvedValue([]);
  vi.mocked(atlasBucketRepo.locate).mockResolvedValue({ country_code: null, region_code: null, region_name: null });
  vi.mocked(getCurrentPositionOnce).mockRejectedValue(new GeoOnceError('unsupported'));
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('useAtlasGlobe: initial location', () => {
  const position: GeoPosition = { lat: 35.68, lng: 139.69, accuracy: 50, heading: null, speed: null, timestamp: 0 };
  const originalPermissions = Object.getOwnPropertyDescriptor(navigator, 'permissions');
  const queryPermission = vi.fn<(descriptor: PermissionDescriptor) => Promise<Pick<PermissionStatus, 'state'>>>();

  beforeEach(() => {
    vi.mocked(isNativeApp).mockReturnValue(false);
    queryPermission.mockResolvedValue({ state: 'granted' });
    Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: queryPermission } });
  });

  afterEach(() => {
    vi.mocked(isNativeApp).mockRestore();
    if (originalPermissions) Object.defineProperty(navigator, 'permissions', originalPermissions);
    else Reflect.deleteProperty(navigator, 'permissions');
  });

  it('reads the position once in StrictMode when permission was already granted and centers an empty Atlas', async () => {
    vi.mocked(atlasRepo.stats).mockResolvedValue(buildAtlasData({ countries: [] }));
    vi.mocked(getCurrentPositionOnce).mockResolvedValue(position);
    vi.mocked(atlasBucketRepo.locate).mockResolvedValue({ country_code: 'JP', region_code: null, region_name: null });
    const { result, engine } = mount(true);

    await waitFor(() => expect(result.current.data?.countries).toEqual([]));
    expect(queryPermission).toHaveBeenCalledWith({ name: 'geolocation' });
    expect(getCurrentPositionOnce).toHaveBeenCalledTimes(1);
    expect(atlasBucketRepo.locate).toHaveBeenCalledExactlyOnceWith(position.lat, position.lng, expect.any(AbortSignal));
    expect(engine.centerInitiallyOnCountry).not.toHaveBeenCalled();

    act(() => result.current.onReady(MANIFEST));
    expect(engine.centerInitiallyOnCountry).toHaveBeenCalledExactlyOnceWith('JP');
    expect(engine.setSelected).not.toHaveBeenCalled();
  });

  it.each(['prompt', 'denied'] as const)('skips location when permission is %s', async (state) => {
    queryPermission.mockResolvedValue({ state });
    const { engine } = await mountReady();

    expect(queryPermission).toHaveBeenCalledOnce();
    expect(getCurrentPositionOnce).not.toHaveBeenCalled();
    expect(atlasBucketRepo.locate).not.toHaveBeenCalled();
    expect(engine.centerInitiallyOnCountry).not.toHaveBeenCalled();
  });

  it('skips location when the permission query fails', async () => {
    queryPermission.mockRejectedValue(new TypeError('Unsupported permission'));
    const { engine } = await mountReady();

    expect(getCurrentPositionOnce).not.toHaveBeenCalled();
    expect(atlasBucketRepo.locate).not.toHaveBeenCalled();
    expect(engine.centerInitiallyOnCountry).not.toHaveBeenCalled();
  });

  it('skips location when the browser lacks the Permissions API', async () => {
    Object.defineProperty(navigator, 'permissions', { configurable: true, value: undefined });
    await mountReady();

    expect(getCurrentPositionOnce).not.toHaveBeenCalled();
    expect(atlasBucketRepo.locate).not.toHaveBeenCalled();
  });

  it('skips the native location bridge even when the webview reports granted permission', async () => {
    vi.mocked(isNativeApp).mockReturnValue(true);
    await mountReady();

    expect(queryPermission).not.toHaveBeenCalled();
    expect(getCurrentPositionOnce).not.toHaveBeenCalled();
    expect(atlasBucketRepo.locate).not.toHaveBeenCalled();
  });

  it('discards a permission result that arrives after leaving Atlas', async () => {
    const pending = deferred<Pick<PermissionStatus, 'state'>>();
    queryPermission.mockReturnValue(pending.promise);
    const { unmount } = await mountReady();
    unmount();

    await act(async () => pending.resolve({ state: 'granted' }));
    expect(getCurrentPositionOnce).not.toHaveBeenCalled();
  });

  it('discards a position that arrives after leaving Atlas', async () => {
    const pending = deferred<GeoPosition>();
    vi.mocked(getCurrentPositionOnce).mockReturnValue(pending.promise);
    const { unmount } = await mountReady();
    unmount();

    await act(async () => pending.resolve(position));
    expect(atlasBucketRepo.locate).not.toHaveBeenCalled();
  });
});

describe('useAtlasGlobe: loading', () => {
  it('FE-ATLAS2-HOOK-001: the first read fills data, regions, wishlist and flights', async () => {
    const bucket = [buildBucketItem({ id: 4, name: 'Kyoto' })];
    vi.mocked(atlasRepo.bucketList).mockResolvedValue(bucket);
    const { result } = await mountLoaded();
    expect(result.current.data).toEqual(DATA);
    expect(result.current.regions).toEqual(REGIONS);
    expect(result.current.bucket).toEqual(bucket);
    expect(result.current.flights).toEqual(NO_FLIGHTS);
    expect(result.current.error).toBeNull();
    expect(atlasRepo.stats).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-HOOK-002: the totals count visited countries, continents, regions and the first year', async () => {
    const { result } = await mountLoaded();
    const totals = result.current.totals;
    expect(totals.countries).toBe(2);
    expect(totals.continents).toBe(1);
    expect(totals.regions).toBe(1);
    expect(totals.regionCountries).toBe(1);
    expect(totals.trips).toBe(DATA.stats.totalTrips);
    expect(totals.places).toBe(DATA.stats.totalPlaces);
    expect(totals.days).toBe(DATA.stats.totalDays);
    expect(totals.firstYear).toBe(2019);
    expect([...totals.perYear.entries()]).toEqual([[2019, 1]]);
  });

  it('FE-ATLAS2-HOOK-003: before anything is read the totals are zero and there is no first year', () => {
    vi.mocked(atlasRepo.stats).mockReturnValue(new Promise(() => undefined));
    const { result } = mount();
    expect(result.current.data).toBeNull();
    expect(result.current.totals.countries).toBe(0);
    expect(result.current.totals.trips).toBe(0);
    expect(result.current.totals.firstYear).toBeNull();
  });

  it('FE-ATLAS2-HOOK-004: a failing flights read leaves flights empty and the Atlas still loads', async () => {
    vi.mocked(atlasRepo.flights).mockRejectedValue(new Error('flights down'));
    const { result } = await mountLoaded();
    expect(result.current.flights).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it('FE-ATLAS2-HOOK-005: a failed first read is tried again after 1 s and 2 s before it counts', async () => {
    vi.useFakeTimers();
    vi.mocked(atlasRepo.stats)
      .mockRejectedValueOnce(new Error('restart'))
      .mockRejectedValueOnce(new Error('restart'))
      .mockResolvedValue(DATA);
    const { result } = mount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(atlasRepo.stats).toHaveBeenCalledTimes(1);
    expect(result.current.data).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(atlasRepo.stats).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1999);
    });
    expect(atlasRepo.stats).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(atlasRepo.stats).toHaveBeenCalledTimes(3);
    expect(result.current.data).toEqual(DATA);
    expect(result.current.error).toBeNull();
  });

  it('FE-ATLAS2-HOOK-006: after five retries the error shows, and the retry button reads again', async () => {
    vi.useFakeTimers();
    vi.mocked(atlasRepo.stats).mockRejectedValue(new Error('server gone'));
    const { result } = mount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000 + 2000 + 4000 + 8000 + 15_999);
    });
    expect(atlasRepo.stats).toHaveBeenCalledTimes(5);
    expect(result.current.error).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(atlasRepo.stats).toHaveBeenCalledTimes(6);
    expect(result.current.error).toBe('server gone');

    vi.mocked(atlasRepo.stats).mockResolvedValue(DATA);
    await act(async () => {
      result.current.retryLoad();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(atlasRepo.stats).toHaveBeenCalledTimes(7);
    expect(result.current.error).toBeNull();
    expect(result.current.data).toEqual(DATA);
  });

  it('keeps a failed globe visible after data arrives and starts another attempt on retry', async () => {
    const { result } = mount();
    const oldAttempt = result.current.globeAttempt;
    await act(async () => {
      result.current.setError('mesh unavailable');
    });
    expect(result.current.data).toEqual(DATA);
    expect(result.current.error).toBe('mesh unavailable');

    await act(async () => result.current.retryLoad());
    expect(result.current.globeAttempt).toBe(oldAttempt + 1);
    expect(result.current.error).toBeNull();
    expect(result.current.manifest).toBeNull();
  });

  it('FE-ATLAS2-HOOK-007: an error without a message falls back to the translated common error', async () => {
    vi.useFakeTimers();
    vi.mocked(atlasRepo.stats).mockRejectedValue('nope');
    const { result } = mount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(31_000);
    });
    expect(result.current.error).toBe('common.error');
  });

  it('FE-ATLAS2-HOOK-008: unmounting stops the pending retry', async () => {
    vi.useFakeTimers();
    vi.mocked(atlasRepo.stats).mockRejectedValue(new Error('down'));
    const { unmount } = mount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    unmount();
    await vi.advanceTimersByTimeAsync(5000);
    expect(atlasRepo.stats).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-HOOK-009: an atlas:changed ping reads the Atlas again and clears a data error', async () => {
    vi.useFakeTimers();
    vi.mocked(atlasRepo.stats).mockRejectedValue(new Error('stale'));
    const { result } = mount();
    await act(async () => vi.advanceTimersByTimeAsync(31_000));
    expect(result.current.error).toBe('stale');
    expect(vi.mocked(useServerPing).mock.lastCall?.slice(0, 2)).toEqual(['atlas:changed', true]);
    const next = buildAtlasData({ countries: [{ code: 'JP', tripCount: 1, placeCount: 1, status: 'visited' }] });
    vi.mocked(atlasRepo.stats).mockResolvedValue(next);
    await act(async () => {
      await serverPing()();
    });
    expect(result.current.error).toBeNull();
    expect(result.current.data).toEqual(next);
    expect(atlasRepo.stats).toHaveBeenCalledTimes(7);
  });

  it('FE-ATLAS2-HOOK-010: fetchJson reads the globe geometry through the repo', async () => {
    vi.mocked(atlasRepo.mesh).mockResolvedValue({ ok: 1 });
    const { result } = await mountLoaded();
    await expect(result.current.fetchJson('world/l0.json')).resolves.toEqual({ ok: 1 });
    expect(atlasRepo.mesh).toHaveBeenCalledWith('world/l0.json');
  });
});

describe('useAtlasGlobe: the newly visited country', () => {
  it('FE-ATLAS2-HOOK-011: the first answer is no news; a country turned visited later inks and fires a star', async () => {
    const view = await mountLoaded();
    expect(view.engine.startInk).not.toHaveBeenCalled();
    expect(view.sky.shootingStar).not.toHaveBeenCalled();

    const next = buildAtlasData({
      countries: [...DATA.countries, { code: 'JP', tripCount: 0, placeCount: 0, status: 'visited' }],
    });
    vi.mocked(atlasRepo.stats).mockResolvedValue(next);
    await act(async () => {
      await serverPing()();
    });
    expect(view.engine.startInk).toHaveBeenCalledTimes(1);
    expect(view.engine.startInk).toHaveBeenCalledWith(2, 138, 36);
    expect(view.sky.shootingStar).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-HOOK-012: a new country without an anchor gets the star but no ink', async () => {
    const view = await mountLoaded();
    act(() =>
      view.result.current.setData(
        buildAtlasData({
          countries: [...DATA.countries, { code: 'VA', tripCount: 1, placeCount: 1, status: 'visited' }],
        })
      )
    );
    expect(view.engine.startInk).not.toHaveBeenCalled();
    expect(view.sky.shootingStar).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-HOOK-013: without an engine the news is remembered but nothing is drawn', async () => {
    const view = await mountLoaded();
    view.globeRef.current = null;
    act(() =>
      view.result.current.setData(
        buildAtlasData({
          countries: [...DATA.countries, { code: 'JP', tripCount: 1, placeCount: 1, status: 'visited' }],
        })
      )
    );
    expect(view.sky.shootingStar).not.toHaveBeenCalled();
  });

  it('FE-ATLAS2-HOOK-014: a country that only turned planned is not news', async () => {
    const view = await mountLoaded();
    act(() =>
      view.result.current.setData(
        buildAtlasData({
          countries: [...DATA.countries, { code: 'JP', tripCount: 1, placeCount: 1, status: 'planned' }],
        })
      )
    );
    expect(view.sky.shootingStar).not.toHaveBeenCalled();
  });
});

describe('useAtlasGlobe: the globe engine', () => {
  it('FE-ATLAS2-HOOK-015: once the globe is ready it prefetches visited, then planned, then wished regions', async () => {
    vi.mocked(atlasRepo.bucketList).mockResolvedValue([
      buildBucketItem({ id: 1, country_code: 'JP' }),
      buildBucketItem({ id: 2, country_code: null }),
      buildBucketItem({ id: 3, country_code: 'XYZ' }),
    ]);
    const view = await mountLoaded();
    expect(view.engine.prefetchRegions).not.toHaveBeenCalled();
    act(() => view.result.current.onReady(MANIFEST));
    expect(view.result.current.manifest).toBe(MANIFEST);
    expect(view.engine.prefetchRegions).toHaveBeenLastCalledWith(['FR', 'ES', 'DE', 'JP']);
  });

  it('FE-ATLAS2-HOOK-016: flight arcs are drawn only with flights switched on, thicker for busy routes', async () => {
    const fra = airport('FRA', 8.6, 50);
    const hnd = airport('HND', 139.8, 35.5);
    const jfk = airport('JFK', -73.8, 40.6);
    vi.mocked(atlasRepo.flights).mockResolvedValue({
      routes: [route(fra, hnd, 1), route(fra, jfk, 8), route(hnd, jfk, 3)],
      airports: [],
      totals: { flights: 12, km: 40_000, airports: 3, longestKm: 12_000 },
    });
    const view = await mountLoaded();
    expect(view.engine.setArcs).not.toHaveBeenCalled();
    act(() => view.result.current.onReady(MANIFEST));
    expect(view.engine.setArcs).toHaveBeenLastCalledWith([]);

    act(() => view.result.current.setShowFlights(true));
    const layers = view.engine.setArcs.mock.lastCall?.[0] ?? [];
    expect(layers).toHaveLength(3);
    expect(layers.map((l) => l.width)).toEqual([
      expect.closeTo(1.6, 5),
      expect.closeTo(3.7, 5),
      expect.closeTo(2.3, 5),
    ]);
    for (const layer of layers) expect(layer.count).toBeGreaterThan(0);
  });

  it('FE-ATLAS2-HOOK-017: routes flown equally often share one layer', async () => {
    const a = airport('A', 0, 0);
    const b = airport('B', 10, 10);
    const c = airport('C', 20, 20);
    vi.mocked(atlasRepo.flights).mockResolvedValue({
      routes: [route(a, b, 2), route(b, c, 3)],
      airports: [],
      totals: { flights: 5, km: 1000, airports: 3, longestKm: 500 },
    });
    const view = await mountReady();
    act(() => view.result.current.setShowFlights(true));
    expect(view.engine.setArcs.mock.lastCall?.[0]).toHaveLength(1);
  });

  it('FE-ATLAS2-HOOK-018: paint hands paintGlobe the data and every switch', async () => {
    const view = await mountLoaded();
    const first = lastPaintInput(view);
    expect(first).toMatchObject({
      data: DATA,
      regions: REGIONS,
      bucket: [],
      showPlanned: false,
      colorMode: 'country',
      year: null,
      compare: null,
      gaps: false,
    });
    const keyBefore = view.result.current.paintKey;
    act(() => {
      view.result.current.setColorMode('year');
      view.result.current.setYear(2020);
    });
    expect(lastPaintInput(view)).toMatchObject({ colorMode: 'year', year: 2020 });
    expect(view.result.current.paintKey).not.toBe(keyBefore);
  });

  it('FE-ATLAS2-HOOK-019: labels come from the localised country names, region labels for known countries', async () => {
    const view = await mountLoaded();
    const r = view.result.current;
    expect(r.labelFor('FR')).toBe('France');
    expect(r.labelFor('')).toBeNull();
    expect(r.labelRegionsOf('FR')).toBe(true);
    expect(r.labelRegionsOf('JP')).toBe(false);
    act(() => view.result.current.setRegions({ IT: [{ code: 'IT-21', name: 'Piemonte', placeCount: 0 }] }));
    expect(view.result.current.labelRegionsOf('IT')).toBe(true);
    act(() => view.result.current.setSelection({ kind: 'country', a2: 'JP', index: 2 }));
    expect(view.result.current.labelRegionsOf('JP')).toBe(true);
  });

  it('FE-ATLAS2-HOOK-020: hovering keeps the hit with its position, and leaving clears it', async () => {
    const { result } = await mountLoaded();
    const hit: GlobeHit = { kind: 'country', index: 0, a2: 'FR' };
    act(() => result.current.onHover(hit, 10, 20));
    expect(result.current.hover).toEqual({ hit, x: 10, y: 20 });
    act(() => result.current.onHover(null, 0, 0));
    expect(result.current.hover).toBeNull();
  });

  it('FE-ATLAS2-HOOK-021: zoom buttons and flyToPoint drive the engine; flyToPoint closes the hub', async () => {
    const view = await mountLoaded();
    act(() => view.result.current.openPassport('overview'));
    view.result.current.zoomIn();
    view.result.current.zoomOut();
    expect(view.engine.zoomBy).toHaveBeenNthCalledWith(1, 1.6);
    expect(view.engine.zoomBy).toHaveBeenNthCalledWith(2, 1 / 1.6);
    act(() => view.result.current.flyToPoint(12, 34));
    expect(view.engine.flyTo).toHaveBeenLastCalledWith(12, 34, 6);
    expect(view.result.current.passportOpen).toBe(false);
  });

  it('FE-ATLAS2-HOOK-022: without an engine the zoom and fly calls do nothing', async () => {
    const view = await mountLoaded();
    view.globeRef.current = null;
    expect(view.result.current.zoomIn()).toBeUndefined();
    act(() => view.result.current.flyToPoint(1, 2));
    expect(view.engine.zoomBy).not.toHaveBeenCalled();
    expect(view.engine.flyTo).not.toHaveBeenCalled();
  });
});

describe('useAtlasGlobe: selection and dialogs', () => {
  it('FE-ATLAS2-HOOK-023: selectCountry selects, flies to the anchor and loads the region index', async () => {
    const view = await mountLoaded();
    act(() => view.result.current.selectCountry('DE'));
    expect(view.result.current.selection).toEqual({ kind: 'country', a2: 'DE', index: 1 });
    expect(view.engine.setSelected).toHaveBeenLastCalledWith(1, null);
    expect(view.engine.flyTo).toHaveBeenCalledWith(10, 51, 2);
    expect(view.engine.loadRegionIndex).toHaveBeenCalledWith('DE');
    expect(view.result.current.countryRow).toEqual(DATA.countries[2]);
  });

  it('FE-ATLAS2-HOOK-024: selectCountry keeps the closer zoom and skips the flight for a country without an anchor', async () => {
    const view = await mountLoaded();
    view.engine.zoom = 0.5;
    act(() => view.result.current.selectCountry('JP'));
    expect(view.engine.flyTo).toHaveBeenCalledWith(138, 36, 1.15);
    view.engine.flyTo.mockClear();
    act(() => view.result.current.selectCountry('VA'));
    expect(view.result.current.selection).toEqual({ kind: 'country', a2: 'VA', index: 3 });
    expect(view.engine.flyTo).not.toHaveBeenCalled();
  });

  it('FE-ATLAS2-HOOK-025: selectCountry ignores an unknown code and a globe without manifest', async () => {
    const view = await mountLoaded();
    act(() => view.result.current.selectCountry('ZZ'));
    expect(view.result.current.selection).toBeNull();
    view.engine.manifest = null;
    act(() => view.result.current.selectCountry('FR'));
    expect(view.result.current.selection).toBeNull();
    expect(view.engine.setSelected).not.toHaveBeenCalled();
  });

  it('FE-ATLAS2-HOOK-026: region progress follows the region index when it arrives after the selection', async () => {
    vi.mocked(atlasRepo.regions).mockResolvedValue({
      FR: [
        { code: 'FR-IDF', name: 'Île-de-France', placeCount: 2 },
        { code: 'FR-NOR', name: 'Normandie', placeCount: 1, status: 'visited' },
      ],
    });
    const view = await mountLoaded();
    const index = deferred<RegionIndex | null>();
    view.engine.loadRegionIndex.mockReturnValue(index.promise);
    act(() => view.result.current.selectCountry('FR', false));
    expect(view.result.current.progress).toEqual({ visited: 2, total: 13 });
    expect(view.engine.flyTo).not.toHaveBeenCalled();

    view.engine.regionIndex.set('FR', {
      bbox: [],
      counted: 13,
      files: {},
      features: [
        { code: 'FR-IDF', name: 'Île-de-France', nameEn: null, anchor: null, counted: true },
        { code: 'FR-NOR', name: 'Normandie', nameEn: null, anchor: null, counted: false },
      ],
    });
    await act(async () => {
      index.resolve(null);
      await index.promise;
    });
    expect(view.result.current.progress).toEqual({ visited: 1, total: 13 });
  });

  it('FE-ATLAS2-HOOK-027: no progress without a selection or for a country without region coverage', async () => {
    const view = await mountLoaded();
    expect(view.result.current.progress).toBeNull();
    act(() => view.result.current.selectCountry('DE'));
    expect(view.result.current.progress).toBeNull();
  });

  it('FE-ATLAS2-HOOK-028: clicking empty space clears the selection', async () => {
    const view = await mountLoaded();
    act(() => view.result.current.selectCountry('DE'));
    act(() => view.result.current.onSelect(null));
    expect(view.result.current.selection).toBeNull();
    expect(view.engine.setSelected).toHaveBeenLastCalledWith(-1, null);
  });

  it('FE-ATLAS2-HOOK-029: a click without an engine only clears the selection', async () => {
    const view = await mountLoaded();
    act(() => view.result.current.setSelection({ kind: 'country', a2: 'FR', index: 0 }));
    view.globeRef.current = null;
    act(() => view.result.current.onSelect({ kind: 'country', index: 0, a2: 'FR' }));
    expect(view.result.current.selection).toBeNull();
    expect(view.result.current.confirmAction).toBeNull();
  });

  it('FE-ATLAS2-HOOK-030: clicking a region not visited asks to mark it', async () => {
    const view = await mountLoaded();
    const hit: GlobeHit = { kind: 'region', a2: 'FR', code: 'FR-BRE', name: 'Bretagne' };
    act(() => view.result.current.onSelect(hit));
    expect(view.result.current.selection).toEqual(hit);
    expect(view.engine.idOf).toHaveBeenCalledWith(hit);
    expect(view.engine.setSelected).toHaveBeenLastCalledWith(600, null);
    expect(view.result.current.selectedRegionVisited).toBe(false);
    expect(view.result.current.confirmAction).toEqual({
      type: 'choose-region',
      code: 'FR',
      name: 'Bretagne',
      regionCode: 'FR-BRE',
      countryName: 'France',
    });
  });

  it('FE-ATLAS2-HOOK-031: clicking a visited region asks to unmark it, named by its code when it has no name', async () => {
    const view = await mountLoaded();
    act(() => view.result.current.onSelect({ kind: 'region', a2: 'FR', code: 'FR-IDF', name: null }));
    expect(view.result.current.selectedRegionVisited).toBe(true);
    expect(view.result.current.confirmAction).toMatchObject({ type: 'unmark-region', name: 'FR-IDF' });
  });

  it('FE-ATLAS2-HOOK-032: a region of a country without rows, and a region without a code', async () => {
    const view = await mountLoaded();
    act(() => view.result.current.onSelect({ kind: 'region', a2: 'IT', code: 'IT-21', name: 'Piemonte' }));
    expect(view.result.current.confirmAction).toMatchObject({ type: 'choose-region', code: 'IT' });
    act(() => view.result.current.setConfirmAction(null));
    act(() => view.result.current.onSelect({ kind: 'region', a2: 'IT', code: null, name: null }));
    expect(view.result.current.selection).toEqual({ kind: 'region', a2: 'IT', code: null, name: null });
    expect(view.result.current.confirmAction).toBeNull();
    expect(view.result.current.selectedRegionVisited).toBe(false);
  });

  it('FE-ATLAS2-HOOK-033: a country hit without an ISO code does nothing', async () => {
    const view = await mountLoaded();
    act(() => view.result.current.onSelect({ kind: 'country', index: 6, a2: null }));
    expect(view.result.current.selection).toBeNull();
    expect(view.result.current.confirmAction).toBeNull();
    expect(view.result.current.detail).toBeNull();
  });

  it('FE-ATLAS2-HOOK-034: a visited country with trips opens its detail, without flying', async () => {
    const detail = { places: [], trips: [{ id: 9, title: 'Lyon' }] };
    vi.mocked(atlasRepo.countryDetail).mockResolvedValue(detail);
    const view = await mountLoaded();
    act(() => view.result.current.onSelect({ kind: 'country', index: 0, a2: 'FR' }));
    expect(view.result.current.selection).toEqual({ kind: 'country', a2: 'FR', index: 0 });
    expect(view.result.current.detail).toEqual({ a2: 'FR', data: null });
    expect(view.engine.flyTo).not.toHaveBeenCalled();
    await waitFor(() => expect(view.result.current.detail).toEqual({ a2: 'FR', data: detail }));
    expect(atlasRepo.countryDetail).toHaveBeenCalledWith('FR');
  });

  it('FE-ATLAS2-HOOK-035: a failed detail read closes the detail', async () => {
    vi.mocked(atlasRepo.countryDetail).mockRejectedValue(new Error('offline'));
    const view = await mountLoaded();
    act(() => view.result.current.onSelect({ kind: 'country', index: 0, a2: 'FR' }));
    await waitFor(() => expect(view.result.current.detail).toBeNull());
  });

  it('FE-ATLAS2-HOOK-036: a detail answer arriving after the dialogs closed is dropped', async () => {
    const answer = deferred<unknown>();
    vi.mocked(atlasRepo.countryDetail).mockReturnValue(answer.promise);
    const view = await mountLoaded();
    act(() => view.result.current.onSelect({ kind: 'country', index: 0, a2: 'FR' }));
    act(() => view.result.current.closeDialogs());
    expect(view.result.current.detail).toBeNull();
    await act(async () => {
      answer.resolve({ places: [], trips: [] });
      await answer.promise;
    });
    expect(view.result.current.detail).toBeNull();
  });

  it('FE-ATLAS2-HOOK-037: a bare visited mark asks to take it off', async () => {
    const view = await mountLoaded();
    act(() => view.result.current.onSelect({ kind: 'country', index: 5, a2: 'ES' }));
    expect(view.result.current.confirmAction).toEqual({ type: 'unmark', code: 'ES', name: 'Spain' });
    expect(view.result.current.detail).toBeNull();
  });

  it('FE-ATLAS2-HOOK-038: a planned country asks mark or wish, unless planned countries show', async () => {
    const view = await mountLoaded();
    act(() => view.result.current.onSelect({ kind: 'country', index: 1, a2: 'DE' }));
    expect(view.result.current.confirmAction).toEqual({ type: 'choose', code: 'DE', name: 'Germany' });
    act(() => {
      view.result.current.setConfirmAction(null);
      view.result.current.setShowPlanned(true);
    });
    act(() => view.result.current.onSelect({ kind: 'country', index: 1, a2: 'DE' }));
    expect(view.result.current.confirmAction).toBeNull();
    expect(view.result.current.detail?.a2).toBe('DE');
  });

  it('FE-ATLAS2-HOOK-039: a country not in the Atlas asks mark or wish', async () => {
    const view = await mountLoaded();
    act(() => view.result.current.onSelect({ kind: 'country', index: 2, a2: 'JP' }));
    expect(view.result.current.confirmAction).toEqual({ type: 'choose', code: 'JP', name: 'Japan' });
  });

  it('FE-ATLAS2-HOOK-040: from a detail the unmark question replaces it; without a detail nothing happens', async () => {
    const view = await mountLoaded();
    act(() => view.result.current.askUnmarkDetail());
    expect(view.result.current.confirmAction).toBeNull();
    act(() => view.result.current.onSelect({ kind: 'country', index: 0, a2: 'FR' }));
    act(() => view.result.current.askUnmarkDetail());
    expect(view.result.current.detail).toBeNull();
    expect(view.result.current.confirmAction).toEqual({ type: 'unmark', code: 'FR', name: 'France' });
  });

  it('FE-ATLAS2-HOOK-041: closeDialogs clears the question, the detail and the selection', async () => {
    const view = await mountLoaded();
    act(() => view.result.current.onSelect({ kind: 'country', index: 1, a2: 'DE' }));
    act(() => view.result.current.closeDialogs());
    expect(view.result.current.confirmAction).toBeNull();
    expect(view.result.current.selection).toBeNull();
    expect(view.engine.setSelected).toHaveBeenLastCalledWith(-1, null);
  });

  it('FE-ATLAS2-HOOK-042: confirming a mark marks the country and reads the Atlas again', async () => {
    const view = await mountLoaded();
    act(() => view.result.current.setConfirmAction({ type: 'mark', code: 'JP', name: 'Japan' }));
    await act(async () => {
      await view.result.current.executeConfirmAction();
    });
    expect(atlasRepo.markCountry).toHaveBeenCalledWith('JP');
    expect(atlasRepo.unmarkCountry).not.toHaveBeenCalled();
    expect(view.result.current.confirmAction).toBeNull();
    expect(atlasRepo.stats).toHaveBeenCalledTimes(2);
  });

  it('FE-ATLAS2-HOOK-043: confirming an unmark takes the mark off', async () => {
    const view = await mountLoaded();
    act(() => view.result.current.setConfirmAction({ type: 'unmark', code: 'ES', name: 'Spain' }));
    await act(async () => {
      await view.result.current.executeConfirmAction();
    });
    expect(atlasRepo.unmarkCountry).toHaveBeenCalledWith('ES');
    expect(atlasRepo.markCountry).not.toHaveBeenCalled();
  });

  it('FE-ATLAS2-HOOK-044: confirming with no question does nothing; another type only reloads', async () => {
    const view = await mountLoaded();
    await act(async () => {
      await view.result.current.executeConfirmAction();
    });
    expect(atlasRepo.stats).toHaveBeenCalledTimes(1);
    act(() => view.result.current.setConfirmAction({ type: 'choose', code: 'JP', name: 'Japan' }));
    await act(async () => {
      await view.result.current.executeConfirmAction();
    });
    expect(atlasRepo.markCountry).not.toHaveBeenCalled();
    expect(view.result.current.confirmAction).toBeNull();
    expect(atlasRepo.stats).toHaveBeenCalledTimes(2);
  });

  it('FE-ATLAS2-HOOK-045: a failed mark shows the error and keeps the question open', async () => {
    vi.mocked(atlasRepo.markCountry).mockRejectedValue(new Error('quota'));
    const view = await mountLoaded();
    act(() => view.result.current.setConfirmAction({ type: 'mark', code: 'JP', name: 'Japan' }));
    await act(async () => {
      await view.result.current.executeConfirmAction();
    });
    expect(toast.error).toHaveBeenCalledWith('quota');
    expect(view.result.current.confirmAction).toEqual({ type: 'mark', code: 'JP', name: 'Japan' });
  });

  it('FE-ATLAS2-HOOK-046: deleting a wish from the dialog removes it from the wishlist', async () => {
    vi.mocked(atlasRepo.bucketList).mockResolvedValue([
      buildBucketItem({ id: 1, name: 'Kyoto' }),
      buildBucketItem({ id: 2, name: 'Oslo' }),
    ]);
    const view = await mountLoaded();
    await act(async () => {
      await view.result.current.handleDeleteBucketItem(1);
    });
    expect(atlasRepo.deleteBucketItem).toHaveBeenCalledWith(1);
    expect(view.result.current.bucket.map((b: BucketItem) => b.name)).toEqual(['Oslo']);
  });

  it('FE-ATLAS2-HOOK-047: the wishlist month and year pickers of the dialog keep their values', async () => {
    const { result } = await mountLoaded();
    act(() => {
      result.current.setBucketMonth(4);
      result.current.setBucketYear(2028);
    });
    expect(result.current.bucketMonth).toBe(4);
    expect(result.current.bucketYear).toBe(2028);
  });
});

describe('useAtlasGlobe: switches', () => {
  it('FE-ATLAS2-HOOK-048: showing planned countries is remembered on this device', async () => {
    window.localStorage.setItem('trek_atlas_show_planned', '1');
    const { result } = await mountLoaded();
    expect(result.current.showPlanned).toBe(true);
    act(() => result.current.setShowPlanned(false));
    expect(result.current.showPlanned).toBe(false);
    expect(window.localStorage.getItem('trek_atlas_show_planned')).toBe('0');
    act(() => result.current.setShowPlanned(true));
    expect(window.localStorage.getItem('trek_atlas_show_planned')).toBe('1');
  });

  it('FE-ATLAS2-HOOK-077: the regions view is remembered and hands the engine the countries with visited regions', async () => {
    const { result, engine } = await mountLoaded();
    expect(result.current.regionView).toBe(false);
    act(() =>
      result.current.setRegions({
        CA: [{ code: 'CA-AB', name: 'Alberta', placeCount: 1, status: 'visited' }],
        DE: [{ code: 'DE-BY', name: 'Bavaria', placeCount: 0, status: 'planned' }],
      })
    );
    expect(engine.setPinnedRegions).toHaveBeenLastCalledWith([]);
    act(() => result.current.setRegionView(true));
    expect(window.localStorage.getItem('trek_atlas_region_view')).toBe('1');
    expect(engine.setPinnedRegions).toHaveBeenLastCalledWith(['CA']);
    act(() => result.current.setRegionView(false));
    expect(window.localStorage.getItem('trek_atlas_region_view')).toBe('0');
    expect(engine.setPinnedRegions).toHaveBeenLastCalledWith([]);
  });

  it('FE-ATLAS2-HOOK-049: blocked storage starts with planned hidden and the switch still works', async () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      const { result } = await mountLoaded();
      expect(result.current.showPlanned).toBe(false);
      act(() => result.current.setShowPlanned(true));
      expect(result.current.showPlanned).toBe(true);
    } finally {
      getItem.mockRestore();
      setItem.mockRestore();
    }
  });

  it('FE-ATLAS2-HOOK-050: plugin layers tint countries, the last layer wins, and each can be switched off', async () => {
    const layers: PluginAtlasLayer[] = [
      { pluginId: 'p', id: 'a', countries: [{ code: 'fr', tone: 'success' }] },
      {
        pluginId: 'p',
        id: 'b',
        countries: [
          { code: 'FR', tone: 'danger' },
          { code: 'it', tone: 'unknown' as unknown as 'default' },
        ],
      },
    ];
    vi.mocked(atlasPluginLayersRepo.layers).mockResolvedValue(layers);
    const view = await mountLoaded();
    await waitFor(() => expect(view.result.current.pluginLayers).toEqual(layers));
    let tint = lastPaintInput(view).pluginTint;
    expect(tint?.get('FR')).toBe(PLUGIN_TONES.danger);
    expect(tint?.get('IT')).toBe(PLUGIN_TONES.default);

    act(() => view.result.current.togglePluginLayer('p:b'));
    expect(view.result.current.hiddenPluginLayers.has('p:b')).toBe(true);
    tint = lastPaintInput(view).pluginTint;
    expect(tint?.get('FR')).toBe(PLUGIN_TONES.success);
    expect(tint?.has('IT')).toBe(false);

    act(() => view.result.current.togglePluginLayer('p:b'));
    expect(view.result.current.hiddenPluginLayers.has('p:b')).toBe(false);
  });

  it('FE-ATLAS2-HOOK-051: the flags of the addons, the comparison and the hidden setting come from the stores', async () => {
    seedInstanceAddons(['dawarich']);
    seedStore(useAuthStore, { atlasCompareEnabled: false });
    useSettingsStore.setState((s) => ({ settings: { ...s.settings, atlas_hidden: true } as typeof s.settings }));
    const updateSetting = vi.fn(async () => undefined);
    useSettingsStore.setState({ updateSetting });
    const { result } = await mountLoaded();
    expect(result.current.dawarichEnabled).toBe(true);
    expect(result.current.compareEnabled).toBe(false);
    expect(result.current.hidden).toBe(true);
    act(() => result.current.setHidden(false));
    expect(updateSetting).toHaveBeenCalledWith('atlas_hidden', false);
  });
});

describe('useAtlasGlobe: hub and travellers', () => {
  it('FE-ATLAS2-HOOK-052: openPassport opens a tab and leaves a profile; openDawarich opens on its question', async () => {
    const { result } = await mountLoaded();
    act(() => result.current.setProfileId(3));
    act(() => result.current.openPassport('badges'));
    expect(result.current.passportOpen).toBe(true);
    expect(result.current.passportTab).toBe('badges');
    expect(result.current.profileId).toBeNull();
    act(() => {
      result.current.setPassportOpen(false);
      result.current.setProfileId(4);
    });
    act(() => result.current.openDawarich('countries'));
    expect(result.current.dawarichSub).toBe('countries');
    expect(result.current.passportTab).toBe('dawarich');
    expect(result.current.passportOpen).toBe(true);
    expect(result.current.profileId).toBeNull();
    act(() => result.current.setPassportTab('wishlist'));
    expect(result.current.passportTab).toBe('wishlist');
  });

  it('FE-ATLAS2-HOOK-053: the ranking puts me among the travellers, by countries then continents', async () => {
    seedStore(useAuthStore, { user: { id: 5, username: 'me', avatar_url: 'me.png' } });
    vi.mocked(atlasRepo.people).mockResolvedValue([
      person(1, 'ann', 5, 2),
      person(2, 'bob', 2, 2),
      person(3, 'cid', 2, 0),
    ]);
    const { result } = await mountLoaded();
    expect(result.current.ranking).toBeNull();
    act(() => result.current.loadPeople());
    await waitFor(() => expect(result.current.people).toHaveLength(3));
    const ranking = result.current.ranking ?? [];
    expect(ranking.map((p) => p.username)).toEqual(['ann', 'bob', 'me', 'cid']);
    expect(ranking[2]).toMatchObject({ id: 5, avatar_url: 'me.png', countries: 2, continents: 1, flightKm: 0 });
    act(() => result.current.setProfileId(2));
    expect(result.current.profile?.username).toBe('bob');
    act(() => result.current.setProfileId(99));
    expect(result.current.profile).toBeNull();
  });

  it('FE-ATLAS2-HOOK-054: without a user the ranking row is anonymous; a failed people read is an empty list', async () => {
    vi.mocked(atlasRepo.people).mockRejectedValue(new Error('down'));
    const { result } = await mountLoaded();
    act(() => result.current.loadPeople());
    await waitFor(() => expect(result.current.people).toEqual([]));
    expect(result.current.ranking).toEqual([expect.objectContaining({ id: 0, username: '', avatar_url: null })]);
    expect(result.current.profile).toBeNull();
  });

  it('FE-ATLAS2-HOOK-055: comparing paints the other traveller over the globe until it is stopped', async () => {
    const view = await mountLoaded();
    const other = person(2, 'bob', 3, 1, ['FR', 'JP']);
    act(() => view.result.current.openPassport('travellers'));
    act(() => view.result.current.setGaps(true));
    act(() => view.result.current.startCompare(other));
    expect(view.result.current.compareWith).toEqual(other);
    expect(view.result.current.gaps).toBe(false);
    expect(view.result.current.passportOpen).toBe(false);
    expect(lastPaintInput(view).compare).toEqual(['FR', 'JP']);
    act(() => view.result.current.setGaps(true));
    expect(lastPaintInput(view).gaps).toBe(true);
    act(() => view.result.current.stopCompare());
    expect(view.result.current.compareWith).toBeNull();
    expect(view.result.current.gaps).toBe(false);
    expect(lastPaintInput(view).compare).toBeNull();
  });

  it('FE-ATLAS2-HOOK-056: badges are computed from the Atlas on screen', async () => {
    const fra = airport('FRA', 8.6, 50);
    const sfo = airport('SFO', -122.4, 37.6);
    const hnd = airport('HND', 139.8, 35.5);
    const flights: AtlasFlights = {
      routes: [route(fra, sfo, 1), route(sfo, hnd, 1)],
      airports: [],
      totals: { flights: 2, km: 17_000, airports: 3, longestKm: 9000 },
    };
    vi.mocked(atlasRepo.flights).mockResolvedValue(flights);
    vi.mocked(atlasRepo.bucketList).mockResolvedValue([
      buildBucketItem({ id: 1, visited_at: '2024-01-01' }),
      buildBucketItem({ id: 2 }),
    ]);
    const view = await mountLoaded();
    const input = (regionTotal: number) => ({
      countries: [
        { code: 'FR', year: 2019 },
        { code: 'ES', year: null },
      ],
      continents: [continentForCountry('FR'), continentForCountry('ES')].filter((x) => !!x),
      regions: [{ country: 'FR', visited: 1, total: regionTotal }],
      flights: { count: 2, km: 17_000, longestKm: 9000, crossesDateline: true, airports: 3 },
      streak: DATA.streak ?? 0,
      wishesReached: 1,
    });
    expect(view.result.current.badges).toEqual(computeBadges(input(2)));
    act(() => view.result.current.onReady(MANIFEST));
    expect(view.result.current.badges).toEqual(computeBadges(input(13)));
  });

  it('FE-ATLAS2-HOOK-057: wishes with coordinates become pins that open the wishlist', async () => {
    vi.mocked(atlasRepo.bucketList).mockResolvedValue([
      buildBucketItem({ id: 1, name: 'Kyoto', lat: 35, lng: 135 }),
      buildBucketItem({ id: 2, name: 'Lima', lat: null, lng: null }),
      buildBucketItem({ id: 3, name: 'Oslo', lat: 59.9, lng: 10.7, visited_at: '2024-02-02' }),
    ]);
    const { result } = await mountLoaded();
    const pins = result.current.pins;
    expect(pins.map((p) => [p.key, p.title, p.lon, p.lat, p.reached])).toEqual([
      ['1', 'Kyoto', 135, 35, false],
      ['3', 'Oslo', 10.7, 59.9, true],
    ]);
    act(() => pins[0].onClick?.());
    expect(result.current.passportOpen).toBe(true);
    expect(result.current.passportTab).toBe('wishlist');
  });
});

describe('useAtlasGlobe: search', () => {
  const ROWS: RegionRowTuple[] = [
    ['CH', 'CH-ZH', 'Zürich', null, 8.5, 47.4],
    ['FR', 'FR-IDF', 'Île-de-France', 'Ile-de-France', 2.3, 48.8],
    ['FR', 'FR-BRE', 'Breizh', 'Brittany', -3, 48],
  ];

  async function mountWithRegionSearch(rows: RegionRowTuple[] = ROWS) {
    vi.mocked(atlasRepo.mesh).mockResolvedValue(rows);
    const view = await mountReady();
    act(() => view.result.current.loadRegionSearch());
    await waitFor(() => expect(view.result.current.regionNameOf('FR-IDF')).toBe('Ile-de-France'));
    return view;
  }

  it('FE-ATLAS2-HOOK-058: nothing is found before the globe is ready or for an empty query', async () => {
    const view = await mountLoaded();
    act(() => view.result.current.setQuery('fra'));
    expect(view.result.current.results).toEqual([]);
    act(() => view.result.current.onReady(MANIFEST));
    expect(view.result.current.results).toEqual([{ kind: 'country', a2: 'FR', name: 'France' }]);
    act(() => view.result.current.setQuery('   '));
    expect(view.result.current.results).toEqual([]);
  });

  it('FE-ATLAS2-HOOK-059: countries are found by name and by their exact ISO code', async () => {
    const view = await mountReady();
    act(() => view.result.current.setQuery('de'));
    expect(view.result.current.results).toEqual([{ kind: 'country', a2: 'DE', name: 'Germany' }]);
    act(() => view.result.current.setQuery('JAP'));
    expect(view.result.current.results).toEqual([{ kind: 'country', a2: 'JP', name: 'Japan' }]);
  });

  it('FE-ATLAS2-HOOK-060: names starting with the query come first, the rest keep their order', async () => {
    const view = await mountReady();
    act(() => view.result.current.setQuery('n'));
    expect(view.result.current.results.map((r) => r.name)).toEqual([
      'Netherlands',
      'France',
      'Germany',
      'Japan',
      'Vatican City',
      'Spain',
    ]);
  });

  it('FE-ATLAS2-HOOK-061: the region rows load once, and only once the globe is ready', async () => {
    vi.mocked(atlasRepo.mesh).mockResolvedValue(ROWS);
    const view = await mountLoaded();
    act(() => view.result.current.loadRegionSearch());
    expect(atlasRepo.mesh).not.toHaveBeenCalled();
    act(() => view.result.current.onReady(MANIFEST));
    act(() => view.result.current.loadRegionSearch());
    expect(atlasRepo.mesh).toHaveBeenCalledWith('regions.json');
    await waitFor(() => expect(view.result.current.regionNameOf('FR-BRE')).toBe('Brittany'));
    act(() => view.result.current.loadRegionSearch());
    expect(atlasRepo.mesh).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-HOOK-062: a manifest without region search never asks for rows', async () => {
    const view = await mountLoaded();
    act(() => view.result.current.onReady({ ...MANIFEST, regionSearch: undefined }));
    act(() => view.result.current.loadRegionSearch());
    expect(atlasRepo.mesh).not.toHaveBeenCalled();
  });

  it('FE-ATLAS2-HOOK-063: region names prefer English, then the local name, then the code', async () => {
    const view = await mountWithRegionSearch([...ROWS, ['XX', 'XX-1', null, null, 0, 0]]);
    expect(view.result.current.regionNameOf('FR-IDF')).toBe('Ile-de-France');
    expect(view.result.current.regionNameOf('CH-ZH')).toBe('Zürich');
    expect(view.result.current.regionNameOf('XX-1')).toBe('XX-1');
    expect(view.result.current.regionNameOf('NOPE')).toBe('NOPE');
  });

  it('FE-ATLAS2-HOOK-064: a failed region read leaves the codes as names', async () => {
    vi.mocked(atlasRepo.mesh).mockRejectedValue(new Error('missing'));
    const view = await mountReady();
    act(() => view.result.current.loadRegionSearch());
    await waitFor(() => expect(atlasRepo.mesh).toHaveBeenCalledTimes(1));
    act(() => view.result.current.setQuery('zur'));
    expect(view.result.current.results).toEqual([]);
    expect(view.result.current.regionNameOf('CH-ZH')).toBe('CH-ZH');
  });

  it('FE-ATLAS2-HOOK-065: regions are found by either name, without accents', async () => {
    const view = await mountWithRegionSearch();
    act(() => view.result.current.setQuery('zurich'));
    expect(view.result.current.results).toEqual([
      { kind: 'region', a2: 'CH', code: 'CH-ZH', name: 'Zürich', lon: 8.5, lat: 47.4 },
    ]);
    act(() => view.result.current.setQuery('breizh'));
    expect(view.result.current.results).toEqual([
      { kind: 'region', a2: 'FR', code: 'FR-BRE', name: 'Brittany', lon: -3, lat: 48 },
    ]);
  });

  it('FE-ATLAS2-HOOK-066: a single letter finds no regions, and at most six regions show', async () => {
    const many: RegionRowTuple[] = Array.from({ length: 8 }, (_, i) => ['IT', `IT-${i}`, `Zona ${i}`, null, i, i]);
    const view = await mountWithRegionSearch([...ROWS, ...many]);
    act(() => view.result.current.setQuery('z'));
    expect(view.result.current.results.some((r) => r.kind === 'region')).toBe(false);
    act(() => view.result.current.setQuery('zona'));
    expect(view.result.current.results).toHaveLength(6);
  });

  it('FE-ATLAS2-HOOK-067: picking a country selects it, frames it and opens what a click would', async () => {
    const view = await mountReady();
    act(() => view.result.current.setQuery('germ'));
    act(() => view.result.current.pickResult(view.result.current.results[0]));
    expect(view.result.current.query).toBe('');
    expect(view.result.current.selection).toEqual({ kind: 'country', a2: 'DE', index: 1 });
    expect(view.engine.flyToBox).toHaveBeenCalledWith([5, 47, 15, 55], 1.2, 6);
    expect(view.result.current.confirmAction).toEqual({ type: 'choose', code: 'DE', name: 'Germany' });
  });

  it('FE-ATLAS2-HOOK-068: picking a country the engine does not know skips the framing', async () => {
    const view = await mountReady();
    act(() => view.result.current.pickResult({ kind: 'country', a2: 'ZZ', name: 'Zed' }));
    expect(view.engine.flyToBox).not.toHaveBeenCalled();
    expect(view.result.current.selection).toBeNull();
    expect(view.result.current.confirmAction).toMatchObject({ type: 'choose', code: 'ZZ' });
  });

  it('FE-ATLAS2-HOOK-069: picking a region flies there and selects it once its index is in', async () => {
    const view = await mountWithRegionSearch();
    const index = deferred<RegionIndex | null>();
    view.engine.loadRegionIndex.mockReturnValue(index.promise);
    act(() => view.result.current.setQuery('zurich'));
    act(() => view.result.current.pickResult(view.result.current.results[0]));
    expect(view.result.current.query).toBe('');
    expect(view.engine.flyTo).toHaveBeenCalledWith(8.5, 47.4, 6.5);
    expect(view.engine.loadRegionIndex).toHaveBeenCalledWith('CH');
    expect(view.result.current.selection).toBeNull();
    await act(async () => {
      index.resolve(null);
      await index.promise;
    });
    const hit = { kind: 'region', a2: 'CH', code: 'CH-ZH', name: 'Zürich' };
    expect(view.result.current.selection).toEqual(hit);
    expect(view.engine.idOf).toHaveBeenCalledWith(hit);
    expect(view.engine.setSelected).toHaveBeenLastCalledWith(600, null);
  });

  it('FE-ATLAS2-HOOK-070: picking without an engine only clears the query', async () => {
    const view = await mountReady();
    act(() => view.result.current.setQuery('germ'));
    const pick = view.result.current.results[0];
    view.globeRef.current = null;
    act(() => view.result.current.pickResult(pick));
    expect(view.result.current.query).toBe('');
    expect(view.result.current.selection).toBeNull();
    expect(view.result.current.confirmAction).toBeNull();
  });

  it('FE-ATLAS2-HOOK-071: geocoder places for the query come from the place search', async () => {
    vi.mocked(atlasBucketRepo.searchPlaces).mockResolvedValue([{ name: 'Paris', lat: 48.8, lng: 2.3 }]);
    const view = await mountReady();
    act(() => view.result.current.setQuery('paris'));
    expect(view.result.current.placesLoading).toBe(true);
    await waitFor(() =>
      expect(view.result.current.placeHits).toEqual([{ name: 'Paris', address: null, lat: 48.8, lng: 2.3 }])
    );
    expect(view.result.current.placesLoading).toBe(false);
  });

  const PARIS = { name: 'Paris', address: null, lat: 48.8, lng: 2.3 };

  it('FE-ATLAS2-HOOK-072: picking a place in a visited region asks to unmark that region', async () => {
    vi.mocked(atlasBucketRepo.locate).mockResolvedValue({
      country_code: 'FR',
      region_code: 'FR-IDF',
      region_name: 'Île-de-France',
    });
    const view = await mountReady();
    act(() => view.result.current.setQuery('paris'));
    await act(async () => {
      await view.result.current.pickPlace(PARIS);
    });
    expect(view.result.current.query).toBe('');
    expect(view.engine.flyTo).toHaveBeenCalledWith(2.3, 48.8, 6.5);
    expect(view.result.current.confirmAction).toEqual({
      type: 'unmark-region',
      code: 'FR',
      name: 'Île-de-France',
      regionCode: 'FR-IDF',
      countryName: 'France',
    });
  });

  it('FE-ATLAS2-HOOK-073: picking a place in another region asks to mark it', async () => {
    vi.mocked(atlasBucketRepo.locate).mockResolvedValue({
      country_code: 'JP',
      region_code: 'JP-26',
      region_name: 'Kyoto',
    });
    const view = await mountReady();
    await act(async () => {
      await view.result.current.pickPlace({ name: 'Kyoto', address: null, lat: 35, lng: 135.7 });
    });
    expect(view.result.current.confirmAction).toMatchObject({ type: 'choose-region', code: 'JP', regionCode: 'JP-26' });
  });

  it('FE-ATLAS2-HOOK-073b: picking a place in a region that is only planned asks to mark it, not to unmark it', async () => {
    vi.mocked(atlasBucketRepo.locate).mockResolvedValue({
      country_code: 'FR',
      region_code: 'FR-BRE',
      region_name: 'Bretagne',
    });
    const view = await mountReady();
    await act(async () => {
      await view.result.current.pickPlace({ name: 'Rennes', address: null, lat: 48.1, lng: -1.68 });
    });
    expect(view.result.current.confirmAction).toMatchObject({
      type: 'choose-region',
      code: 'FR',
      regionCode: 'FR-BRE',
    });
  });

  it('FE-ATLAS2-HOOK-074: a place without region coverage selects its country', async () => {
    vi.mocked(atlasBucketRepo.locate).mockResolvedValue({ country_code: 'VA', region_code: null, region_name: null });
    const view = await mountReady();
    await act(async () => {
      await view.result.current.pickPlace({ name: 'Rome', address: null, lat: 41.9, lng: 12.45 });
    });
    expect(view.result.current.selection).toEqual({ kind: 'country', a2: 'VA', index: 3 });
    expect(view.result.current.confirmAction).toBeNull();
  });

  it('FE-ATLAS2-HOOK-075: a place outside every country, or a failed lookup, only moves the globe', async () => {
    const view = await mountReady();
    await act(async () => {
      await view.result.current.pickPlace(PARIS);
    });
    vi.mocked(atlasBucketRepo.locate).mockRejectedValue(new Error('offline'));
    await act(async () => {
      await view.result.current.pickPlace(PARIS);
    });
    expect(view.engine.flyTo).toHaveBeenCalledTimes(2);
    expect(view.result.current.selection).toBeNull();
    expect(view.result.current.confirmAction).toBeNull();
  });

  it('FE-ATLAS2-HOOK-076: without an engine a picked place still opens its region question', async () => {
    vi.mocked(atlasBucketRepo.locate).mockResolvedValue({
      country_code: 'FR',
      region_code: 'FR-NAQ',
      region_name: 'Nouvelle-Aquitaine',
    });
    const view = await mountReady();
    view.globeRef.current = null;
    await act(async () => {
      await view.result.current.pickPlace(PARIS);
    });
    expect(view.engine.flyTo).not.toHaveBeenCalled();
    expect(view.result.current.confirmAction).toMatchObject({ type: 'choose-region', regionCode: 'FR-NAQ' });
  });
});
