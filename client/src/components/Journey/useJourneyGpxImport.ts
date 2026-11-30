import type { JourneyGpxImportOptions, JourneyGpxImportResult, JourneyRecordedDay } from '@trek/shared';
import { useCallback, useState } from 'react';
import { useTranslation } from '../../i18n';
import { journeyRecordingsRepo } from '../../repo/journeyRecordingsRepo';
import { gpxImportErrorText } from './journeyRecordingModel';

interface GpxImportState {
  busy: boolean;
  /** Why the last file gave no days, translated; null while nothing failed. */
  error: string | null;
  /** What the last file kept, day by day, with the points it had to leave out. */
  result: JourneyGpxImportResult | null;
}

const IDLE: GpxImportState = { busy: false, error: null, result: null };

/**
 * Reading a GPX file into a journey as recorded days (#3085), for the desktop
 * page and the phone screen alike. The days the server kept are handed to
 * `onKept` at once, so the map draws them without asking again; the other
 * people on the journey hear of them through `journey:recording:updated`.
 * Online only: the server cuts the file into days.
 */
export function useJourneyGpxImport(journeyId: number | null, onKept: (days: readonly JourneyRecordedDay[]) => void) {
  const { t } = useTranslation();
  const [state, setState] = useState<GpxImportState>(IDLE);

  /** Reads the file, `date` keeping only that local day; answers what was kept, or null when nothing was. */
  const importGpx = useCallback(
    async (file: Blob, options?: JourneyGpxImportOptions): Promise<JourneyGpxImportResult | null> => {
      if (journeyId === null) return null;
      setState({ busy: true, error: null, result: null });
      try {
        const result = await journeyRecordingsRepo.importGpx(journeyId, file, options);
        onKept(result.days.map(({ day }) => day));
        setState({ busy: false, error: null, result });
        return result;
      } catch (err) {
        setState({ busy: false, error: gpxImportErrorText(err, t), result: null });
        return null;
      }
    },
    [journeyId, onKept, t]
  );

  const reset = useCallback(() => setState(IDLE), []);

  return { ...state, importGpx, reset };
}
