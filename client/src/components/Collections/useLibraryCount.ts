import { useEffect, useState } from 'react';

import { placesLibraryRepo } from '../../repo/placesLibraryRepo';

/** How many places All places holds, and how many of them are saved in a list; each place once. */
interface LibraryCounts {
  all: number;
  saved: number;
}

/**
 * The counts beside All places and All saved in the rail: each place once,
 * however many lists and trips keep it. Read again whenever `lists` changes
 * (a place saved, moved or deleted there), with the old counts standing until the
 * new ones arrive; null until they are known, and offline, where All places
 * cannot be read.
 */
export function useLibraryCount(lists: unknown): LibraryCounts | null {
  const [count, setCount] = useState<LibraryCounts | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    placesLibraryRepo
      .list({ limit: 1 }, ctrl.signal)
      .then((page) => {
        if (!ctrl.signal.aborted) setCount({ all: page.counts.all, saved: page.counts.list });
      })
      .catch(() => {
        // Offline or refused: the row shows no number rather than a stale or a wrong one.
        if (!ctrl.signal.aborted) setCount(null);
      });
    return () => ctrl.abort();
  }, [lists]);

  return count;
}
