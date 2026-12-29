// FE-PAGE-PLACENUM-001 to FE-PAGE-PLACENUM-011: the numbers of the Places page (each list, All places,
// All saved, possible duplicates) after every kind of change, over the real stores and a small fake server.
import { act, renderHook, waitFor } from '@testing-library/react';
import type { Collection, CollectionPlace } from '@trek/shared';
import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { duplicatePair, libraryPage } from '../../../tests/helpers/placesLibrary';
import { resetAllStores } from '../../../tests/helpers/store';
import { collectionsApi } from '../../api/collections';
import { useAddPlaceToCollection } from '../../components/Collections/useAddPlaceToCollection';
import { usePlaceDuplicates } from '../../components/Collections/usePlaceDuplicates';
import { usePlacesLibrary } from '../../components/Collections/usePlacesLibrary';
import { TranslationProvider } from '../../i18n';
import { placeIdentitiesRepo } from '../../repo/placeIdentitiesRepo';
import { placesLibraryRepo } from '../../repo/placesLibraryRepo';
import { useCollectionStore } from '../../store/collectionStore';
import { useSaveToCollectionStore } from '../../store/saveToCollectionStore';
import { useCollections } from './useCollections';

const t = (key: string) => key;

/** What the fake server holds: the saved places, the trip places and the suggested pairs. */
let saved: CollectionPlace[];
let tripPlaces: number;
let pairs: number;
let lists: Collection[];

function savedPlace(id: number, listId = 1): CollectionPlace {
  return { id, collection_id: listId, name: `Place ${id}`, status: 'want' };
}

const list = vi.spyOn(collectionsApi, 'list');
const countRead = vi.spyOn(placesLibraryRepo, 'list');
const duplicates = vi.spyOn(placeIdentitiesRepo, 'duplicates');

// Not in the registry's reset: a list left open by one test must not decide the next one's reads.
const emptyStore = useCollectionStore.getState();

beforeEach(() => {
  resetAllStores();
  useCollectionStore.setState(emptyStore, true);
  vi.clearAllMocks();
  saved = [savedPlace(1)];
  tripPlaces = 0;
  pairs = 0;
  lists = [{ id: 1, owner_id: 1, name: 'Test list 1', is_owner: true }];
  list.mockImplementation(async () => ({
    collections: lists.map((l) => ({ ...l, place_count: saved.filter((p) => p.collection_id === l.id).length })),
    incomingInvites: [],
  }));
  vi.spyOn(collectionsApi, 'get').mockImplementation(async (id) => ({
    collection: lists.find((l) => l.id === id) ?? lists[0],
    places: saved.filter((p) => p.collection_id === id),
  }));
  countRead.mockImplementation(async () =>
    libraryPage([], { counts: { all: saved.length + tripPlaces, trip: tripPlaces, list: saved.length } })
  );
  duplicates.mockImplementation(async () => ({
    duplicates: Array.from({ length: pairs }, () => duplicatePair()),
    next_cursor: null,
  }));
  vi.spyOn(collectionsApi, 'copyToTrip').mockImplementation(async ({ place_ids }) => {
    tripPlaces += place_ids.length;
    pairs = 1;
    return { copied: place_ids.length, skipped: [] };
  });
  vi.spyOn(collectionsApi, 'savePlace').mockImplementation(async (body) => {
    const place = savedPlace(100 + saved.length, body.collection_id);
    saved = [...saved, place];
    return { place };
  });
});

function wrapperAt(path: string) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <TranslationProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/places" element={children} />
            <Route path="/places/saved" element={children} />
            <Route path="/places/:id" element={children} />
          </Routes>
        </MemoryRouter>
      </TranslationProvider>
    );
  };
}

/** The page over the overview: the rail's numbers and the duplicates button beside each other. */
async function openLibrary() {
  const hook = renderHook(
    () => {
      const page = useCollections();
      const lib = usePlacesLibrary({ active: true, t });
      const dup = usePlaceDuplicates({ active: true, onChanged: lib.reload, t });
      return { page, lib, dup };
    },
    { wrapper: wrapperAt('/places') }
  );
  await waitFor(() => expect(hook.result.current.page.libraryCount).toEqual({ all: 1, saved: 1 }));
  await waitFor(() => expect(hook.result.current.page.collections[0]?.place_count).toBe(1));
  await waitFor(() => expect(hook.result.current.dup.loading).toBe(false));
  return hook;
}

describe('the numbers of the Places page', () => {
  it('FE-PAGE-PLACENUM-001: a copy into a trip moves All places and the duplicates, not All saved (#3534)', async () => {
    const { result } = await openLibrary();
    expect(result.current.dup.pairs).toHaveLength(0);

    await act(async () => {
      await useCollectionStore.getState().copyToTrip(7, [1]);
    });

    await waitFor(() => expect(result.current.page.libraryCount).toEqual({ all: 2, saved: 1 }));
    await waitFor(() => expect(result.current.dup.pairs).toHaveLength(1));
  });

  it('FE-PAGE-PLACENUM-002: every place added from the dialog that stays open counts at once (#3532)', async () => {
    const onClose = vi.fn();
    const { result } = renderHook(
      () => {
        const page = useCollections();
        const add = useAddPlaceToCollection({
          variant: 'dialog',
          open: true,
          collectionId: 1,
          collectionName: 'Test list 1',
          t,
          onClose,
          onAdded: page.handlePlaceAdded,
          normalizeLinkUrl: (url: string) => url,
        });
        return { page, add };
      },
      { wrapper: wrapperAt('/places/saved') }
    );
    await waitFor(() => expect(result.current.page.libraryCount).toEqual({ all: 1, saved: 1 }));

    for (const count of [2, 3]) {
      act(() => result.current.add.setName(`New ${count}`));
      await act(async () => {
        await result.current.add.save();
      });
      await waitFor(() => expect(result.current.page.collections[0]?.place_count).toBe(count));
      await waitFor(() => expect(result.current.page.libraryCount).toEqual({ all: count, saved: count }));
    }
    expect(onClose).not.toHaveBeenCalled();
  });

  it('FE-PAGE-PLACENUM-003: a place saved through the picker counts in its list, All places and All saved', async () => {
    const { result } = await openLibrary();
    saved = [...saved, savedPlace(2)];
    act(() => useSaveToCollectionStore.getState().bumpVersion());
    await waitFor(() => expect(result.current.page.collections[0]?.place_count).toBe(2));
    await waitFor(() => expect(result.current.page.libraryCount).toEqual({ all: 2, saved: 2 }));
  });

  it('FE-PAGE-PLACENUM-004: a merge that groups two places lowers All places', async () => {
    tripPlaces = 1;
    pairs = 1;
    const { result } = renderHook(
      () => {
        const page = useCollections();
        const lib = usePlacesLibrary({ active: true, t });
        return { page, dup: usePlaceDuplicates({ active: true, onChanged: lib.reload, t }) };
      },
      { wrapper: wrapperAt('/places') }
    );
    await waitFor(() => expect(result.current.page.libraryCount).toEqual({ all: 2, saved: 1 }));
    await waitFor(() => expect(result.current.dup.pairs).toHaveLength(1));
    vi.spyOn(placeIdentitiesRepo, 'merge').mockImplementation(async () => {
      tripPlaces = 0;
      pairs = 0;
      return { merge_id: 1, entry: null };
    });

    await act(async () => {
      await result.current.dup.merge(result.current.dup.pairs[0], 'a');
    });
    await waitFor(() => expect(result.current.page.libraryCount).toEqual({ all: 1, saved: 1 }));
  });

  it('FE-PAGE-PLACENUM-005: one change reads each number once, and the old one stands until the answer', async () => {
    const { result } = await openLibrary();
    list.mockClear();
    duplicates.mockClear();
    countRead.mockClear();
    const seen: Array<number | null> = [];
    const answer = countRead.getMockImplementation();
    countRead.mockImplementation(async (query, signal) => {
      seen.push(result.current.page.libraryCount?.all ?? null);
      if (!answer) throw new Error('no answer');
      return answer(query, signal);
    });

    await act(async () => {
      await useCollectionStore.getState().copyToTrip(7, [1]);
    });
    await waitFor(() => expect(result.current.dup.pairs).toHaveLength(1));
    // Long enough for a reload that set off another one to show.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
    });

    expect(list).toHaveBeenCalledTimes(1);
    expect(duplicates).toHaveBeenCalledTimes(1);
    // One read for the rail's counts, one for the rows of the overview.
    expect(countRead).toHaveBeenCalledTimes(2);
    expect(seen).toEqual([1, 1]);
  });

  it('FE-PAGE-PLACENUM-006: a place saved over All places is among the rows of All saved afterwards', async () => {
    const { result } = await openLibrary();
    await waitFor(() => expect(result.current.page.places).toHaveLength(1));
    vi.mocked(collectionsApi.get).mockClear();
    saved = [...saved, savedPlace(2)];
    act(() => useSaveToCollectionStore.getState().bumpVersion());
    await waitFor(() => expect(result.current.page.libraryCount).toEqual({ all: 2, saved: 2 }));
    // The lists' places are not on screen here, so they are read when All saved opens.
    expect(collectionsApi.get).not.toHaveBeenCalled();

    act(() => result.current.page.handleSelectList('all'));
    await waitFor(() => expect(result.current.page.places).toHaveLength(2));
  });

  it("FE-PAGE-PLACENUM-007: a copy into a trip from All saved leaves the lists' rows unread", async () => {
    const { result } = renderHook(() => useCollections(), { wrapper: wrapperAt('/places/saved') });
    await waitFor(() => expect(result.current.libraryCount).toEqual({ all: 1, saved: 1 }));
    await waitFor(() => expect(result.current.places).toHaveLength(1));
    vi.mocked(collectionsApi.get).mockClear();

    await act(async () => {
      await useCollectionStore.getState().copyToTrip(7, [1]);
    });

    await waitFor(() => expect(result.current.libraryCount).toEqual({ all: 2, saved: 1 }));
    expect(collectionsApi.get).not.toHaveBeenCalled();
  });

  it('FE-PAGE-PLACENUM-008: a saved place renamed in its list, away from its trip place, counts on its own', async () => {
    const { result } = renderHook(() => useCollections(), { wrapper: wrapperAt('/places/1') });
    await waitFor(() => expect(result.current.libraryCount).toEqual({ all: 1, saved: 1 }));
    await waitFor(() => expect(result.current.places).toHaveLength(1));
    vi.mocked(collectionsApi.get).mockClear();
    vi.spyOn(collectionsApi, 'updatePlace').mockImplementation(async (id, body) => {
      saved = saved.map((p) => (p.id === id ? { ...p, name: body.name ?? p.name } : p));
      // The trip place no longer goes by the same name, so it is an entry of its own.
      tripPlaces = 1;
      return saved[0];
    });

    await act(async () => {
      await useCollectionStore.getState().updatePlace(1, { name: 'Renamed' });
    });

    await waitFor(() => expect(result.current.libraryCount).toEqual({ all: 2, saved: 1 }));
    expect(collectionsApi.get).not.toHaveBeenCalled();
  });

  it.each(['/places/saved', '/places/1', '/places'])(
    'FE-PAGE-PLACENUM-009: a place saved in a trip is there on returning to %s (#3561)',
    async (path) => {
      saved = [];
      tripPlaces = 1;
      const renderPage = () => renderHook(() => useCollections(), { wrapper: wrapperAt(path) });
      const first = renderPage();
      await waitFor(() => expect(first.result.current.libraryCount).toEqual({ all: 1, saved: 0 }));
      await waitFor(() => expect(first.result.current.activeId).toBe(path === '/places/1' ? 1 : 'all'));
      await waitFor(() => expect(first.result.current.placesLoading).toBe(false));
      expect(first.result.current.places).toEqual([]);
      first.unmount();

      saved = [savedPlace(2)];
      useSaveToCollectionStore.getState().bumpVersion();

      const { result } = renderPage();
      if (path !== '/places') expect(result.current.placesLoading).toBe(true);
      await waitFor(() => expect(result.current.libraryCount).toEqual({ all: 2, saved: 1 }));
      if (path === '/places') act(() => result.current.handleSelectList('all'));
      await waitFor(() => expect(result.current.places).toEqual(saved));
    }
  );

  it.each(['/places/saved', '/places'])(
    'FE-PAGE-PLACENUM-010: returning from a trip to %s includes lists created there',
    async (path) => {
      const first = renderHook(() => useCollections(), { wrapper: wrapperAt('/places/1') });
      await waitFor(() => expect(first.result.current.places).toEqual(saved));
      first.unmount();
      lists = [...lists, { id: 2, owner_id: 1, name: 'New list', is_owner: true }];
      saved = [...saved, savedPlace(2, 2)];
      useSaveToCollectionStore.getState().bumpVersion();
      const { result } = renderHook(() => useCollections(), { wrapper: wrapperAt(path) });
      await waitFor(() => expect(result.current.libraryCount?.saved).toBe(2));
      if (path === '/places') act(() => result.current.handleSelectList('all'));
      await waitFor(() => expect(result.current.places).toEqual(saved));
    }
  );

  it('FE-PAGE-PLACENUM-011: a link to a newly saved place waits for the cached list to refresh', async () => {
    const first = renderHook(() => useCollections(), { wrapper: wrapperAt('/places/1') });
    await waitFor(() => expect(first.result.current.places).toEqual(saved));
    first.unmount();
    saved = [...saved, savedPlace(2)];
    useSaveToCollectionStore.getState().bumpVersion();
    const { result } = renderHook(() => useCollections(), { wrapper: wrapperAt('/places/1?place=2') });
    await waitFor(() => expect(result.current.selectedPlaceId).toBe(2));
  });
});
