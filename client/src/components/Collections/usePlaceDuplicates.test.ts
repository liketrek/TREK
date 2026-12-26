// FE-COMP-PLACEDUPES-001 to FE-COMP-PLACEDUPES-021: the logic behind the duplicates dialog and sheet.
import { act, renderHook, waitFor } from '@testing-library/react';
import type { PlacesLibraryDuplicate } from '@trek/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { duplicatePair, duplicateSide } from '../../../tests/helpers/placesLibrary';
import { OnlineOnlyError } from '../../repo/onlineOnly';
import { placeIdentitiesRepo } from '../../repo/placeIdentitiesRepo';
import { useSaveToCollectionStore } from '../../store/saveToCollectionStore';
import { pairKey, usePlaceDuplicates } from './usePlaceDuplicates';

// The toasts the hook shows, read through a module mock rather than the window hook.
const toastError = vi.hoisted(() => vi.fn());
vi.mock('../shared/Toast', () => {
  const toast = { error: toastError, success: vi.fn(), warning: vi.fn(), info: vi.fn() };
  return { useToast: () => toast };
});

vi.mock('../../repo/placeIdentitiesRepo', () => ({
  placeIdentitiesRepo: {
    duplicates: vi.fn(),
    merge: vi.fn(),
    dismiss: vi.fn(),
    undoMerge: vi.fn(),
  },
}));

const duplicates = vi.mocked(placeIdentitiesRepo.duplicates);
const merge = vi.mocked(placeIdentitiesRepo.merge);
const dismiss = vi.mocked(placeIdentitiesRepo.dismiss);
const undoMerge = vi.mocked(placeIdentitiesRepo.undoMerge);

// A stable function: the hook lists it in an effect's dependencies.
const t = (key: string) => key;

const PAIR = duplicatePair();
const OTHER_PAIR = duplicatePair({
  a: duplicateSide({ key: 'trip:7', name: 'Pantheon' }),
  b: duplicateSide({ key: 'trip:8', name: 'Pantheon Rome' }),
});

function page(pairs: PlacesLibraryDuplicate[], next_cursor: string | null = null) {
  return { duplicates: pairs, next_cursor };
}

function setup(active = true) {
  const onChanged = vi.fn();
  const hook = renderHook((p: { active: boolean }) => usePlaceDuplicates({ active: p.active, onChanged, t }), {
    initialProps: { active },
  });
  return { ...hook, onChanged };
}

/** Loads the hook with `pairs` and waits until it has settled. */
async function loaded(pairs: PlacesLibraryDuplicate[] = [PAIR, OTHER_PAIR], next: string | null = null) {
  duplicates.mockResolvedValue(page(pairs, next));
  const hook = setup();
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('pairKey', () => {
  it('FE-COMP-PLACEDUPES-001: names a pair by its two keys, the same either way round', () => {
    const swapped = { a: PAIR.b, b: PAIR.a };
    expect(pairKey(PAIR)).toBe('list:900|trip:42');
    expect(pairKey(swapped)).toBe(pairKey(PAIR));
    expect(pairKey(OTHER_PAIR)).not.toBe(pairKey(PAIR));
  });
});

describe('usePlaceDuplicates', () => {
  it('FE-COMP-PLACEDUPES-002: loads the suggested pairs and is loading until they arrive', async () => {
    duplicates.mockResolvedValue(page([PAIR, OTHER_PAIR]));
    const { result } = setup();
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.pairs).toEqual([PAIR, OTHER_PAIR]);
    expect(result.current.hasMore).toBe(false);
    expect(result.current.busy).toBeNull();
    expect(result.current.lastMerge).toBeNull();
    expect(duplicates).toHaveBeenCalledWith({}, expect.any(AbortSignal));
  });

  it('FE-COMP-PLACEDUPES-003: a next cursor means more pairs are waiting', async () => {
    const { result } = await loaded([PAIR], 'cursor-2');
    expect(result.current.hasMore).toBe(true);
  });

  it('FE-COMP-PLACEDUPES-004: while inactive nothing loads and nothing is loading', () => {
    const { result } = setup(false);
    expect(duplicates).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(false);
    expect(result.current.pairs).toEqual([]);
  });

  it('FE-COMP-PLACEDUPES-005: loads once it becomes active', async () => {
    duplicates.mockResolvedValue(page([PAIR]));
    const { result, rerender } = setup(false);
    expect(duplicates).not.toHaveBeenCalled();
    rerender({ active: true });
    await waitFor(() => expect(result.current.pairs).toEqual([PAIR]));
    expect(duplicates).toHaveBeenCalledTimes(1);
  });

  it('FE-COMP-PLACEDUPES-006: offline the list stays empty without an error toast', async () => {
    duplicates.mockRejectedValue(new OnlineOnlyError());
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.pairs).toEqual([]);
    expect(toastError).not.toHaveBeenCalled();
  });

  it('FE-COMP-PLACEDUPES-007: any other load failure empties the list and says so', async () => {
    duplicates.mockRejectedValue(new Error('boom'));
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.pairs).toEqual([]);
    expect(toastError).toHaveBeenCalledWith('common.error');
  });

  it('FE-COMP-PLACEDUPES-008: the server message is shown when the load is refused with one', async () => {
    duplicates.mockRejectedValue({ response: { data: { error: 'Not allowed' } } });
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(toastError).toHaveBeenCalledWith('Not allowed');
  });

  it('FE-COMP-PLACEDUPES-009: keeping side a merges a into b, drops the pair and reports the change', async () => {
    merge.mockResolvedValue({ merge_id: 11, entry: null });
    const { result, onChanged } = await loaded();
    await act(async () => {
      await result.current.merge(PAIR, 'a');
    });
    expect(merge).toHaveBeenCalledWith(PAIR.a.key, PAIR.b.key);
    expect(result.current.pairs).toEqual([OTHER_PAIR]);
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(result.current.lastMerge).toEqual({ id: 11, name: PAIR.a.name });
    expect(result.current.busy).toBeNull();
  });

  it('FE-COMP-PLACEDUPES-010: keeping side b leads with b and remembers its name for the undo', async () => {
    merge.mockResolvedValue({ merge_id: 12, entry: null });
    const { result } = await loaded();
    await act(async () => {
      await result.current.merge(PAIR, 'b');
    });
    expect(merge).toHaveBeenCalledWith(PAIR.b.key, PAIR.a.key);
    expect(result.current.lastMerge).toEqual({ id: 12, name: 'Colosseo' });
  });

  it('FE-COMP-PLACEDUPES-011: a failed merge keeps the pair, reports nothing changed and toasts', async () => {
    merge.mockRejectedValue(new Error('conflict'));
    const { result, onChanged } = await loaded();
    await act(async () => {
      await result.current.merge(PAIR, 'a');
    });
    expect(result.current.pairs).toEqual([PAIR, OTHER_PAIR]);
    expect(result.current.lastMerge).toBeNull();
    expect(result.current.busy).toBeNull();
    expect(onChanged).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledWith('common.error');
  });

  it('FE-COMP-PLACEDUPES-012: marks the pair busy while it merges and ignores a second click', async () => {
    let finish: (v: { merge_id: number; entry: null }) => void = () => undefined;
    merge.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const { result } = await loaded();
    act(() => {
      void result.current.merge(PAIR, 'a');
    });
    await waitFor(() => expect(result.current.busy).toBe(pairKey(PAIR)));
    await act(async () => {
      await result.current.merge(OTHER_PAIR, 'a');
      await result.current.dismiss(OTHER_PAIR);
    });
    expect(merge).toHaveBeenCalledTimes(1);
    expect(dismiss).not.toHaveBeenCalled();
    await act(async () => {
      finish({ merge_id: 1, entry: null });
    });
    await waitFor(() => expect(result.current.busy).toBeNull());
    expect(result.current.pairs).toEqual([OTHER_PAIR]);
  });

  it('FE-COMP-PLACEDUPES-013: "not the same place" dismisses the pair by both keys and drops it', async () => {
    dismiss.mockResolvedValue(undefined);
    const { result, onChanged } = await loaded();
    await act(async () => {
      await result.current.dismiss(OTHER_PAIR);
    });
    expect(dismiss).toHaveBeenCalledWith('trip:7', 'trip:8');
    expect(result.current.pairs).toEqual([PAIR]);
    expect(result.current.lastMerge).toBeNull();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('FE-COMP-PLACEDUPES-014: a failed dismiss keeps the pair and toasts the server message', async () => {
    dismiss.mockRejectedValue({ response: { data: { error: 'Gone' } } });
    const { result, onChanged } = await loaded();
    await act(async () => {
      await result.current.dismiss(PAIR);
    });
    expect(result.current.pairs).toEqual([PAIR, OTHER_PAIR]);
    expect(onChanged).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledWith('Gone');
  });

  it('FE-COMP-PLACEDUPES-015: undo takes the last merge back, clears it and reloads the pairs', async () => {
    merge.mockResolvedValue({ merge_id: 11, entry: null });
    undoMerge.mockResolvedValue(undefined);
    const { result, onChanged } = await loaded();
    await act(async () => {
      await result.current.merge(PAIR, 'a');
    });
    expect(onChanged).toHaveBeenCalledTimes(1);
    duplicates.mockResolvedValue(page([PAIR, OTHER_PAIR]));
    await act(async () => {
      await result.current.undo();
    });
    expect(undoMerge).toHaveBeenCalledWith(11);
    expect(result.current.lastMerge).toBeNull();
    expect(onChanged).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(result.current.pairs).toEqual([PAIR, OTHER_PAIR]));
    expect(duplicates).toHaveBeenCalledTimes(2);
    expect(result.current.busy).toBeNull();
  });

  it('FE-COMP-PLACEDUPES-016: undo without a merge does nothing', async () => {
    const { result, onChanged } = await loaded();
    await act(async () => {
      await result.current.undo();
    });
    expect(undoMerge).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('FE-COMP-PLACEDUPES-017: a failed undo keeps the merge to try again and toasts', async () => {
    merge.mockResolvedValue({ merge_id: 11, entry: null });
    undoMerge.mockRejectedValue(new Error('nope'));
    const { result, onChanged } = await loaded();
    await act(async () => {
      await result.current.merge(PAIR, 'a');
    });
    await act(async () => {
      await result.current.undo();
    });
    expect(result.current.lastMerge).toEqual({ id: 11, name: PAIR.a.name });
    expect(result.current.busy).toBeNull();
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(duplicates).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledWith('common.error');
  });

  it('FE-COMP-PLACEDUPES-018: reload asks the server for the pairs again', async () => {
    const { result } = await loaded([PAIR]);
    duplicates.mockResolvedValue(page([OTHER_PAIR], 'more'));
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.pairs).toEqual([OTHER_PAIR]));
    expect(result.current.hasMore).toBe(true);
    expect(duplicates).toHaveBeenCalledTimes(2);
  });

  it('FE-COMP-PLACEDUPES-020: a burst of changes to the places reads the pairs again once, the old ones standing', async () => {
    const { result } = await loaded([PAIR]);
    duplicates.mockResolvedValue(page([PAIR, OTHER_PAIR]));
    act(() => useSaveToCollectionStore.getState().bumpVersion());
    act(() => useSaveToCollectionStore.getState().bumpVersion());
    expect(result.current.pairs).toEqual([PAIR]);
    expect(result.current.loading).toBe(false);
    await waitFor(() => expect(result.current.pairs).toEqual([PAIR, OTHER_PAIR]));
    expect(duplicates).toHaveBeenCalledTimes(2);
  });

  it('FE-COMP-PLACEDUPES-021: an answer from before a dismissal does not bring the pair back', async () => {
    dismiss.mockResolvedValue(undefined);
    const { result } = await loaded();
    let answer: (v: ReturnType<typeof page>) => void = () => undefined;
    duplicates.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      })
    );
    act(() => result.current.reload());
    await act(async () => {
      await result.current.dismiss(PAIR);
    });
    await act(async () => {
      answer(page([PAIR, OTHER_PAIR]));
    });
    expect(result.current.pairs).toEqual([OTHER_PAIR]);
  });

  it('FE-COMP-PLACEDUPES-019: an answer that arrives after unmounting is ignored', async () => {
    let answer: (v: ReturnType<typeof page>) => void = () => undefined;
    duplicates.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      })
    );
    const { result, unmount } = setup();
    unmount();
    await act(async () => {
      answer(page([PAIR]));
    });
    expect(result.current.pairs).toEqual([]);
  });
});
