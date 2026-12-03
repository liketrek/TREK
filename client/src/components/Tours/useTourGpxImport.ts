import type { TourFileLeftOut, TourGpxImportFields, TourGpxPreviewTrack, TourListItem } from '@trek/shared';
import { useCallback, useState } from 'react';
import { useTranslation } from '../../i18n';
import { documentPickerAccept } from '../../native/platform';
import { tourRepo } from '../../repo/tourRepo';
import { useTripStore } from '../../store/tripStore';
import { getApiErrorCode, getApiErrorMessage } from '../../utils/apiError';
import { useToast } from '../shared/Toast';

/** The server refuses anything larger; saying so first spares the upload. */
const MAX_TOUR_FILE_BYTES = 10 * 1024 * 1024;
/** The files a tour can be imported from: GPX, and since IO-02 KML and the KMZ archive it comes zipped in. */
const TOUR_FILE_EXTENSIONS = ['.gpx', '.kml', '.kmz'];
const NO_TRACK = 'No track or route found in GPX file';

export const isTourFile = (file: Pick<File, 'name'>) =>
  TOUR_FILE_EXTENSIONS.some((extension) => file.name.toLowerCase().endsWith(extension));

/** The server read the file and found no line in it: a GPX file has always been refused by its message alone. */
const isNoTrack = (error: unknown) =>
  getApiErrorCode(error) === 'no_track' || getApiErrorMessage(error, '') === NO_TRACK;

type Translate = ReturnType<typeof useTranslation>['t'];

/** The toast that names a file the server could not read, by the reason it gave. */
function fileErrorMessage(error: unknown, name: string, t: Translate): string {
  switch (getApiErrorCode(error)) {
    case 'malformed':
    case 'archive_invalid':
      return t('tours.import.unreadableIn', { name });
    case 'archive_without_kml':
      return t('tours.import.archiveNoKmlIn', { name });
    case 'archive_too_large':
      return t('tours.import.archiveTooLargeIn', { name });
    default:
      return isNoTrack(error) ? t('tours.import.noTrackIn', { name }) : t('tours.import.errorIn', { name });
  }
}

/** One file as its preview read it: every track or route it holds, each as the import would store it. */
export interface GpxPreviewFile {
  file: File;
  tracks: TourGpxPreviewTrack[];
  /** What the file held besides its lines, which no tour is made of: GPX waypoints, KML pins, areas and the rest. */
  leftOut?: TourFileLeftOut;
}

/** What to do with the previewed files besides their lines. */
export interface TourImportExtras {
  /** Add each file's points (GPX waypoints, KML pins) as places of the trip (#2969). */
  points?: boolean;
}

interface ToursImported {
  tours: TourListItem[];
  skipped: number;
  caution: boolean;
}

/** Each file with a line the trip does not hold yet, imported as tours; a file that fails is handed to `onError`. */
async function importTours(
  tripId: number,
  files: readonly GpxPreviewFile[],
  fields: TourGpxImportFields,
  onError: (error: unknown, file: File) => void
): Promise<ToursImported> {
  const sum: ToursImported = { tours: [], skipped: 0, caution: false };
  for (const { file, tracks } of files) {
    if (tracks.every((track) => track.duplicate)) continue;
    try {
      const result = await tourRepo.importGpx(tripId, file, fields);
      sum.tours.push(...result.tours);
      sum.skipped += result.skipped;
      sum.caution ||= result.caution;
    } catch (error: unknown) {
      onError(error, file);
    }
  }
  return sum;
}

interface PointsImported {
  places: number;
  /** Points the preview counted that did not come in, almost always because the trip already holds them. */
  skipped: number;
}

/** The points of each file that holds any, added as places (#2969); a file that fails is handed to `onError`. */
async function importPoints(
  tripId: number,
  files: readonly GpxPreviewFile[],
  onError: (file: File) => void
): Promise<PointsImported> {
  const sum: PointsImported = { places: 0, skipped: 0 };
  for (const { file, leftOut } of files) {
    if (!leftOut?.points) continue;
    try {
      const added = await tourRepo.importFilePoints(tripId, file);
      sum.places += added;
      // Measured against the preview's count rather than the import's own
      // skipped figure: the map import counts paths it was told to leave out
      // as skipped too, the GPX import does not.
      sum.skipped += Math.max(0, leftOut.points - added);
    } catch {
      onError(file);
    }
  }
  return sum;
}

interface TourGpxImportOptions {
  tripId: number;
  canEdit: boolean;
  /** The imported place ids, so lists can leave them out of the places at once. */
  onToursChanged?: (placeIds?: number[]) => void | Promise<void>;
  /** The new tours, once the trip has been read again with their places. */
  onImported?: (tours: TourListItem[]) => void;
  /**
   * The files the preview found no line in, handed on instead of named in a
   * toast. The places column passes the places import here, so a file of
   * points only still lands where points have always gone. Absent, each one is
   * named in a toast, as the Tours workspace has always done.
   */
  onNoTrack?: (files: File[]) => void;
}

/**
 * The one way a GPX, KML or KMZ file becomes a tour, whichever control it came
 * through: the import button's file picker or a file dropped onto the tours
 * workspace.
 *
 * PAD-02: nothing is stored on choosing a file. Each file is read first and
 * shown (its whole course, what it measures, which tracks the trip already
 * holds); only confirming the preview imports, as the type chosen there.
 * Cancelling leaves the trip as it was. A file that cannot be read is named
 * in a toast and left out of the preview.
 */
export function useTourGpxImport({ tripId, canEdit, onToursChanged, onImported, onNoTrack }: TourGpxImportOptions) {
  const { t } = useTranslation();
  const toast = useToast();
  const refreshPlaces = useTripStore((state) => state.refreshPlaces);
  const [importing, setImporting] = useState(false);
  const [preview, setPreview] = useState<GpxPreviewFile[] | null>(null);

  const fileError = useCallback(
    (error: unknown, file: File) => toast.error(fileErrorMessage(error, file.name, t)),
    [t, toast]
  );

  const importFiles = useCallback(
    async (files: readonly File[]) => {
      if (!canEdit || files.length === 0 || importing || preview) return;
      const supported = files.filter(isTourFile);
      if (supported.length < files.length) toast.error(t('tours.import.unsupported'));
      const fitting = supported.filter((file) => file.size <= MAX_TOUR_FILE_BYTES);
      if (fitting.length < supported.length)
        toast.error(t('tours.import.fileTooLarge', { maxMb: MAX_TOUR_FILE_BYTES / 1024 / 1024 }));
      if (fitting.length === 0) return;

      setImporting(true);
      const read: GpxPreviewFile[] = [];
      const withoutTrack: File[] = [];
      try {
        for (const file of fitting) {
          try {
            const preview = await tourRepo.previewGpx(tripId, file);
            read.push({ file, tracks: preview.tracks, leftOut: preview.left_out });
          } catch (error: unknown) {
            if (onNoTrack && isNoTrack(error)) withoutTrack.push(file);
            else fileError(error, file);
          }
        }
        if (read.length > 0) setPreview(read);
      } finally {
        setImporting(false);
      }
      if (withoutTrack.length > 0) onNoTrack?.(withoutTrack);
    },
    [canEdit, fileError, importing, onNoTrack, preview, t, toast, tripId]
  );

  /**
   * The previewed files imported as the chosen type, summed up in one set of
   * toasts. With `points`, what each file holds as single points comes in as
   * places as well, so a file with a route and its stops loses neither (#2969).
   * A file whose every line the trip already holds is not sent to the Tours
   * import at all, only for its points.
   */
  const confirm = useCallback(
    async (fields: TourGpxImportFields, extras: TourImportExtras = {}) => {
      if (!canEdit || !preview || importing) return;
      setImporting(true);
      try {
        const { tours: imported, skipped, caution } = await importTours(tripId, preview, fields, fileError);
        const points = extras.points
          ? await importPoints(tripId, preview, (file) =>
              toast.error(t('tours.import.pointsFailedIn', { name: file.name }))
            )
          : { places: 0, skipped: 0 };
        const places = points.places;
        setPreview(null);
        if (places > 0) {
          if (imported.length === 0) await refreshPlaces(tripId);
          toast.success(t('tours.import.pointsImported', { count: places }));
        }
        if (imported.length > 0) {
          // The server's place:created skips this socket, so the places are read
          // again here for the new ones and their lines. Only the places: a whole
          // trip reload would blank the workspace and rebuild its map.
          await onToursChanged?.(imported.map((tour) => tour.place_id));
          await refreshPlaces(tripId);
          toast.success(t('tours.import.success', { count: imported.length }));
          if (caution) toast.info(t('tours.import.caution'));
          onImported?.(imported);
        }
        // Nothing came in although something was sent: one warning, so the
        // dialog never closes on a file the trip already holds without a word.
        const addedAny = imported.length > 0 || places > 0;
        if (!addedAny && (skipped > 0 || points.skipped > 0)) {
          toast.warning(t('tours.import.allSkipped'));
        } else {
          if (skipped > 0) toast.warning(t('tours.import.skipped', { count: skipped }));
          if (points.skipped > 0) toast.warning(t('tours.import.pointsSkipped'));
        }
      } finally {
        setImporting(false);
      }
    },
    [canEdit, fileError, importing, onImported, onToursChanged, preview, refreshPlaces, t, toast, tripId]
  );

  /** The preview closed: nothing was stored. */
  const cancel = useCallback(() => {
    if (!importing) setPreview(null);
  }, [importing]);

  /** Opens the file picker; built per click, so no view carries a hidden input for it. */
  const pick = useCallback(() => {
    if (!canEdit || importing || preview) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = documentPickerAccept(TOUR_FILE_EXTENSIONS.join(','));
    input.multiple = true;
    input.addEventListener('change', () => void importFiles(Array.from(input.files ?? [])), { once: true });
    input.click();
  }, [canEdit, importFiles, importing, preview]);

  return { importing, importFiles, pick, preview, confirm, cancel };
}

export type TourGpxImport = ReturnType<typeof useTourGpxImport>;
