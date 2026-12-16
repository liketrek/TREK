import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { z } from 'zod';
import type { GmailDiscoveryEvent, gmailHistoryPreviewSchema } from '@trek/shared';
import { mailIngestRepo } from '../../repo/mailIngestRepo';
import { getApiErrorMessage } from '../../types';
import { prefersReducedMotion } from '../../utils/reducedMotion';

type Preview = z.infer<typeof gmailHistoryPreviewSchema>;
type PhaseEvent = Extract<GmailDiscoveryEvent, { type: 'phase' }>;
type Message = NonNullable<PhaseEvent['message']>;
type Period = NonNullable<PhaseEvent['period']> & { phase: PhaseEvent['phase']; key: string };
type Issues = NonNullable<Extract<GmailDiscoveryEvent, { type: 'complete' }>['result']['issues']>;
type DiscoveryItem = Extract<GmailDiscoveryEvent, { type: 'booking' }>
  | { type: 'expense'; item: Preview['expenses'][number]; mail?: never };
type Match = DiscoveryItem & { sequence: number };

const lastRowMs = 800;
const revealMs = 600;
const feedLimit = 6;

function createDiscoveryFeed(signal: AbortSignal, show: (match: Match) => void) {
  const queue: Match[] = [];
  let sequence = 0;
  let lastShown = -Infinity;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const reveal = () => {
    timer = undefined;
    const next = queue.shift();
    if (!next || signal.aborted) return;
    lastShown = performance.now();
    show(next);
    if (queue.length) timer = setTimeout(reveal, revealMs);
  };

  const enqueue = (event: DiscoveryItem) => {
    if (queue.length === feedLimit) queue.shift();
    queue.push({ ...event, sequence: ++sequence });
    if (prefersReducedMotion()) {
      clearTimeout(timer);
      timer = undefined;
      for (const match of queue.splice(0)) show(match);
      lastShown = performance.now();
    } else if (timer === undefined) {
      const delay = lastShown + revealMs - performance.now();
      if (delay > 0) timer = setTimeout(reveal, delay);
      else reveal();
    }
  };

  const finish = async () => {
    if (queue.length > 2) queue.splice(1, queue.length - 2);
    const remaining = lastShown + queue.length * revealMs + lastRowMs - performance.now();
    if (remaining <= 0 || signal.aborted) return;
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timeout);
        signal.removeEventListener('abort', done);
        resolve();
      };
      const timeout = setTimeout(done, remaining);
      signal.addEventListener('abort', done);
    });
  };

  const stop = () => {
    clearTimeout(timer);
    queue.length = 0;
    signal.removeEventListener('abort', stop);
  };
  signal.addEventListener('abort', stop);
  return { enqueue, finish, stop };
}

export function useTravelDiscovery(errorFallback: string, discoveryId?: string) {
  const navigate = useNavigate();
  const [previews, setPreviews] = useState<Preview[]>([]);
  const [scanning, setScanning] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const [activity, setActivity] = useState<Message[]>([]);
  const [issues, setIssues] = useState<Issues>({});
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<PhaseEvent['phase']>('flights');
  const [periods, setPeriods] = useState<Period[]>([]);
  const [destinations, setDestinations] = useState<number>();
  const [countReported, setCountReported] = useState(false);
  const [matches, setMatches] = useState<Match[]>([]);
  const [flightCount, setFlightCount] = useState(0);
  const [findings, setFindings] = useState<Preview['items']>([]);
  const [checked, setChecked] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const live = useRef(true);
  const pending = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => { live.current = false; controller.current?.abort(); };
  }, []);

  const clearProgress = () => {
    setPeriods([]);
    setDestinations(undefined);
    setCountReported(false);
    setActivity([]);
    setMatches([]);
    setFlightCount(0);
    setFindings([]);
    setChecked(0);
    setPreviews([]);
  };

  const background = useRef(false);
  const resumed = useRef<string | undefined>(undefined);
  const cancel = () => {
    if (!controller.current) return;
    if (background.current && resumed.current) void mailIngestRepo.gmailDiscover(() => {}, undefined, undefined, 'stop', resumed.current).catch(() => undefined);
    controller.current.abort();
    controller.current = null;
    pending.current = false;
    setScanning(false);
    clearProgress();
  };

  const search = async (month?: string, mode?: 'full' | 'gaps' | 'background', resumeId?: string) => {
    if (pending.current) return;
    pending.current = true;
    setScanning(true);
    setError(null);
    setSearched(false);
    setTruncated(false);
    clearProgress();
    setIssues({});
    setPhase('flights');
    const request = new AbortController();
    background.current = mode === 'background';
    resumed.current = resumeId;
    controller.current = request;
    const feed = createDiscoveryFeed(request.signal, (next) => {
      setMatches((previous) => [...previous.slice(1 - feedLimit), next]);
    });
    try {
      const onEvent = (event: GmailDiscoveryEvent) => {
        if (!live.current || request.signal.aborted || controller.current !== request) return;
        if (event.type === 'phase') {
          if (event.discovery_id) {
            background.current = true;
            resumed.current = event.discovery_id;
          }
          setPhase(event.phase);
          const { message, period, phase, checked, destinations } = event;
          if (period) {
            const key = `${phase}:${period.index}`;
            setPeriods((rows) => [...rows.filter((row) => row.key !== key), { ...period, phase, key }]);
          }
          if (destinations !== undefined) setDestinations(destinations);
          if (message) setActivity((previous) => [message, ...previous.filter((row) => row.number !== message.number)]);
          if (checked !== undefined) {
            setCountReported(true);
            setChecked(checked);
          }
        }
        if (event.type === 'booking') {
          setFindings(rows => [...rows, event.item]);
          feed.enqueue(event);
          if (event.item.type === 'flight') setFlightCount((count) => count + 1);
        }
        if (event.type === 'preview') {
          for (const item of event.preview.expenses.slice(-feedLimit)) feed.enqueue({ type: 'expense', item });
        }
      };
      const result = await (mode
        ? mailIngestRepo.gmailDiscover(onEvent, request.signal, month, mode, resumeId)
        : mailIngestRepo.gmailDiscover(onEvent, request.signal, month));
      await feed.finish();
      if (live.current && !request.signal.aborted) {
        setPreviews(result.previews);
        setIssues(result.issues ?? {});
        setTruncated(result.truncated || result.previews.some((preview) => preview.truncated));
        setSearched(true);
      }
    } catch (failure) {
      if (live.current && !request.signal.aborted) {
        setPreviews([]);
        setError(getApiErrorMessage(failure, errorFallback));
      }
    } finally {
      feed.stop();
      if (controller.current === request) {
        controller.current = null;
        pending.current = false;
        if (live.current) {
          setMatches([]);
          setScanning(false);
        }
      }
    }
  };

  const add = async (preview: Preview, title: string, indexes: number[], expense_indexes: number[], document_indexes: number[] = []) => {
    if (pending.current) return;
    pending.current = true;
    setAdding(preview.preview_id);
    setError(null);
    try {
      const result = await mailIngestRepo.gmailConfirm({
        preview_id: preview.preview_id, title, indexes, expense_indexes,
        ...(document_indexes.length > 0 && { document_indexes }),
        ...(preview.existing_trip && { existing_trip_id: preview.existing_trip.id }),
      });
      if (!live.current) return;
      if (result.files_failed) return { tripId: result.trip_id, failed: result.files_failed };
      navigate(`/trips/${result.trip_id}`);
    } catch (failure) {
      if (live.current) setError(getApiErrorMessage(failure, errorFallback));
    } finally {
      pending.current = false;
      if (live.current) setAdding(null);
    }
  };
  useEffect(() => {
    if (!discoveryId) return;
    const timer = setTimeout(() => void search(undefined, 'background', discoveryId), 0);
    return () => clearTimeout(timer);
  }, [discoveryId]);

  return { previews, scanning, adding, searched, truncated, issues, activity, error, search, cancel, add, findings,
    phase, matches, flightCount, checked, countReported, periods, destinations, interrupted: Boolean(error && !searched) };
}