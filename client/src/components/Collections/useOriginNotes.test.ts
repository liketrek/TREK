// FE-COMP-ORIGINNOTES-001 to FE-COMP-ORIGINNOTES-011: each trip's and list's own notes on a place of All places.
import { act, renderHook } from '@testing-library/react';
import type { PlacesLibraryDetailResponse } from '@trek/shared';
import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import {
  libraryDetail,
  libraryEntry,
  listDetail,
  listOrigin,
  tripDetail,
  tripOrigin,
} from '../../../tests/helpers/placesLibrary';
import { placesLibraryRepo } from '../../repo/placesLibraryRepo';
import { notesOf, useOriginNotes } from './useOriginNotes';

const toastError = vi.hoisted(() => vi.fn());
vi.mock('../shared/Toast', () => {
  const toast = { error: toastError, success: vi.fn(), warning: vi.fn(), info: vi.fn() };
  return { useToast: () => toast };
});

const t = (key: string) => key;

/** A trip place with a note, a trip place without one and a saved place without one, all writable. */
function threeOrigins(over: { tripNotes?: string | null; canEditSecond?: boolean } = {}): PlacesLibraryDetailResponse {
  const entry = libraryEntry({
    origins: [
      tripOrigin(),
      tripOrigin({ trip_id: 6, trip_title: 'Lazio', place_id: 43, can_edit: over.canEditSecond ?? true }),
      listOrigin(),
    ],
  });
  return libraryDetail(entry, [
    tripDetail({ notes: over.tripNotes === undefined ? 'Buy tickets online' : over.tripNotes }),
    tripDetail({ place_id: 43 }),
    listDetail(),
  ]);
}

let saveNotes: MockInstance<typeof placesLibraryRepo.saveNotes>;

beforeEach(() => {
  toastError.mockReset();
  vi.restoreAllMocks();
  saveNotes = vi.spyOn(placesLibraryRepo, 'saveNotes').mockResolvedValue(undefined);
});

function setup(data: PlacesLibraryDetailResponse | null = threeOrigins()) {
  const onSaved = vi.fn();
  const hook = renderHook(() => useOriginNotes({ data, onSaved, t }));
  return { ...hook, onSaved };
}

describe('notesOf', () => {
  it('FE-COMP-ORIGINNOTES-001: nothing open gives no notes', () => {
    expect(notesOf(null)).toEqual([]);
  });

  it('FE-COMP-ORIGINNOTES-002: the trips come first, then the lists, each named by where it lives', () => {
    const notes = notesOf(threeOrigins());
    expect(notes.map((n) => [n.key, n.kind, n.source, n.text, n.canEdit])).toEqual([
      ['trip:42', 'trip', 'Rome 2026', 'Buy tickets online', true],
      ['trip:43', 'trip', 'Lazio', '', true],
      ['list:900', 'list', 'Favourites', '', true],
    ]);
  });

  it('FE-COMP-ORIGINNOTES-003: an empty note stays out where the reader could not write one, a written one stays', () => {
    const entry = libraryEntry({ origins: [tripOrigin({ can_edit: false }), listOrigin({ can_edit: false })] });
    const data = libraryDetail(entry, [tripDetail({ notes: '  ' }), listDetail({ notes: 'Ask for Marco' })]);
    expect(notesOf(data).map((n) => [n.key, n.canEdit])).toEqual([['list:900', false]]);
  });

  it('FE-COMP-ORIGINNOTES-004: each note saves where it lives', async () => {
    const [trip, , list] = notesOf(threeOrigins());
    await trip.save('New');
    expect(saveNotes).toHaveBeenLastCalledWith({ kind: 'trip', trip_id: 5, place_id: 42 }, 'New');
    await list.save(null);
    expect(saveNotes).toHaveBeenLastCalledWith({ kind: 'list', collection_place_id: 900 }, null);
  });
});

describe('useOriginNotes', () => {
  it('FE-COMP-ORIGINNOTES-005: shows the written notes and offers the empty writable ones as targets', () => {
    const { result } = setup();
    expect(result.current.notes.map((n) => n.key)).toEqual(['trip:42']);
    expect(result.current.targets.map((n) => n.key)).toEqual(['trip:43', 'list:900']);
    expect(result.current.editing).toBeNull();
    expect(result.current.choosing).toBe(false);
  });

  it('FE-COMP-ORIGINNOTES-006: "+ Note" with several targets asks where, and toggles the choice', () => {
    const { result } = setup();
    act(() => result.current.add());
    expect(result.current.choosing).toBe(true);
    act(() => result.current.add());
    expect(result.current.choosing).toBe(false);
  });

  it('FE-COMP-ORIGINNOTES-007: "+ Note" with one target opens it straight away', () => {
    const { result } = setup(threeOrigins({ canEditSecond: false }));
    // The second trip is read only, and the list is the one place left.
    expect(result.current.targets.map((n) => n.key)).toEqual(['list:900']);
    act(() => result.current.add());
    expect(result.current.editing).toBe('list:900');
    expect(result.current.choosing).toBe(false);
    // The note being written shows and is no target any more.
    expect(result.current.notes.map((n) => n.key)).toEqual(['trip:42', 'list:900']);
    expect(result.current.targets).toEqual([]);
  });

  it('FE-COMP-ORIGINNOTES-008: editing starts from the stored text, cancel leaves it', () => {
    const { result } = setup();
    act(() => result.current.add());
    act(() => result.current.edit(result.current.notes[0]));
    expect(result.current.choosing).toBe(false);
    expect(result.current.editing).toBe('trip:42');
    expect(result.current.draft).toBe('Buy tickets online');
    act(() => result.current.setDraft('Changed'));
    act(() => result.current.cancel());
    expect(result.current.editing).toBeNull();
    expect(saveNotes).not.toHaveBeenCalled();
  });

  it('FE-COMP-ORIGINNOTES-009: saving stores the draft, closes the editor and reads the place again', async () => {
    const { result, onSaved } = setup();
    act(() => result.current.edit(result.current.targets[1]));
    act(() => result.current.setDraft('Bring water'));
    await act(async () => {
      await result.current.save();
    });
    expect(saveNotes).toHaveBeenCalledWith({ kind: 'list', collection_place_id: 900 }, 'Bring water');
    expect(result.current.editing).toBeNull();
    expect(result.current.busy).toBe(false);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('FE-COMP-ORIGINNOTES-010: a blank draft clears the note, and nothing saves without an open editor', async () => {
    const { result, onSaved } = setup();
    await act(async () => {
      await result.current.save();
    });
    expect(saveNotes).not.toHaveBeenCalled();
    act(() => result.current.edit(result.current.notes[0]));
    act(() => result.current.setDraft('   '));
    await act(async () => {
      await result.current.save();
    });
    expect(saveNotes).toHaveBeenCalledWith({ kind: 'trip', trip_id: 5, place_id: 42 }, null);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('FE-COMP-ORIGINNOTES-011: a refused save toasts the reason and keeps the editor open', async () => {
    saveNotes.mockRejectedValueOnce({ response: { data: { error: 'No access' } } });
    saveNotes.mockRejectedValueOnce(new Error('offline'));
    const { result, onSaved } = setup();
    act(() => result.current.edit(result.current.notes[0]));
    await act(async () => {
      await result.current.save();
    });
    expect(toastError).toHaveBeenLastCalledWith('No access');
    expect(result.current.editing).toBe('trip:42');
    expect(result.current.busy).toBe(false);
    await act(async () => {
      await result.current.save();
    });
    expect(toastError).toHaveBeenLastCalledWith('common.error');
    expect(onSaved).not.toHaveBeenCalled();
  });
});
