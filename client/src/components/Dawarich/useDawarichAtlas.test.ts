// FE-ATLAS2-DATA-140 to FE-ATLAS2-DATA-162: the state behind the Atlas's Dawarich
// questions, "which wishes did I reach?" and "which countries was I in?".
import { act, renderHook, waitFor } from '@testing-library/react';
import type { DawarichAtlasSuggestions, DawarichBucketScan } from '@trek/shared';
import { DAWARICH_BUCKET_MATCH_MIN_MINUTES, DAWARICH_BUCKET_MATCH_RADIUS_M } from '@trek/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DawarichOfflineError, dawarichRepo } from '../../repo/dawarichRepo';
import { _resetNetworkMode, setForcedOffline } from '../../sync/networkMode';
import { dawarichNotes, useDawarichAtlas } from './useDawarichAtlas';

const toast = vi.hoisted(() => ({
  success: vi.fn<(message: string) => void>(),
  error: vi.fn<(message: string) => void>(),
}));
vi.mock('../shared/Toast', () => ({ useToast: () => toast }));

const scan = (): DawarichBucketScan => ({
  matches: [
    {
      itemId: 3,
      name: 'Uluru',
      match: { at: '2026-04-02T08:00:00Z', minutes: 95, distanceMeters: 120, points: 41 },
      alreadyVisited: false,
    },
    {
      itemId: 5,
      name: 'Kata Tjuta',
      match: { at: '2026-04-02T08:00:00Z', minutes: 40, distanceMeters: 300, points: 12 },
      alreadyVisited: false,
    },
    {
      itemId: 6,
      name: 'Sydney',
      match: { at: '2026-05-10T08:00:00Z', minutes: 60, distanceMeters: 50, points: 20 },
      alreadyVisited: false,
    },
    { itemId: 4, name: 'Machu Picchu', match: null, alreadyVisited: false },
    {
      itemId: 7,
      name: 'Bali',
      match: { at: '2025-01-01T08:00:00Z', minutes: 300, distanceMeters: 10, points: 99 },
      alreadyVisited: true,
    },
  ],
  skippedWithoutCoordinates: 2,
  truncated: true,
  fetchedAt: '2026-09-13T21:05:00Z',
});

const atlas = (): DawarichAtlasSuggestions => ({
  countries: [
    { countryCode: 'DE', sourceName: 'Germany', cities: [], alreadyVisited: false },
    { countryCode: 'FR', sourceName: 'France', cities: [], alreadyVisited: false },
    { countryCode: 'PT', sourceName: 'Portugal', cities: [], alreadyVisited: true },
  ],
  unresolved: ['Kosovo', 'Atlantis'],
  fetchedAt: '2026-09-13T21:05:00Z',
});

const echoT = (key: string, params?: Record<string, string | number>): string =>
  params
    ? `${key}:${Object.entries(params)
        .map(([k, v]) => `${k}=${v}`)
        .join(',')}`
    : key;

/** A promise the test settles by hand, for "while it is still running". */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const toasts = (type: 'success' | 'error') => toast[type].mock.calls.map((c) => c[0]);

beforeEach(() => {
  toast.success.mockReset();
  toast.error.mockReset();
  _resetNetworkMode();
});

afterEach(() => {
  vi.restoreAllMocks();
  _resetNetworkMode();
});

describe('before anything is asked', () => {
  it('FE-ATLAS2-DATA-140: the wishes tab opens empty, idle and with nothing to confirm', () => {
    const { result } = renderHook(() => useDawarichAtlas());
    expect(result.current).toMatchObject({
      tab: 'wishes',
      scan: null,
      countries: null,
      busy: false,
      loaded: false,
      selected: 0,
      anything: false,
      writing: false,
    });
    expect(result.current.matches).toEqual([]);
    expect(result.current.offered).toEqual([]);
    expect(dawarichNotes(result.current, echoT)).toEqual([
      `dawarich.bucket.rule:meters=${DAWARICH_BUCKET_MATCH_RADIUS_M},count=${DAWARICH_BUCKET_MATCH_MIN_MINUTES}`,
    ]);
  });

  it('FE-ATLAS2-DATA-141: the countries tab can be the first one, with no notes before a read', () => {
    const { result } = renderHook(() => useDawarichAtlas({ initialTab: 'countries' }));
    expect(result.current.tab).toBe('countries');
    expect(result.current.loaded).toBe(false);
    expect(dawarichNotes(result.current, echoT)).toEqual([]);
  });
});

describe('the wishes', () => {
  it('FE-ATLAS2-DATA-142: a scan keeps the found wishes, open ones first, and preselects every open match', async () => {
    const run = deferred<DawarichBucketScan>();
    vi.spyOn(dawarichRepo, 'bucketScan').mockReturnValue(run.promise);
    const { result } = renderHook(() => useDawarichAtlas());

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.runScan();
    });
    expect(result.current.scanning).toBe(true);
    expect(result.current.busy).toBe(true);

    await act(async () => {
      run.resolve(scan());
      await pending;
    });

    expect(result.current.scanning).toBe(false);
    expect(result.current.loaded).toBe(true);
    expect(result.current.anything).toBe(true);
    // Machu Picchu has no match and is left out; the latest open one leads, Bali (reached already) goes last.
    const ids = result.current.matches.map((m) => m.itemId);
    expect(ids).toHaveLength(4);
    expect(ids[0]).toBe(6);
    expect(ids[3]).toBe(7);
    expect(result.current.openMatches.map((m) => m.itemId).sort((a, b) => a - b)).toEqual([3, 5, 6]);
    expect([...result.current.picked].sort((a, b) => a - b)).toEqual([3, 5, 6]);
    expect(result.current.selected).toBe(3);
  });

  it('FE-ATLAS2-DATA-143: the notes name skipped wishes, a truncated scan and the rule', async () => {
    vi.spyOn(dawarichRepo, 'bucketScan').mockResolvedValue(scan());
    const { result } = renderHook(() => useDawarichAtlas());
    await act(() => result.current.runScan());
    expect(dawarichNotes(result.current, echoT)).toEqual([
      'dawarich.bucket.skipped:count=2',
      'dawarich.bucket.truncated',
      `dawarich.bucket.rule:meters=${DAWARICH_BUCKET_MATCH_RADIUS_M},count=${DAWARICH_BUCKET_MATCH_MIN_MINUTES}`,
    ]);
  });

  it('FE-ATLAS2-DATA-144: a scan with nothing found has nothing to confirm and no skipped note', async () => {
    vi.spyOn(dawarichRepo, 'bucketScan').mockResolvedValue({
      matches: [{ itemId: 1, name: 'X', match: null, alreadyVisited: false }],
      skippedWithoutCoordinates: 0,
      truncated: false,
      fetchedAt: 'now',
    });
    const { result } = renderHook(() => useDawarichAtlas());
    await act(() => result.current.runScan());
    expect(result.current.loaded).toBe(true);
    expect(result.current.anything).toBe(false);
    expect(result.current.selected).toBe(0);
    expect(dawarichNotes(result.current, echoT)).toHaveLength(1);
  });

  it('FE-ATLAS2-DATA-145: a wish can be unticked and ticked again', async () => {
    vi.spyOn(dawarichRepo, 'bucketScan').mockResolvedValue(scan());
    const { result } = renderHook(() => useDawarichAtlas());
    await act(() => result.current.runScan());

    act(() => result.current.togglePicked(3));
    expect(result.current.picked.has(3)).toBe(false);
    expect(result.current.selected).toBe(2);
    act(() => result.current.togglePicked(3));
    expect(result.current.picked.has(3)).toBe(true);
  });

  it('FE-ATLAS2-DATA-146: confirming ticks the wishes off once per day, says how many, and marks them reached', async () => {
    vi.spyOn(dawarichRepo, 'bucketScan').mockResolvedValue(scan());
    const confirm = vi
      .spyOn(dawarichRepo, 'confirmBucketVisits')
      .mockImplementation(async (ids) => ({ updated: ids.length }));
    const onChanged = vi.fn();
    const { result } = renderHook(() => useDawarichAtlas({ onChanged }));
    await act(() => result.current.runScan());

    await act(() => result.current.confirmWishes());

    expect(confirm).toHaveBeenCalledTimes(2);
    expect(confirm).toHaveBeenCalledWith([6], '2026-05-10T08:00:00Z');
    const april = confirm.mock.calls.find((c) => c[1] === '2026-04-02T08:00:00Z');
    expect([...(april?.[0] ?? [])].sort((a, b) => a - b)).toEqual([3, 5]);
    expect(toasts('success')).toEqual(['dawarich.bucket.confirmed']);
    expect(result.current.openMatches).toEqual([]);
    expect(result.current.picked.size).toBe(0);
    expect(result.current.writing).toBe(false);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-DATA-147: only the ticked wishes are confirmed and marked', async () => {
    vi.spyOn(dawarichRepo, 'bucketScan').mockResolvedValue(scan());
    const confirm = vi.spyOn(dawarichRepo, 'confirmBucketVisits').mockResolvedValue({ updated: 1 });
    const { result } = renderHook(() => useDawarichAtlas());
    await act(() => result.current.runScan());
    act(() => result.current.togglePicked(3));
    act(() => result.current.togglePicked(5));

    await act(() => result.current.confirmWishes());

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledWith([6], '2026-05-10T08:00:00Z');
    expect(result.current.openMatches.map((m) => m.itemId).sort((a, b) => a - b)).toEqual([3, 5]);
  });

  it('FE-ATLAS2-DATA-148: nothing ticked, nothing is sent', async () => {
    const confirm = vi.spyOn(dawarichRepo, 'confirmBucketVisits');
    const { result } = renderHook(() => useDawarichAtlas());
    await act(() => result.current.confirmWishes());
    expect(confirm).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('FE-ATLAS2-DATA-149: offline, confirming says so and sends nothing', async () => {
    vi.spyOn(dawarichRepo, 'bucketScan').mockResolvedValue(scan());
    const confirm = vi.spyOn(dawarichRepo, 'confirmBucketVisits');
    const { result } = renderHook(() => useDawarichAtlas());
    await act(() => result.current.runScan());
    setForcedOffline(true);

    await act(() => result.current.confirmWishes());

    expect(confirm).not.toHaveBeenCalled();
    expect(toasts('error')).toEqual(['dawarich.error.offline']);
    expect(result.current.picked.size).toBe(3);
  });

  it('FE-ATLAS2-DATA-150: a failed confirmation shows the server text and keeps the selection', async () => {
    vi.spyOn(dawarichRepo, 'bucketScan').mockResolvedValue(scan());
    vi.spyOn(dawarichRepo, 'confirmBucketVisits').mockRejectedValue({ response: { data: { error: 'Item gone' } } });
    const onChanged = vi.fn();
    const { result } = renderHook(() => useDawarichAtlas({ onChanged }));
    await act(() => result.current.runScan());

    await act(() => result.current.confirmWishes());

    expect(toasts('error')).toEqual(['Item gone']);
    expect(result.current.picked.size).toBe(3);
    expect(result.current.writing).toBe(false);
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('FE-ATLAS2-DATA-151: a second confirm while one is on its way is not sent', async () => {
    vi.spyOn(dawarichRepo, 'bucketScan').mockResolvedValue(scan());
    const first = deferred<{ updated: number }>();
    const confirm = vi.spyOn(dawarichRepo, 'confirmBucketVisits').mockReturnValue(first.promise);
    const { result } = renderHook(() => useDawarichAtlas());
    await act(() => result.current.runScan());

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.confirmWishes();
    });
    expect(result.current.writing).toBe(true);
    const callsBefore = confirm.mock.calls.length;
    await act(() => result.current.confirmWishes());
    expect(confirm.mock.calls.length).toBe(callsBefore);

    await act(async () => {
      first.resolve({ updated: 1 });
      await pending;
    });
    expect(result.current.writing).toBe(false);
  });

  it('FE-ATLAS2-DATA-152: a failed scan names why: offline, the server text, or unknown', async () => {
    const scanSpy = vi.spyOn(dawarichRepo, 'bucketScan');
    const { result } = renderHook(() => useDawarichAtlas());

    scanSpy.mockRejectedValueOnce(new DawarichOfflineError());
    await act(() => result.current.runScan());
    scanSpy.mockRejectedValueOnce({ response: { data: { error: 'Dawarich said no' } } });
    await act(() => result.current.runScan());
    scanSpy.mockRejectedValueOnce({ response: { data: { error: 42 } } });
    await act(() => result.current.runScan());
    scanSpy.mockRejectedValueOnce(null);
    await act(() => result.current.runScan());

    expect(toasts('error')).toEqual([
      'dawarich.error.offline',
      'Dawarich said no',
      'dawarich.error.unknown',
      'dawarich.error.unknown',
    ]);
    expect(result.current.scanning).toBe(false);
    expect(result.current.scan).toBeNull();
  });
});

describe('the countries', () => {
  it('FE-ATLAS2-DATA-153: loading asks for the last year and preselects the countries not on the map yet', async () => {
    const load = deferred<DawarichAtlasSuggestions>();
    const suggest = vi.spyOn(dawarichRepo, 'atlasSuggestions').mockReturnValue(load.promise);
    const { result } = renderHook(() => useDawarichAtlas({ initialTab: 'countries' }));

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.loadCountries();
    });
    expect(result.current.loadingCountries).toBe(true);
    expect(result.current.busy).toBe(true);
    await act(async () => {
      load.resolve(atlas());
      await pending;
    });

    const [from, to] = suggest.mock.calls[0];
    expect(Date.parse(to) - Date.parse(from)).toBe(365 * 24 * 60 * 60 * 1000);
    expect(result.current.loadingCountries).toBe(false);
    expect(result.current.loaded).toBe(true);
    expect(result.current.offered.map((c) => c.countryCode)).toEqual(['DE', 'FR']);
    expect([...result.current.pickedCountries]).toEqual(['DE', 'FR']);
    expect(result.current.selected).toBe(2);
    expect(result.current.anything).toBe(true);
    expect(dawarichNotes(result.current, echoT)).toEqual([
      'dawarich.atlas.unresolved:names=Kosovo, Atlantis',
      'dawarich.atlas.window',
    ]);
  });

  it('FE-ATLAS2-DATA-154: without unresolved names only the window note shows', async () => {
    vi.spyOn(dawarichRepo, 'atlasSuggestions').mockResolvedValue({ ...atlas(), unresolved: [] });
    const { result } = renderHook(() => useDawarichAtlas({ initialTab: 'countries' }));
    await act(() => result.current.loadCountries());
    expect(dawarichNotes(result.current, echoT)).toEqual(['dawarich.atlas.window']);
  });

  it('FE-ATLAS2-DATA-155: a country can be unticked', async () => {
    vi.spyOn(dawarichRepo, 'atlasSuggestions').mockResolvedValue(atlas());
    const { result } = renderHook(() => useDawarichAtlas({ initialTab: 'countries' }));
    await act(() => result.current.loadCountries());
    act(() => result.current.togglePickedCountry('DE'));
    expect([...result.current.pickedCountries]).toEqual(['FR']);
    act(() => result.current.togglePickedCountry('DE'));
    expect(result.current.pickedCountries.has('DE')).toBe(true);
  });

  it('FE-ATLAS2-DATA-156: accepting marks the ticked countries, says how many and puts them on the map', async () => {
    vi.spyOn(dawarichRepo, 'atlasSuggestions').mockResolvedValue(atlas());
    const accept = vi.spyOn(dawarichRepo, 'acceptAtlasCountries').mockResolvedValue({ marked: 1 });
    const onChanged = vi.fn();
    const { result } = renderHook(() => useDawarichAtlas({ initialTab: 'countries', onChanged }));
    await act(() => result.current.loadCountries());
    act(() => result.current.togglePickedCountry('FR'));

    await act(() => result.current.confirmCountries());

    expect(accept).toHaveBeenCalledWith(['DE']);
    expect(toasts('success')).toEqual(['dawarich.atlas.accepted']);
    expect(result.current.offered.map((c) => c.countryCode)).toEqual(['FR']);
    expect(result.current.pickedCountries.size).toBe(0);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-DATA-157: nothing ticked, or offline, nothing is accepted', async () => {
    const accept = vi.spyOn(dawarichRepo, 'acceptAtlasCountries');
    vi.spyOn(dawarichRepo, 'atlasSuggestions').mockResolvedValue(atlas());
    const { result } = renderHook(() => useDawarichAtlas({ initialTab: 'countries' }));
    await act(() => result.current.confirmCountries());
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();

    await act(() => result.current.loadCountries());
    setForcedOffline(true);
    await act(() => result.current.confirmCountries());

    expect(accept).not.toHaveBeenCalled();
    expect(toasts('error')).toEqual(['dawarich.error.offline']);
  });

  it('FE-ATLAS2-DATA-158: a failed accept or load is reported and leaves the state as it was', async () => {
    const suggest = vi.spyOn(dawarichRepo, 'atlasSuggestions').mockRejectedValueOnce(new DawarichOfflineError());
    const { result } = renderHook(() => useDawarichAtlas({ initialTab: 'countries' }));
    await act(() => result.current.loadCountries());
    expect(result.current.countries).toBeNull();
    expect(result.current.loadingCountries).toBe(false);

    suggest.mockResolvedValueOnce(atlas());
    await act(() => result.current.loadCountries());
    vi.spyOn(dawarichRepo, 'acceptAtlasCountries').mockRejectedValue(new Error('boom'));
    await act(() => result.current.confirmCountries());

    expect(toasts('error')).toEqual(['dawarich.error.offline', 'dawarich.error.unknown']);
    expect(result.current.pickedCountries.size).toBe(2);
    expect(result.current.writing).toBe(false);
  });
});

describe('the open tab', () => {
  it('FE-ATLAS2-DATA-159: run and confirm follow the open tab', async () => {
    const scanSpy = vi.spyOn(dawarichRepo, 'bucketScan').mockResolvedValue(scan());
    const suggest = vi.spyOn(dawarichRepo, 'atlasSuggestions').mockResolvedValue(atlas());
    const confirm = vi.spyOn(dawarichRepo, 'confirmBucketVisits').mockResolvedValue({ updated: 1 });
    const accept = vi.spyOn(dawarichRepo, 'acceptAtlasCountries').mockResolvedValue({ marked: 2 });
    const { result } = renderHook(() => useDawarichAtlas());

    act(() => {
      void result.current.run();
    });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(scanSpy).toHaveBeenCalledTimes(1);
    expect(suggest).not.toHaveBeenCalled();
    act(() => {
      void result.current.confirm();
    });
    await waitFor(() => expect(result.current.picked.size).toBe(0));
    expect(confirm).toHaveBeenCalled();

    act(() => result.current.setTab('countries'));
    expect(result.current.loaded).toBe(false);
    act(() => {
      void result.current.run();
    });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(suggest).toHaveBeenCalledTimes(1);
    act(() => {
      void result.current.confirm();
    });
    await waitFor(() => expect(result.current.pickedCountries.size).toBe(0));
    expect(accept).toHaveBeenCalledWith(['DE', 'FR']);
  });
});
