// FE-COMP-PLACEEDIT-001 to FE-COMP-PLACEEDIT-010: editing a place of All places in one of
// its copies, for the desktop dialog and the phone sheet.
import { act, renderHook } from '@testing-library/react';
import type { PlacesLibraryDetailResponse } from '@trek/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  libraryDetail,
  libraryEntry,
  libraryInfo,
  listDetail,
  listOrigin,
  tripDetail,
  tripOrigin,
} from '../../../tests/helpers/placesLibrary';
import { placesLibraryRepo } from '../../repo/placesLibraryRepo';
import { editTargets, patchOf, usePlaceEdit } from './usePlaceEdit';

const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock('../shared/Toast', () => ({ useToast: () => toast }));

const t = (k: string) => k;

const FOOD = { id: 3, name: 'Food', color: '#f00', icon: 'utensils' };

/** The Colosseum in a trip and in a list, each keeping its own copy of the facts. */
function copies(): PlacesLibraryDetailResponse {
  const entry = libraryEntry({ origins: [tripOrigin(), listOrigin()] });
  return libraryDetail(entry, [
    tripDetail({ info: libraryInfo({ name: 'Colosseo', lat: 41.89, lng: 12.49, description: 'Arena' }) }),
    listDetail({ info: libraryInfo({ name: 'Colosseum', category: FOOD, address: null, lat: null, lng: null }) }),
  ]);
}

const draft = (over: Partial<Parameters<typeof patchOf>[0]> = {}) => ({
  name: ' Arena ',
  categoryId: 3,
  address: '  ',
  lat: '41.9',
  lng: '12.5',
  description: ' Old ',
  ...over,
});

function setup(data: PlacesLibraryDetailResponse | null = copies()) {
  const onSaved = vi.fn();
  const hook = renderHook(() => usePlaceEdit({ data, onSaved, t }));
  return { ...hook, onSaved };
}

beforeEach(() => {
  vi.restoreAllMocks();
  for (const fn of Object.values(toast)) fn.mockReset();
});

describe('editTargets', () => {
  it('FE-COMP-PLACEEDIT-001: the copies the reader may change, the lists first, each with where it lives', () => {
    const targets = editTargets(copies());
    expect(targets.map((x) => [x.key, x.kind, x.source])).toEqual([
      ['list:900', 'list', 'Favourites'],
      ['trip:42', 'trip', 'Rome 2026'],
    ]);
    expect(targets[0].ref).toEqual({ kind: 'list', collection_place_id: 900 });
    expect(targets[1].ref).toEqual({ kind: 'trip', trip_id: 5, place_id: 42 });
    expect(targets[1].info.name).toBe('Colosseo');
  });

  it('FE-COMP-PLACEEDIT-002: a read-only trip and a list the reader may not change are not offered', () => {
    const entry = libraryEntry({ origins: [tripOrigin({ read_only: true }), listOrigin({ can_edit: false })] });
    expect(editTargets(libraryDetail(entry, [tripDetail(), listDetail()]))).toEqual([]);
    expect(editTargets(null)).toEqual([]);
  });
});

describe('patchOf', () => {
  it('FE-COMP-PLACEEDIT-003: trims the texts, empty ones become null, a full position goes along', () => {
    expect(patchOf(draft())).toEqual({
      name: 'Arena',
      category_id: 3,
      address: null,
      description: 'Old',
      lat: 41.9,
      lng: 12.5,
    });
  });

  it('FE-COMP-PLACEEDIT-004: both fields emptied clear the position, a half-typed one keeps the old one', () => {
    expect(patchOf(draft({ lat: ' ', lng: '' }))).toMatchObject({ lat: null, lng: null });
    const half = patchOf(draft({ lat: '41.9', lng: '' }));
    expect(half).not.toHaveProperty('lat');
    expect(half).not.toHaveProperty('lng');
    const garbled = patchOf(draft({ lat: 'north', lng: '12' }));
    expect(garbled).not.toHaveProperty('lat');
  });
});

describe('usePlaceEdit', () => {
  it('FE-COMP-PLACEEDIT-005: starts on the first list with its own facts as the draft', () => {
    const { result } = setup();
    expect(result.current.canEdit).toBe(true);
    expect(result.current.editing).toBe(false);
    expect(result.current.target?.key).toBe('list:900');
    act(() => result.current.start());
    expect(result.current.editing).toBe(true);
    expect(result.current.draft).toEqual({
      name: 'Colosseum',
      categoryId: 3,
      address: '',
      lat: '',
      lng: '',
      description: '',
    });
  });

  it('FE-COMP-PLACEEDIT-006: always edits the first copy the reader may edit, the server carries it to the others', () => {
    const { result } = setup();
    act(() => result.current.start());
    act(() => result.current.set('name', 'Typed'));
    expect(result.current.target?.key).toBe('list:900');
    expect(result.current).not.toHaveProperty('choose');
  });

  it('FE-COMP-PLACEEDIT-007: saving writes the copy where it lives, closes the form and reads the place again', async () => {
    const save = vi.spyOn(placesLibraryRepo, 'saveDetails').mockResolvedValue(undefined);
    const { result, onSaved } = setup();
    act(() => result.current.start());
    act(() => result.current.set('name', ' Arena '));
    await act(() => result.current.save());
    expect(save).toHaveBeenCalledWith(
      { kind: 'list', collection_place_id: 900 },
      { name: 'Arena', category_id: 3, address: null, description: null, lat: null, lng: null }
    );
    expect(result.current.editing).toBe(false);
    expect(result.current.draft).toBeNull();
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('FE-COMP-PLACEEDIT-008: an empty name is refused before anything is sent, a refused save keeps the form', async () => {
    const save = vi
      .spyOn(placesLibraryRepo, 'saveDetails')
      .mockRejectedValue({ response: { data: { error: 'Nope' } } });
    const { result, onSaved } = setup();
    act(() => result.current.start());
    act(() => result.current.set('name', '  '));
    await act(() => result.current.save());
    expect(toast.error).toHaveBeenLastCalledWith('places.nameRequired');
    expect(save).not.toHaveBeenCalled();

    act(() => result.current.set('name', 'Arena'));
    await act(() => result.current.save());
    expect(toast.error).toHaveBeenLastCalledWith('Nope');
    expect(result.current.editing).toBe(true);
    expect(result.current.saving).toBe(false);
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('FE-COMP-PLACEEDIT-009: cancel drops the draft, and a place without a copy to change cannot be edited', async () => {
    const { result } = setup();
    act(() => result.current.start());
    act(() => result.current.cancel());
    expect(result.current.editing).toBe(false);
    expect(result.current.draft).toBeNull();

    const save = vi.spyOn(placesLibraryRepo, 'saveDetails');
    const locked = setup(
      libraryDetail(libraryEntry({ origins: [tripOrigin({ read_only: true })] }), [tripDetail()])
    ).result;
    expect(locked.current.canEdit).toBe(false);
    expect(locked.current.target).toBeNull();
    act(() => locked.current.start());
    expect(locked.current.editing).toBe(false);
    await act(() => locked.current.save());
    expect(save).not.toHaveBeenCalled();
  });

  it('FE-COMP-PLACEEDIT-010: a form left open closes when another place opens, so its draft is not saved there', async () => {
    const save = vi.spyOn(placesLibraryRepo, 'saveDetails').mockResolvedValue(undefined);
    const first = copies();
    const other = copies();
    other.entry = { ...other.entry, key: 'trip:99' };
    const { result, rerender } = renderHook(({ data }) => usePlaceEdit({ data, onSaved: vi.fn(), t }), {
      initialProps: { data: first },
    });
    act(() => result.current.start());
    act(() => result.current.set('name', 'Typed for the first'));
    rerender({ data: other });
    expect(result.current.editing).toBe(false);
    expect(result.current.draft).toBeNull();
    await act(() => result.current.save());
    expect(save).not.toHaveBeenCalled();

    // The same place read again (after a save elsewhere) keeps the form open.
    act(() => result.current.start());
    rerender({ data: { ...other } });
    expect(result.current.editing).toBe(true);
  });
});
