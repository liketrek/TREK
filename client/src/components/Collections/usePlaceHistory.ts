import type { PlaceHistoryEntry, PlacesLibraryEntry, PlacesLibraryKind } from '@trek/shared';
import { useCallback, useEffect, useState } from 'react';

import { placeHistoryRepo } from '../../repo/placeHistoryRepo';

/** How many changes a sheet shows at first and adds with "more". */
const PAGE = 20;

/** The open entry's first origin, which the history route reads through like the detail route. */
function originKey(entry: PlacesLibraryEntry | null): string | null {
  const o = entry?.origins[0];
  if (!o) return null;
  return o.kind === 'trip' ? `trip:${o.place_id}` : `list:${o.collection_place_id}`;
}

/**
 * The change history of a place of All places (PLC-14), for the desktop and the
 * phone sheet: who changed which detail when, newest first, across every trip and
 * list of the place the reader can open, and more on request. Nothing is shown
 * of a trip or list the reader cannot open, not even that it changed.
 */
export function usePlaceHistory(entry: PlacesLibraryEntry | null) {
  const key = originKey(entry);
  const [page, setPage] = useState<{ key: string; entries: PlaceHistoryEntry[]; next: string | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    if (!key) return;
    const [kind, id] = key.split(':');
    const ctrl = new AbortController();
    placeHistoryRepo
      .history(kind as PlacesLibraryKind, Number(id), { limit: PAGE }, ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted) setPage({ key, entries: res.entries, next: res.next_cursor });
      })
      // No history to show is what a failed read looks like too.
      .catch(() => {
        if (!ctrl.signal.aborted) setPage({ key, entries: [], next: null });
      });
    return () => ctrl.abort();
  }, [key]);

  const current = page && page.key === key ? page : null;

  const more = useCallback(async () => {
    if (!current?.next || loadingMore || !key) return;
    const [kind, id] = key.split(':');
    setLoadingMore(true);
    try {
      const res = await placeHistoryRepo.history(kind as PlacesLibraryKind, Number(id), {
        limit: PAGE,
        cursor: current.next,
      });
      setPage((prev) =>
        prev && prev.key === key ? { key, entries: [...prev.entries, ...res.entries], next: res.next_cursor } : prev
      );
    } catch {
      // The list stays as it is; another tap tries again.
    } finally {
      setLoadingMore(false);
    }
  }, [current, loadingMore, key]);

  return {
    entries: current?.entries ?? [],
    hasMore: !!current?.next,
    loadingMore,
    more,
  };
}
