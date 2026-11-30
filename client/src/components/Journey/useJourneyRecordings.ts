import {
  oneRecordingPerDay,
  type JourneyRecordedDay,
  type JourneyRecordingSource,
  type JourneyTrack,
} from '@trek/shared';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from '../../i18n';
import { journeyRecordingsRepo } from '../../repo/journeyRecordingsRepo';
import { DAWARICH_TRAIL_COLOR } from '../Map/dawarichTrail';
import { useJourneyLiveData } from './useJourneyLiveData';
import type { JourneyRecordingViewProps } from './useJourneyRecordingDay';

interface JourneyRecordingsState {
  days: JourneyRecordedDay[];
  /** Whether the days were read: a failed first read is not a journey that kept none. */
  status: 'idle' | 'loading' | 'ready' | 'failed';
  /** The day each date shows: the GPX one where both sources kept it (#3085). */
  byDate: ReadonlyMap<string, JourneyRecordedDay>;
  /** What each source keeps per date, for the dialog of that source. */
  bySource: Readonly<Record<JourneyRecordingSource, ReadonlyMap<string, JourneyRecordedDay>>>;
  /** The kept days as lines for the journey map, one per piece, never joined across a gap. */
  tracks: JourneyTrack[];
  /** The day whose recording dialog is open, or null. */
  openDate: string | null;
  /** What the desktop dialog or the phone sheet opens with while a day is open. */
  dialog: JourneyRecordingViewProps | null;
  open: (date: string) => void;
  close: () => void;
  /** A day was kept or replaced from the dialog: shown at once, without asking again. */
  kept: (day: JourneyRecordedDay) => void;
  /** Days read from a GPX file, shown at once. */
  keptMany: (days: readonly JourneyRecordedDay[]) => void;
  /** A source's day was dropped; Dawarich's when none is named. */
  removed: (date: string, source?: JourneyRecordingSource) => void;
}

/**
 * The recorded days a journey keeps (JRN-01), for the desktop page and the
 * phone screen alike: the list, the lines they draw on the journey map and
 * which day's dialog is open. Read again whenever somebody on the journey
 * keeps or drops a day. Offline the days stay as last read; a journey has no
 * offline copy to fall back on.
 *
 * `colorOf` gives a day the colour its entries have on the map, so a kept
 * route and the pins of its day read as one; a day without entries takes the
 * colour of the live recording.
 */
export function useJourneyRecordings(
  journey: { id: number; title: string } | null,
  colorOf: (date: string) => string | null
): JourneyRecordingsState {
  const journeyId = journey?.id ?? null;
  const journeyTitle = journey?.title ?? '';
  const { t, locale } = useTranslation();
  const { data, status, update } = useJourneyLiveData(
    journeyId,
    'journey:recording:updated',
    journeyRecordingsRepo.list
  );
  const days = data ?? NO_DAYS;
  const [opened, setOpened] = useState<{ journeyId: number | null; date: string | null }>(NOTHING_OPEN);
  const openDate = opened.journeyId === journeyId ? opened.date : null;

  const shown = useMemo(() => oneRecordingPerDay(days), [days]);
  const byDate = useMemo(() => new Map(shown.map((day) => [day.date, day])), [shown]);
  const bySource = useMemo(
    () => ({
      dawarich: new Map(days.filter((day) => day.source === 'dawarich').map((day) => [day.date, day])),
      gpx: new Map(days.filter((day) => day.source === 'gpx').map((day) => [day.date, day])),
    }),
    [days]
  );

  const tracks = useMemo(
    () =>
      shown.flatMap((day) => {
        const name = t('journey.recording.mapLine', {
          date: new Date(`${day.date}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long' }),
        });
        const color = colorOf(day.date) ?? DAWARICH_TRAIL_COLOR;
        return day.segments.map((segment, index): JourneyTrack => ({
          // Negative and far from the live trail's -1, -2, ... so the map keys never meet.
          place_id: -(100_000 + day.id * 1_000 + index),
          trip_id: 0,
          name,
          color,
          points: segment.points,
          kind: 'day_recording',
          date: day.date,
        }));
      }),
    [shown, colorOf, t, locale]
  );

  const keptMany = useCallback(
    (fresh: readonly JourneyRecordedDay[]) => update((prev) => withKeptDays(prev ?? NO_DAYS, fresh)),
    [update]
  );
  const kept = useCallback((day: JourneyRecordedDay) => keptMany([day]), [keptMany]);

  const removed = useCallback(
    (date: string, source: JourneyRecordingSource = 'dawarich') =>
      update((prev) => (prev ?? NO_DAYS).filter((d) => d.date !== date || d.source !== source)),
    [update]
  );

  const open = useCallback((date: string) => setOpened({ journeyId, date }), [journeyId]);
  const close = useCallback(() => setOpened(NOTHING_OPEN), []);

  const dialog = useMemo(
    () =>
      journeyId !== null && openDate
        ? {
            journeyId,
            journeyTitle,
            date: openDate,
            stored: bySource.dawarich.get(openDate),
            onKept: kept,
            onRemoved: removed,
            onClose: close,
          }
        : null,
    [journeyId, journeyTitle, openDate, bySource, kept, removed, close]
  );

  return { days, status, byDate, bySource, tracks, openDate, dialog, open, close, kept, keptMany, removed };
}

/** The kept days with the fresh ones in place of what their date and source kept before, earliest first. */
export function withKeptDays(
  days: readonly JourneyRecordedDay[],
  fresh: readonly JourneyRecordedDay[]
): JourneyRecordedDay[] {
  const replaced = new Set(fresh.map((day) => `${day.source}|${day.date}`));
  return [...days.filter((day) => !replaced.has(`${day.source}|${day.date}`)), ...fresh].sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0
  );
}

/** Stable empty identity, so a journey without kept days never re-renders its map for nothing. */
const NO_DAYS: JourneyRecordedDay[] = [];
const NOTHING_OPEN = { journeyId: null, date: null };
