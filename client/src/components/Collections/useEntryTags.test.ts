// FE-COMP-ENTRYTAGS-001 to FE-COMP-ENTRYTAGS-011: the reader's own tags on a place of
// All places (PLC-21), behind the desktop sheet, the phone sheet and the tag filter.
import { act, renderHook, waitFor } from '@testing-library/react';
import type { PlacesLibraryEntry, Tag } from '@trek/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { libraryEntry } from '../../../tests/helpers/placesLibrary';
import { placeTagsRepo } from '../../repo/placeTagsRepo';
import { usePlaceTagsStore } from '../../store/placeTagsStore';
import type { TranslationFn } from '../../types';
import { matchTags, useEntryTags, usePersonalTags } from './useEntryTags';

const ws = vi.hoisted(() => ({ listeners: new Set<(event: Record<string, unknown>) => void>() }));
vi.mock('../../api/websocket', () => ({
  addListener: (fn: (event: Record<string, unknown>) => void) => ws.listeners.add(fn),
  removeListener: (fn: (event: Record<string, unknown>) => void) => ws.listeners.delete(fn),
}));

const toastError = vi.hoisted(() => vi.fn());
vi.mock('../shared/Toast', () => {
  const toast = { error: toastError, success: vi.fn(), warning: vi.fn(), info: vi.fn() };
  return { useToast: () => toast };
});

const t: TranslationFn = (key) => key;

const tag = (id: number, name: string): Tag => ({ id, user_id: 1, trip_id: null, name, color: '#aa0000' });
const BEACH = tag(1, 'Beach');
const COFFEE = tag(2, 'Coffee');
const WINE = tag(3, 'Wine');

function entryWith(tags: Tag[]): PlacesLibraryEntry {
  return libraryEntry({ key: 'trip:42', tags: tags.map(({ id, name, color }) => ({ id, name, color })) });
}

function mount(entry: PlacesLibraryEntry | null, onChanged = vi.fn()) {
  const hook = renderHook(() => useEntryTags({ entry, onChanged, t }));
  return { ...hook, onChanged };
}

beforeEach(() => {
  usePlaceTagsStore.setState({ tags: [BEACH, COFFEE, WINE], loaded: true });
  toastError.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
  ws.listeners.clear();
});

describe('matchTags', () => {
  it('FE-COMP-ENTRYTAGS-001: matches the trimmed, case folded query, and all tags for an empty one', () => {
    const all = [BEACH, COFFEE, WINE];
    expect(matchTags(all, '  ')).toEqual(all);
    expect(matchTags(all, '  ')).not.toBe(all);
    expect(matchTags(all, ' fF ')).toEqual([COFFEE]);
    expect(matchTags(all, 'zzz')).toEqual([]);
  });
});

describe('usePersonalTags', () => {
  it('FE-COMP-ENTRYTAGS-002: reads the tags once when they were not loaded yet', async () => {
    usePlaceTagsStore.setState({ tags: [], loaded: false });
    const list = vi.spyOn(placeTagsRepo, 'list').mockResolvedValue([WINE, BEACH]);
    const { result } = renderHook(() => usePersonalTags());
    await waitFor(() => expect(result.current).toEqual([BEACH, WINE]));
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('FE-COMP-ENTRYTAGS-003: loaded tags are not read again, and offline leaves the list empty', async () => {
    const list = vi.spyOn(placeTagsRepo, 'list');
    const { result } = renderHook(() => usePersonalTags());
    expect(result.current).toEqual([BEACH, COFFEE, WINE]);
    expect(list).not.toHaveBeenCalled();

    usePlaceTagsStore.setState({ tags: [], loaded: false });
    list.mockRejectedValue(new Error('offline'));
    const offline = renderHook(() => usePersonalTags());
    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(offline.result.current).toEqual([]);
  });

  it('FE-COMP-ENTRYTAGS-004: listens for tag changes from elsewhere while mounted', async () => {
    const list = vi.spyOn(placeTagsRepo, 'list').mockResolvedValue([COFFEE]);
    const { result, unmount } = renderHook(() => usePersonalTags());
    expect(ws.listeners.size).toBe(1);
    act(() => ws.listeners.forEach((fn) => fn({ type: 'tags:changed' })));
    await waitFor(() => expect(result.current).toEqual([COFFEE]));
    expect(list).toHaveBeenCalledTimes(1);
    unmount();
    expect(ws.listeners.size).toBe(0);
  });
});

describe('useEntryTags', () => {
  it('FE-COMP-ENTRYTAGS-005: offers what the place carries and the tags matching the search', () => {
    const { result } = mount(entryWith([COFFEE]));
    expect(result.current.all).toEqual([BEACH, COFFEE, WINE]);
    expect(result.current.assignedIds).toEqual([2]);
    expect(result.current.matches).toEqual([BEACH, COFFEE, WINE]);
    expect(result.current.canCreate).toBe(false);

    act(() => result.current.setQuery(' wi'));
    expect(result.current.matches).toEqual([WINE]);
    expect(result.current.canCreate).toBe(true);

    act(() => result.current.setQuery('  wINe '));
    expect(result.current.canCreate).toBe(false);
  });

  it('FE-COMP-ENTRYTAGS-006: an entry without tags, or none at all, carries nothing', () => {
    expect(mount(libraryEntry()).result.current.assigned).toEqual([]);
    expect(mount(null).result.current.assignedIds).toEqual([]);
  });

  it('FE-COMP-ENTRYTAGS-007: toggling puts a tag on or takes it off, then reports the change', async () => {
    const setForEntry = vi.spyOn(placeTagsRepo, 'setForEntry').mockResolvedValue(null);
    const { result, onChanged } = mount(entryWith([COFFEE]));
    await act(() => result.current.toggle(3));
    expect(setForEntry).toHaveBeenLastCalledWith('trip:42', [2, 3]);
    await act(() => result.current.toggle(2));
    expect(setForEntry).toHaveBeenLastCalledWith('trip:42', []);
    expect(onChanged).toHaveBeenCalledTimes(2);
    expect(result.current.busy).toBe(false);
  });

  it('FE-COMP-ENTRYTAGS-008: the typed name becomes a new tag on the place, and clears the search', async () => {
    const created = tag(9, 'Rooftop');
    const create = vi.spyOn(placeTagsRepo, 'create').mockResolvedValue(created);
    const setForEntry = vi.spyOn(placeTagsRepo, 'setForEntry').mockResolvedValue(null);
    const { result, onChanged } = mount(entryWith([COFFEE]));
    act(() => result.current.setQuery('  Rooftop '));
    await act(() => result.current.createAndAdd());
    expect(create).toHaveBeenCalledWith('Rooftop', undefined);
    expect(setForEntry).toHaveBeenCalledWith('trip:42', [2, 9]);
    expect(result.current.query).toBe('');
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('FE-COMP-ENTRYTAGS-009: a tag the place already carries is not put on twice, and an empty name or no entry makes none', async () => {
    const create = vi.spyOn(placeTagsRepo, 'create').mockResolvedValue(COFFEE);
    const setForEntry = vi.spyOn(placeTagsRepo, 'setForEntry').mockResolvedValue(null);
    const { result } = mount(entryWith([COFFEE]));
    act(() => result.current.setQuery('coffee bar'));
    await act(() => result.current.createAndAdd());
    expect(create).toHaveBeenCalledTimes(1);
    expect(setForEntry).not.toHaveBeenCalled();

    act(() => result.current.setQuery('   '));
    await act(() => result.current.createAndAdd());
    expect(create).toHaveBeenCalledTimes(1);

    const none = mount(null);
    act(() => none.result.current.setQuery('New'));
    await act(() => none.result.current.createAndAdd());
    await act(() => none.result.current.toggle(1));
    expect(create).toHaveBeenCalledTimes(1);
    expect(setForEntry).not.toHaveBeenCalled();
  });

  it('FE-COMP-ENTRYTAGS-010: renames with the trimmed name, skips a blank one, and deletes a tag everywhere', async () => {
    const update = vi.spyOn(placeTagsRepo, 'update').mockResolvedValue(tag(3, 'Natural wine'));
    const remove = vi.spyOn(placeTagsRepo, 'remove').mockResolvedValue(undefined);
    const { result, onChanged } = mount(entryWith([]));
    await act(() => result.current.rename(3, '  Natural wine '));
    expect(update).toHaveBeenCalledWith(3, { name: 'Natural wine' });
    await act(() => result.current.rename(3, '   '));
    expect(update).toHaveBeenCalledTimes(1);
    await act(() => result.current.destroy(1));
    expect(remove).toHaveBeenCalledWith(1);
    expect(usePlaceTagsStore.getState().tags.map((x) => x.name)).toEqual(['Coffee', 'Natural wine']);
    expect(onChanged).toHaveBeenCalledTimes(2);
  });

  it('FE-COMP-ENTRYTAGS-011: a refused change toasts the reason, reports nothing, and one change runs at a time', async () => {
    vi.spyOn(placeTagsRepo, 'setForEntry').mockRejectedValueOnce({ response: { data: { error: 'Nope' } } });
    const { result, onChanged } = mount(entryWith([]));
    await act(() => result.current.toggle(1));
    expect(toastError).toHaveBeenCalledWith('Nope');
    expect(onChanged).not.toHaveBeenCalled();

    vi.spyOn(placeTagsRepo, 'remove').mockRejectedValueOnce(new Error('down'));
    await act(() => result.current.destroy(1));
    expect(toastError).toHaveBeenLastCalledWith('common.error');

    let finish: () => void = () => undefined;
    const setForEntry = vi.spyOn(placeTagsRepo, 'setForEntry').mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve(null);
      })
    );
    setForEntry.mockClear();
    act(() => {
      void result.current.toggle(1);
    });
    expect(result.current.busy).toBe(true);
    await act(() => result.current.toggle(2));
    expect(setForEntry).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    await waitFor(() => expect(result.current.busy).toBe(false));
    expect(onChanged).toHaveBeenCalledTimes(1);
  });
});
