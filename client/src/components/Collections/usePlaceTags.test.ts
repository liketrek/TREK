// FE-COMP-PLACETAGS-001 to FE-COMP-PLACETAGS-010: the tags a place carries from each of
// its lists and trips (PLC-21), for the desktop card and the phone card.
import { act, renderHook } from '@testing-library/react';
import type { PlacesLibraryDetailResponse } from '@trek/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  libraryDetail,
  libraryEntry,
  listDetail,
  listOrigin,
  tripDetail,
  tripOrigin,
} from '../../../tests/helpers/placesLibrary';
import { placesLibraryRepo } from '../../repo/placesLibraryRepo';
import { matchTags, tagGroups, usePlaceTags, type PlaceTag } from './usePlaceTags';

const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock('../shared/Toast', () => ({ useToast: () => toast }));

const t = (k: string) => k;

const COFFEE = { id: 3, name: 'Coffee', color: '#aa0000' };
const VIEW = { id: 4, name: 'View', color: null };
const LATE = { id: 8, name: 'Late', color: '#00aa00' };

/** The Colosseum in the list "Favourites" with Coffee on it and in the trip "Rome 2026" with coffee and Late. */
function tagged(): PlacesLibraryDetailResponse {
  const entry = libraryEntry({ origins: [tripOrigin(), listOrigin()] });
  return libraryDetail(entry, [
    tripDetail({
      tags: [{ id: 7, name: 'coffee', color: null }, LATE],
      available_tags: [{ id: 7, name: 'coffee', color: null }, LATE],
      can_edit_tags: false,
    }),
    listDetail({ labels: [COFFEE], available_tags: [COFFEE, VIEW], can_edit_tags: true }),
  ]);
}

function setup(data: PlacesLibraryDetailResponse | null = tagged()) {
  const onChanged = vi.fn();
  const hook = renderHook(() => usePlaceTags({ data, onChanged, t }));
  return { ...hook, onChanged };
}

beforeEach(() => {
  vi.restoreAllMocks();
  for (const fn of Object.values(toast)) fn.mockReset();
});

describe('tagGroups', () => {
  it('FE-COMP-PLACETAGS-001: one group per list and per trip, the lists first, each with where to write', () => {
    const groups = tagGroups(tagged());
    expect(groups.map((g) => [g.key, g.kind, g.source, g.canEdit])).toEqual([
      ['list:900', 'list', 'Favourites', true],
      ['trip:42', 'trip', 'Rome 2026', false],
    ]);
    expect(groups[0].ref).toEqual({ kind: 'list', collection_id: 9, collection_place_id: 900 });
    expect(groups[1].ref).toEqual({ kind: 'trip', trip_id: 5, place_id: 42 });
    expect(groups[0].assigned).toEqual([COFFEE]);
    expect(groups[0].available).toEqual([COFFEE, VIEW]);
    expect(groups[1].assigned).toEqual([{ id: 7, name: 'coffee', color: null }, LATE]);
  });

  it('FE-COMP-PLACETAGS-002: nothing open gives no groups, and a missing colour reads as none', () => {
    expect(tagGroups(null)).toEqual([]);
    const entry = libraryEntry({ origins: [listOrigin()] });
    const bare = { id: 1, name: 'Bare' } as unknown as PlaceTag;
    const [group] = tagGroups(libraryDetail(entry, [listDetail({ labels: [bare], available_tags: [] })]));
    expect(group.assigned).toEqual([{ id: 1, name: 'Bare', color: null }]);
  });
});

describe('matchTags', () => {
  it('FE-COMP-PLACETAGS-003: matches the trimmed, case folded query inside the name, all for an empty one', () => {
    const tags = [COFFEE, VIEW, LATE];
    expect(matchTags(tags, '   ')).toEqual(tags);
    expect(matchTags(tags, ' fF ')).toEqual([COFFEE]);
    expect(matchTags(tags, 'e')).toEqual([COFFEE, VIEW, LATE]);
    expect(matchTags(tags, 'zz')).toEqual([]);
    // A copy, so the caller may sort it without touching the group.
    expect(matchTags(tags, '')).not.toBe(tags);
  });
});

describe('usePlaceTags', () => {
  it('FE-COMP-PLACETAGS-004: counts every tag name once, whatever its case or how many groups give it', () => {
    const { result } = setup();
    expect(result.current.total).toBe(2);
    expect(result.current.groups).toHaveLength(2);
    expect(setup(null).result.current.total).toBe(0);
  });

  it('FE-COMP-PLACETAGS-005: one picker is open at a time, its search starts empty and narrows the group', () => {
    const { result } = setup();
    expect(result.current.openKey).toBeNull();
    expect(result.current.matches).toEqual([]);
    expect(result.current.canCreate).toBe(false);

    act(() => result.current.openPicker('list:900'));
    expect(result.current.matches).toEqual([COFFEE, VIEW]);
    act(() => result.current.setQuery('vi'));
    expect(result.current.matches).toEqual([VIEW]);

    act(() => result.current.openPicker('trip:42'));
    expect(result.current.openKey).toBe('trip:42');
    expect(result.current.query).toBe('');
    expect(result.current.matches).toHaveLength(2);
  });

  it('FE-COMP-PLACETAGS-006: a new name may be made, one the group already has in any case may not', () => {
    const { result } = setup();
    act(() => result.current.openPicker('list:900'));
    act(() => result.current.setQuery('  '));
    expect(result.current.canCreate).toBe(false);
    act(() => result.current.setQuery(' COFFEE '));
    expect(result.current.canCreate).toBe(false);
    act(() => result.current.setQuery('Wine'));
    expect(result.current.canCreate).toBe(true);
  });

  it('FE-COMP-PLACETAGS-007: a tick puts the tag on, a second takes it off, both as the whole set, then reads again', async () => {
    const setTags = vi.spyOn(placesLibraryRepo, 'setOriginTags').mockResolvedValue(undefined);
    const { result, onChanged } = setup();
    const list = result.current.groups[0];
    await act(() => result.current.toggle(list, VIEW.id));
    expect(setTags).toHaveBeenLastCalledWith(list.ref, [COFFEE.id, VIEW.id]);
    await act(() => result.current.toggle(list, COFFEE.id));
    expect(setTags).toHaveBeenLastCalledWith(list.ref, []);
    expect(onChanged).toHaveBeenCalledTimes(2);
    expect(result.current.busy).toBe(false);
  });

  it('FE-COMP-PLACETAGS-008: a refused change says why and reads nothing again', async () => {
    vi.spyOn(placesLibraryRepo, 'setOriginTags').mockRejectedValue({ response: { data: { error: 'No access' } } });
    const { result, onChanged } = setup();
    await act(() => result.current.toggle(result.current.groups[0], VIEW.id));
    expect(toast.error).toHaveBeenCalledWith('No access');
    expect(onChanged).not.toHaveBeenCalled();
    expect(result.current.busy).toBe(false);

    vi.spyOn(placesLibraryRepo, 'setOriginTags').mockRejectedValue(new Error('down'));
    await act(() => result.current.toggle(result.current.groups[0], VIEW.id));
    expect(toast.error).toHaveBeenLastCalledWith('common.error');
  });

  it('FE-COMP-PLACETAGS-009: the typed name becomes a tag of the open list and goes straight on the place', async () => {
    const create = vi
      .spyOn(placesLibraryRepo, 'createOriginTag')
      .mockResolvedValue({ id: 11, name: 'Wine', color: null });
    const setTags = vi.spyOn(placesLibraryRepo, 'setOriginTags').mockResolvedValue(undefined);
    const { result, onChanged } = setup();
    act(() => result.current.openPicker('list:900'));
    act(() => result.current.setQuery(' Wine '));
    await act(() => result.current.createAndAdd());
    expect(create).toHaveBeenCalledWith({ kind: 'list', collection_id: 9, collection_place_id: 900 }, { name: 'Wine' });
    expect(setTags).toHaveBeenCalledWith({ kind: 'list', collection_id: 9, collection_place_id: 900 }, [COFFEE.id, 11]);
    expect(result.current.query).toBe('');
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('FE-COMP-PLACETAGS-010: without an open picker or a name nothing is made', async () => {
    const create = vi.spyOn(placesLibraryRepo, 'createOriginTag');
    const { result } = setup();
    await act(() => result.current.createAndAdd());
    act(() => result.current.openPicker('list:900'));
    await act(() => result.current.createAndAdd());
    expect(create).not.toHaveBeenCalled();
  });
});
