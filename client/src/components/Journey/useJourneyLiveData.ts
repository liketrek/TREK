import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useServerPing } from '../../sync/useServerPing';

type Change<T> = (data: T | null) => T | null;

type LoadStatus = 'idle' | 'loading' | 'ready' | 'failed';

/** Read journey data on open and server updates. Keep the last good read when a refresh fails. */
export function useJourneyLiveData<T>(journeyId: number | null, eventName: string, read: (id: number) => Promise<T>) {
  const [loaded, setLoaded] = useState<{ journeyId: number; data: T } | null>(null);
  const [failedFor, setFailedFor] = useState<number | null>(null);
  const activeId = useRef(journeyId);
  const latestRead = useRef<{ changes: Change<T>[] } | null>(null);
  useLayoutEffect(() => {
    activeId.current = journeyId;
    return () => {
      activeId.current = null;
      latestRead.current = null;
    };
  }, [journeyId]);

  const refresh = useCallback(async () => {
    if (journeyId === null) return;
    const pending = { changes: [] as Change<T>[] };
    latestRead.current = pending;
    await read(journeyId).then(
      (data) => {
        if (latestRead.current !== pending) return;
        latestRead.current = null;
        const merged = pending.changes.reduce((result, change) => change(result) ?? result, data);
        setLoaded({ journeyId, data: merged });
      },
      () => {
        if (latestRead.current !== pending) return;
        latestRead.current = null;
        setFailedFor(journeyId);
      }
    );
  }, [journeyId, read]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useServerPing(eventName, journeyId !== null, refresh);

  const update = useCallback(
    (change: Change<T>) => {
      if (journeyId === null || activeId.current !== journeyId) return;
      latestRead.current?.changes.push(change);
      setLoaded((previous) => {
        const data = change(previous?.journeyId === journeyId ? previous.data : null);
        return data === null ? previous : { journeyId, data };
      });
    },
    [journeyId]
  );
  const current = loaded?.journeyId === journeyId ? loaded : null;
  const status: LoadStatus =
    journeyId === null ? 'idle' : current ? 'ready' : failedFor === journeyId ? 'failed' : 'loading';

  return { data: current?.data ?? null, status, update };
}
