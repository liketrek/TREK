// FE-ATLAS2-HOOK-201 to FE-ATLAS2-HOOK-216: the small hooks over the globe state:
// the numbers bar (useGlobeStats), the hub tabs (useHubTabs) and the add-a-wish form (useWishAddForm).
import { act, renderHook } from '@testing-library/react';
import { Award, BarChart3, Mountain, Star, Trophy } from 'lucide-react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildBucketItem } from '../../../tests/helpers/atlas';
import { resetAllStores, seedInstanceAddons } from '../../../tests/helpers/store';
import DawarichMark from '../../components/AtlasGlobe/DawarichMark';
import { atlasBucketRepo } from '../../repo/atlasBucketRepo';
import type { AtlasGlobeState } from './useAtlasGlobe';
import { useGlobeStats } from './useGlobeStats';
import { useHubTabs } from './useHubTabs';
import { useWishAddForm } from './useWishAddForm';

vi.mock('../../repo/atlasBucketRepo', () => ({
  atlasBucketRepo: { searchPlaces: vi.fn(), locate: vi.fn() },
}));

const t = (k: string) => k;

function badge(earned: boolean) {
  return { earned };
}

function statsState(over: Record<string, unknown> = {}) {
  const base = {
    t,
    totals: { countries: 3, continents: 2, regions: 5, trips: 4, firstYear: null as number | null },
    flights: null as unknown,
    setShowFlights: vi.fn(),
    badges: [badge(true), badge(false), badge(true)],
    openPassport: vi.fn(),
    setTimelineOpen: vi.fn(),
    bucket: [
      buildBucketItem({ id: 1 }),
      buildBucketItem({ id: 2, visited_at: '2024-01-01' }),
      buildBucketItem({ id: 3 }),
    ],
    ...over,
  };
  return { base, state: base as unknown as AtlasGlobeState };
}

/** Calls the updater a setter was handed with `prev` and answers what it returns. */
function appliedUpdater(setter: ReturnType<typeof vi.fn>, prev: boolean): unknown {
  const updater = setter.mock.lastCall?.[0] as (v: boolean) => boolean;
  return updater(prev);
}

beforeEach(() => {
  resetAllStores();
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('useGlobeStats', () => {
  it('FE-ATLAS2-HOOK-201: without flights or a first year it shows countries, continents, regions, trips, badges and wishes', () => {
    const { state } = statsState();
    const { result } = renderHook(() => useGlobeStats(state));
    expect(result.current.map((s) => [s.key, s.value, s.label])).toEqual([
      ['countries', 3, 'atlas.countries'],
      ['continents', 2, 'atlas.globe.continents'],
      ['regions', 5, 'atlas.regions'],
      ['trips', 4, 'atlas.trips'],
      ['badges', 2, 'atlas.globe.badges'],
      ['wishlist', 2, 'atlas.bucketTab'],
    ]);
  });

  it('FE-ATLAS2-HOOK-202: each number opens the passport on its tab', () => {
    const { base, state } = statsState();
    const { result } = renderHook(() => useGlobeStats(state));
    const byKey = Object.fromEntries(result.current.map((s) => [s.key, s]));
    byKey.countries.onClick?.();
    byKey.continents.onClick?.();
    byKey.regions.onClick?.();
    byKey.trips.onClick?.();
    expect(base.openPassport).toHaveBeenCalledTimes(4);
    expect(base.openPassport).toHaveBeenLastCalledWith('overview');
    byKey.badges.onClick?.();
    expect(base.openPassport).toHaveBeenLastCalledWith('badges');
    byKey.wishlist.onClick?.();
    expect(base.openPassport).toHaveBeenLastCalledWith('wishlist');
  });

  it('FE-ATLAS2-HOOK-203: with flights the trips give way to flown kilometres, which toggle the arcs', () => {
    const { base, state } = statsState({
      flights: { totals: { flights: 7, km: 12_499, airports: 4, longestKm: 9000 } },
    });
    const { result } = renderHook(() => useGlobeStats(state));
    const keys = result.current.map((s) => s.key);
    expect(keys).toContain('flights');
    expect(keys).not.toContain('trips');
    const flights = result.current.find((s) => s.key === 'flights');
    expect(flights?.value).toBe('12k');
    expect(flights?.label).toBe('atlas.globe.flightKm');
    flights?.onClick?.();
    expect(appliedUpdater(base.setShowFlights, false)).toBe(true);
    expect(appliedUpdater(base.setShowFlights, true)).toBe(false);
  });

  it('FE-ATLAS2-HOOK-204: flights with no flight keep the trips', () => {
    const { state } = statsState({ flights: { totals: { flights: 0, km: 0, airports: 0, longestKm: 0 } } });
    const { result } = renderHook(() => useGlobeStats(state));
    expect(result.current.map((s) => s.key)).toContain('trips');
  });

  it('FE-ATLAS2-HOOK-205: a first year adds the years travelled, which toggle the timeline', () => {
    const firstYear = new Date().getFullYear() - 4;
    const { base, state } = statsState({
      totals: { countries: 3, continents: 2, regions: 5, trips: 4, firstYear },
    });
    const { result } = renderHook(() => useGlobeStats(state));
    const years = result.current[result.current.length - 1];
    expect(years?.key).toBe('years');
    expect(years?.value).toBe(5);
    expect(years?.label).toBe('atlas.years');
    years?.onClick?.();
    expect(appliedUpdater(base.setTimelineOpen, false)).toBe(true);
  });
});

describe('useHubTabs', () => {
  function tabsState(dawarichEnabled: boolean, compareEnabled: boolean) {
    return { t, dawarichEnabled, compareEnabled } as unknown as AtlasGlobeState;
  }

  it('FE-ATLAS2-HOOK-206: overview, badges and wishlist are always there, in that order', () => {
    const { result } = renderHook(() => useHubTabs(tabsState(false, false)));
    expect(result.current).toEqual([
      { tab: 'overview', label: 'atlas.statsTab', Icon: BarChart3 },
      { tab: 'badges', label: 'atlas.globe.badges', Icon: Award },
      { tab: 'wishlist', label: 'atlas.bucketTab', Icon: Star },
    ]);
  });

  it('FE-ATLAS2-HOOK-207: Dawarich, tours and travellers join when their switches are on', () => {
    seedInstanceAddons(['tours']);
    const { result } = renderHook(() => useHubTabs(tabsState(true, true)));
    expect(result.current.slice(3)).toEqual([
      { tab: 'dawarich', label: 'dawarich.title', Icon: DawarichMark },
      { tab: 'tours', label: 'tours.mode.tours', Icon: Mountain },
      { tab: 'travellers', label: 'atlas.globe.travellers', Icon: Trophy },
    ]);
  });

  it('FE-ATLAS2-HOOK-208: the tours tab follows the tours addon alone', () => {
    seedInstanceAddons(['tours']);
    const { result } = renderHook(() => useHubTabs(tabsState(false, false)));
    expect(result.current.map((e) => e.tab)).toEqual(['overview', 'badges', 'wishlist', 'tours']);
  });
});

describe('useWishAddForm', () => {
  const EMPTY = { name: '', notes: 'keep me', lat: '1', lng: '2', target_date: '', address: 'old' };

  function formState(form = EMPTY, language = 'en') {
    const setBucketForm = vi.fn();
    const bucketState = { bucketForm: form, setBucketForm, bucketPoiYear: 2027, bucketPoiMonth: 3 };
    const state = { bucketState, language, placeLang: 'fr' } as unknown as AtlasGlobeState;
    return { state, setBucketForm, bucketState };
  }

  beforeEach(() => {
    vi.mocked(atlasBucketRepo.searchPlaces).mockResolvedValue([]);
  });

  it('FE-ATLAS2-HOOK-209: it hands out the bucket state, the year and month and the month names', () => {
    const { state, bucketState } = formState();
    const { result } = renderHook(() => useWishAddForm(state));
    expect(result.current.b).toBe(bucketState);
    expect(result.current.year).toBe(2027);
    expect(result.current.month).toBe(3);
    expect(result.current.thisYear).toBe(new Date().getFullYear());
    expect(result.current.months).toHaveLength(12);
    expect(result.current.months[0]).toBe('Jan');
    expect(result.current.months[2]).toBe('Mar');
    expect(result.current.months[11]).toBe('Dec');
    expect(result.current.picked).toBe(false);
    expect(result.current.query).toBe('');
  });

  it('FE-ATLAS2-HOOK-210: the month names follow the reader language', () => {
    // Japanese, whose month names share nothing with the English ones whatever the ICU build.
    const { state } = formState(EMPTY, 'ja');
    const { result } = renderHook(() => useWishAddForm(state));
    expect(result.current.months[0]).not.toBe('Jan');
    expect(new Set(result.current.months).size).toBe(12);
  });

  it('FE-ATLAS2-HOOK-211: a picked place counts once the form has a name', () => {
    const { state } = formState({ ...EMPTY, name: 'Kyoto' });
    const { result } = renderHook(() => useWishAddForm(state));
    expect(result.current.picked).toBe(true);
  });

  it('FE-ATLAS2-HOOK-212: takeName takes the typed text as a plain name, dropping coordinates', () => {
    const { state, setBucketForm } = formState();
    const { result } = renderHook(() => useWishAddForm(state));
    act(() => result.current.setQuery('  Kyoto  '));
    act(() => result.current.takeName());
    expect(setBucketForm).toHaveBeenCalledWith({
      name: 'Kyoto',
      notes: 'keep me',
      lat: '',
      lng: '',
      target_date: '',
      address: undefined,
    });
    expect(result.current.query).toBe('');
  });

  it('FE-ATLAS2-HOOK-213: takeName with nothing typed does nothing', () => {
    const { state, setBucketForm } = formState();
    const { result } = renderHook(() => useWishAddForm(state));
    act(() => result.current.setQuery('   '));
    act(() => result.current.takeName());
    expect(setBucketForm).not.toHaveBeenCalled();
    expect(result.current.query).toBe('   ');
  });

  it('FE-ATLAS2-HOOK-214: the query searches places in the place language', async () => {
    vi.useFakeTimers();
    vi.mocked(atlasBucketRepo.searchPlaces).mockResolvedValue([{ name: 'Kyoto', lat: 35, lng: 135.7 }]);
    const { state } = formState();
    const { result } = renderHook(() => useWishAddForm(state));
    act(() => result.current.setQuery('kyo'));
    expect(result.current.placesLoading).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(350);
    });
    expect(atlasBucketRepo.searchPlaces).toHaveBeenCalledWith('kyo', 'fr');
    expect(result.current.placeHits).toEqual([{ name: 'Kyoto', address: null, lat: 35, lng: 135.7 }]);
    expect(result.current.placesLoading).toBe(false);
  });
});
