import {
  PLACE_HISTORY_PAGE_MAX,
  type PlaceHistoryEntry,
  type PlacesLibraryEntry,
  type PlacesLibraryKind,
} from '@trek/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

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
 * of a trip or list the reader cannot open, not even that it changed. Whenever
 * `revision` changes (the place was read again) it is read again too, as far
 * as "more" had opened it.
 */
export function usePlaceHistory(entry: PlacesLibraryEntry | null, revision?: unknown) {
  const key = originKey(entry);
  const [page, setPage] = useState<{ key: string; entries: PlaceHistoryEntry[]; next: string | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  /** How far the history is open, so that reading it again does not fold it up. */
  const shown = useRef<{ key: string; count: number } | null>(null);
  useEffect(() => {
    shown.current = page && { key: page.key, count: page.entries.length };
  }, [page]);

  useEffect(() => {
    if (!key) return;
    const [kind, id] = key.split(':');
    const ctrl = new AbortController();
    const count = shown.current?.key === key ? shown.current.count : 0;
    const limit = Math.min(Math.max(1, Math.ceil(count / PAGE)) * PAGE, PLACE_HISTORY_PAGE_MAX);
    placeHistoryRepo
      .history(kind as PlacesLibraryKind, Number(id), { limit }, ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted) setPage({ key, entries: res.entries, next: res.next_cursor });
      })
      // A failed read leaves what is shown; without any it looks like no history.
      .catch(() => {
        if (!ctrl.signal.aborted) setPage((prev) => (prev?.key === key ? prev : { key, entries: [], next: null }));
      });
    return () => ctrl.abort();
  }, [key, revision]);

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
      // Only onto the page it continues: the first one may have been read again meanwhile.
      setPage((prev) =>
        prev === current ? { key, entries: [...current.entries, ...res.entries], next: res.next_cursor } : prev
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
