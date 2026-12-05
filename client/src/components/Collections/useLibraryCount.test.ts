// FE-COMP-LIBCOUNT-001 to FE-COMP-LIBCOUNT-002: how many places All places holds, for its row beside the lists.
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { libraryEntry, libraryPage } from '../../../tests/helpers/placesLibrary';
import { placesLibraryRepo } from '../../repo/placesLibraryRepo';
import { useLibraryCount } from './useLibraryCount';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useLibraryCount', () => {
  it('FE-COMP-LIBCOUNT-001: reads the counts with one entry, and again when the lists change', async () => {
    const list = vi
      .spyOn(placesLibraryRepo, 'list')
      .mockResolvedValueOnce(libraryPage([libraryEntry()], { counts: { all: 7, trip: 2, list: 6 } }))
      .mockResolvedValueOnce(libraryPage([libraryEntry()], { counts: { all: 8, trip: 2, list: 7 } }));
    const first = [{ id: 1 }];
    const { result, rerender } = renderHook(({ lists }) => useLibraryCount(lists), { initialProps: { lists: first } });
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toEqual({ all: 7, saved: 6 }));
    expect(list).toHaveBeenCalledWith({ limit: 1 }, expect.any(AbortSignal));

    rerender({ lists: first });
    expect(list).toHaveBeenCalledTimes(1);
    rerender({ lists: [{ id: 1 }, { id: 2 }] });
    await waitFor(() => expect(result.current).toEqual({ all: 8, saved: 7 }));
  });

  it('FE-COMP-LIBCOUNT-002: a refused read shows no number', async () => {
    vi.spyOn(placesLibraryRepo, 'list').mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useLibraryCount([]));
    await waitFor(() => expect(placesLibraryRepo.list).toHaveBeenCalled());
    expect(result.current).toBeNull();
  });
});
