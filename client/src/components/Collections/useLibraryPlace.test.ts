// FE-COMP-LIBPLACE-001 to FE-COMP-LIBPLACE-005: one place as All places reads it, for the
// place view a list's place opens.
import { act, renderHook, waitFor } from '@testing-library/react';
import type { PlacesLibraryDetailResponse, PlacesLibraryKind } from '@trek/shared';
import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import { bothOrigins, libraryDetail, libraryEntry, listDetail } from '../../../tests/helpers/placesLibrary';
import { placesLibraryRepo } from '../../repo/placesLibraryRepo';
import { useLibraryPlace } from './useLibraryPlace';

type Props = { kind: PlacesLibraryKind; id: number | null; revision?: unknown };

function setup(initialProps: Props) {
  return renderHook((p: Props) => useLibraryPlace(p.kind, p.id, p.revision), { initialProps });
}

let detail: MockInstance<typeof placesLibraryRepo.detail>;

beforeEach(() => {
  vi.restoreAllMocks();
  detail = vi.spyOn(placesLibraryRepo, 'detail');
});

describe('useLibraryPlace', () => {
  it('FE-COMP-LIBPLACE-001: reads the place by its kind and id', async () => {
    const data = bothOrigins();
    detail.mockResolvedValue(data);
    const { result } = setup({ kind: 'list', id: 900 });
    expect(result.current.data).toBeNull();
    await waitFor(() => expect(result.current.data).toBe(data));
    expect(detail).toHaveBeenCalledWith('list', 900, expect.any(AbortSignal));
  });

  it('FE-COMP-LIBPLACE-002: without an id nothing is read and nothing shows', () => {
    const { result } = setup({ kind: 'list', id: null });
    expect(detail).not.toHaveBeenCalled();
    expect(result.current.data).toBeNull();
  });

  it('FE-COMP-LIBPLACE-003: offline or refused the tabs read as empty', async () => {
    detail.mockRejectedValue(new Error('offline'));
    const { result } = setup({ kind: 'list', id: 900 });
    await waitFor(() => expect(detail).toHaveBeenCalledTimes(1));
    expect(result.current.data).toBeNull();
  });

  it('FE-COMP-LIBPLACE-004: reload and a new revision of the place read it again, another place never shows the old one', async () => {
    const first = bothOrigins();
    const again = bothOrigins();
    const other = libraryDetail(libraryEntry({ key: 'list:901' }), [listDetail({ collection_place_id: 901 })]);
    detail.mockResolvedValueOnce(first).mockResolvedValueOnce(again);
    const { result, rerender } = setup({ kind: 'list', id: 900, revision: 'a' });
    await waitFor(() => expect(result.current.data).toBe(first));

    act(() => result.current.reload());
    await waitFor(() => expect(result.current.data).toBe(again));

    detail.mockResolvedValueOnce(first);
    rerender({ kind: 'list', id: 900, revision: 'b' });
    await waitFor(() => expect(detail).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(result.current.data).toBe(first));

    let answer: (value: PlacesLibraryDetailResponse) => void = () => undefined;
    detail.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    rerender({ kind: 'list', id: 901, revision: 'b' });
    // Until the other place is read, the old one is not passed off as it.
    expect(result.current.data).toBeNull();
    await act(async () => answer(other));
    expect(result.current.data).toBe(other);
  });

  it('FE-COMP-LIBPLACE-005: an answer for a place no longer open is dropped', async () => {
    let answer: (value: PlacesLibraryDetailResponse) => void = () => undefined;
    detail.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const { result, rerender } = setup({ kind: 'list', id: 900 });
    const signal = detail.mock.calls[0][2];
    rerender({ kind: 'list', id: null });
    expect(signal?.aborted).toBe(true);
    await act(async () => answer(bothOrigins()));
    expect(result.current.data).toBeNull();
  });
});
