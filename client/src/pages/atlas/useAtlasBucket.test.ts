// FE-ATLAS2-DATA-170 to FE-ATLAS2-DATA-189: the Atlas bucket list - the add form
// with its place search and target month, deleting, and undoing a Dawarich tick.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildBucketItem } from '../../../tests/helpers/atlas';
import { atlasBucketRepo } from '../../repo/atlasBucketRepo';
import { atlasRepo } from '../../repo/atlasRepo';
import type { BucketItem } from './atlasModel';
import { useAtlasBucket } from './useAtlasBucket';

const toast = vi.hoisted(() => ({
  success: vi.fn<(message: string) => void>(),
  error: vi.fn<(message: string) => void>(),
}));
vi.mock('../../components/shared/Toast', () => ({ useToast: () => toast }));

const t = (key: string) => key;

function setup(list: BucketItem[] = []) {
  const hook = renderHook(() => useAtlasBucket({ t, placeLang: 'de' }));
  if (list.length) act(() => hook.result.current.setBucketList(list));
  return hook;
}

type Hook = ReturnType<typeof setup>['result'];

/** Fill the add form the way the user types into it. */
function fill(result: Hook, form: Partial<ReturnType<typeof useAtlasBucket>['bucketForm']>): void {
  act(() => result.current.setBucketForm((prev) => ({ ...prev, ...form })));
}

beforeEach(() => {
  toast.success.mockReset();
  toast.error.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('adding a wish', () => {
  it('FE-ATLAS2-DATA-170: a blank name sends nothing', async () => {
    const add = vi.spyOn(atlasRepo, 'addBucketItem');
    const { result } = setup();
    fill(result, { name: '   ' });
    await act(() => result.current.handleAddBucketItem());
    expect(add).not.toHaveBeenCalled();
  });

  it('FE-ATLAS2-DATA-171: a full form sends the trimmed fields, the target month, and resets once the wish is added', async () => {
    const created = buildBucketItem({ id: 9, name: 'Azores', country_code: null, lat: 38.7, lng: -27.2 });
    const add = vi.spyOn(atlasRepo, 'addBucketItem').mockResolvedValue(created);
    const old = buildBucketItem({ id: 1, name: 'Kyoto' });
    const { result } = setup([old]);
    act(() => result.current.setShowBucketAdd(true));
    act(() => result.current.setBucketSearch('azo'));
    fill(result, { name: '  Azores ', notes: ' whales ', lat: '38.7', lng: '-27.2', target_date: '2020-01' });
    act(() => result.current.setBucketPoiMonth(3));
    act(() => result.current.setBucketPoiYear(2027));

    await act(() => result.current.handleAddBucketItem());

    expect(add).toHaveBeenCalledWith({
      name: 'Azores',
      notes: 'whales',
      lat: 38.7,
      lng: -27.2,
      target_date: '2027-03',
    });
    expect(result.current.bucketList).toEqual([created, old]);
    expect(result.current.bucketForm).toEqual({ name: '', notes: '', lat: '', lng: '', target_date: '' });
    expect(result.current.bucketSearch).toBe('');
    expect(result.current.bucketPoiMonth).toBe(0);
    expect(result.current.bucketPoiYear).toBe(0);
    expect(result.current.showBucketAdd).toBe(false);
  });

  it('FE-ATLAS2-DATA-172: a year without a month targets the year alone', async () => {
    const add = vi.spyOn(atlasRepo, 'addBucketItem').mockResolvedValue(buildBucketItem({ id: 2 }));
    const { result } = setup();
    fill(result, { name: 'Lapland' });
    act(() => result.current.setBucketPoiYear(2028));
    await act(() => result.current.handleAddBucketItem());
    expect(add).toHaveBeenCalledWith({ name: 'Lapland', target_date: '2028' });
  });

  it('FE-ATLAS2-DATA-173: without a picked year the typed target date is used; without both, none is sent', async () => {
    const add = vi.spyOn(atlasRepo, 'addBucketItem').mockResolvedValue(buildBucketItem({ id: 3 }));
    const { result } = setup();
    fill(result, { name: 'Iceland', target_date: '2029-06' });
    act(() => result.current.setBucketPoiMonth(4));
    await act(() => result.current.handleAddBucketItem());
    expect(add).toHaveBeenLastCalledWith({ name: 'Iceland', target_date: '2029-06' });

    fill(result, { name: 'Faroe', lat: '62', lng: '' });
    await act(() => result.current.handleAddBucketItem());
    // Half a coordinate pair is no coordinate.
    expect(add).toHaveBeenLastCalledWith({ name: 'Faroe' });
  });

  it('FE-ATLAS2-DATA-174: a wish already on the list is refused before sending, and the form stays filled', async () => {
    const add = vi.spyOn(atlasRepo, 'addBucketItem');
    const { result } = setup([buildBucketItem({ id: 1, name: 'Azores', country_code: null, lat: 38.7, lng: -27.2 })]);
    fill(result, { name: 'azores', lat: '38.7', lng: '-27.2' });

    await act(() => result.current.handleAddBucketItem());

    expect(add).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('atlas.bucketDuplicate');
    expect(result.current.bucketForm.name).toBe('azores');
  });

  it('FE-ATLAS2-DATA-175: a duplicate the server finds (409) says so', async () => {
    vi.spyOn(atlasRepo, 'addBucketItem').mockRejectedValue({ response: { status: 409, data: { error: 'dup' } } });
    const { result } = setup();
    fill(result, { name: 'Azores' });
    await act(() => result.current.handleAddBucketItem());
    expect(toast.error).toHaveBeenCalledWith('atlas.bucketDuplicate');
    expect(result.current.bucketForm.name).toBe('Azores');
  });

  it('FE-ATLAS2-DATA-176: another failure shows the server text, or the common error', async () => {
    const add = vi.spyOn(atlasRepo, 'addBucketItem');
    const { result } = setup();
    fill(result, { name: 'Azores' });

    add.mockRejectedValueOnce({ response: { status: 500, data: { error: 'Server broke' } } });
    await act(() => result.current.handleAddBucketItem());
    add.mockRejectedValueOnce({ response: { status: 500 } });
    await act(() => result.current.handleAddBucketItem());

    expect(toast.error.mock.calls.map((c) => c[0])).toEqual(['Server broke', 'common.error']);
    expect(result.current.bucketList).toEqual([]);
  });
});

describe('deleting and undoing', () => {
  it('FE-ATLAS2-DATA-177: a deleted wish leaves the list', async () => {
    const del = vi.spyOn(atlasRepo, 'deleteBucketItem').mockResolvedValue(undefined);
    const { result } = setup([buildBucketItem({ id: 1 }), buildBucketItem({ id: 2, name: 'Lima' })]);
    await act(() => result.current.handleDeleteBucketItem(1));
    expect(del).toHaveBeenCalledWith(1);
    expect(result.current.bucketList.map((i) => i.id)).toEqual([2]);
  });

  it('FE-ATLAS2-DATA-178: a failed delete keeps the wish and says why', async () => {
    vi.spyOn(atlasRepo, 'deleteBucketItem').mockRejectedValue(new Error('offline queue full'));
    const { result } = setup([buildBucketItem({ id: 1 })]);
    await act(() => result.current.handleDeleteBucketItem(1));
    expect(result.current.bucketList).toHaveLength(1);
    expect(toast.error).toHaveBeenCalledWith('offline queue full');
  });

  it('FE-ATLAS2-DATA-179: undoing a Dawarich tick clears the visit and keeps the wish', async () => {
    const clear = vi.spyOn(atlasBucketRepo, 'clearVisit').mockResolvedValue(undefined);
    const reached = buildBucketItem({ id: 1, visited_at: '2026-04-02', visited_source: 'dawarich' });
    const other = buildBucketItem({ id: 2, visited_at: '2025-01-01', visited_source: 'manual' });
    const { result } = setup([reached, other]);

    await act(() => result.current.handleClearBucketVisit(1));

    expect(clear).toHaveBeenCalledWith(1);
    expect(result.current.bucketList[0]).toMatchObject({ id: 1, visited_at: null, visited_source: null });
    expect(result.current.bucketList[1]).toBe(other);
  });

  it('FE-ATLAS2-DATA-180: a failed undo leaves the tick and says so', async () => {
    vi.spyOn(atlasBucketRepo, 'clearVisit').mockRejectedValue({ response: { data: { error: 'Not yours' } } });
    const reached = buildBucketItem({ id: 1, visited_at: '2026-04-02', visited_source: 'dawarich' });
    const { result } = setup([reached]);
    await act(() => result.current.handleClearBucketVisit(1));
    expect(result.current.bucketList[0]).toBe(reached);
    expect(toast.error).toHaveBeenCalledWith('Not yours');
  });
});

describe('the place search', () => {
  it('FE-ATLAS2-DATA-181: an empty search asks nothing', async () => {
    const search = vi.spyOn(atlasBucketRepo, 'searchPlaces');
    const { result } = setup();
    act(() => result.current.setBucketSearch('  '));
    await act(() => result.current.handleBucketPoiSearch());
    expect(search).not.toHaveBeenCalled();
  });

  it('FE-ATLAS2-DATA-182: a search shows its hits in the place language and is busy while it runs', async () => {
    let finish!: (hits: Array<{ name: string }>) => void;
    const search = vi.spyOn(atlasBucketRepo, 'searchPlaces').mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const { result } = setup();
    act(() => result.current.setBucketSearch('azores'));

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.handleBucketPoiSearch();
    });
    expect(result.current.bucketSearching).toBe(true);
    await act(async () => {
      finish([{ name: 'Azores' }]);
      await pending;
    });

    expect(search).toHaveBeenCalledWith('azores', 'de');
    expect(result.current.bucketSearchResults).toEqual([{ name: 'Azores' }]);
    expect(result.current.bucketSearching).toBe(false);
  });

  it('FE-ATLAS2-DATA-183: a failed search says so and stops being busy', async () => {
    vi.spyOn(atlasBucketRepo, 'searchPlaces').mockRejectedValue('nope');
    const { result } = setup();
    act(() => result.current.setBucketSearch('azores'));
    await act(() => result.current.handleBucketPoiSearch());
    expect(toast.error).toHaveBeenCalledWith('common.error');
    expect(result.current.bucketSearching).toBe(false);
  });

  it('FE-ATLAS2-DATA-184: picking a hit fills the form, keeps the notes and clears the search', () => {
    const { result } = setup();
    fill(result, { notes: 'go in May', target_date: '2027-05' });
    act(() => result.current.setBucketSearch('azo'));
    act(() => result.current.setBucketSearchResults([{ name: 'Azores' }]));

    act(() => result.current.handleSelectBucketPoi({ name: 'Azores', lat: 38.7, lng: -27.2, address: 'Portugal' }));

    expect(result.current.bucketForm).toEqual({
      name: 'Azores',
      notes: 'go in May',
      lat: '38.7',
      lng: '-27.2',
      target_date: '',
      address: 'Portugal',
    });
    expect(result.current.bucketSearchResults).toEqual([]);
    expect(result.current.bucketSearch).toBe('');
  });

  it('FE-ATLAS2-DATA-185: a hit without a name takes the search text, and missing fields stay empty', () => {
    const { result } = setup();
    act(() => result.current.setBucketSearch('somewhere'));
    act(() => result.current.handleSelectBucketPoi({ address: null }));
    expect(result.current.bucketForm).toEqual({
      name: 'somewhere',
      notes: '',
      lat: '',
      lng: '',
      target_date: '',
      address: undefined,
    });
  });

  it('FE-ATLAS2-DATA-186: resetting the add form empties it and closes it', () => {
    const { result } = setup();
    act(() => result.current.setShowBucketAdd(true));
    fill(result, { name: 'X', notes: 'y' });
    act(() => result.current.setBucketSearch('x'));
    act(() => result.current.setBucketSearchResults([{ name: 'X' }]));
    act(() => result.current.setBucketPoiMonth(2));
    act(() => result.current.setBucketPoiYear(2030));

    act(() => result.current.resetBucketAdd());

    expect(result.current).toMatchObject({
      showBucketAdd: false,
      bucketForm: { name: '', notes: '', lat: '', lng: '', target_date: '' },
      bucketSearch: '',
      bucketSearchResults: [],
      bucketPoiMonth: 0,
      bucketPoiYear: 0,
    });
  });
});
