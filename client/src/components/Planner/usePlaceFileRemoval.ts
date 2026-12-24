import { useRef } from 'react';
import { translateApiError, useTranslation } from '../../i18n';
import { useCanDo } from '../../store/permissionsStore';
import { useTripStore } from '../../store/tripStore';
import type { TripFile } from '../../types';
import { isHeldElsewhere, isOwnPlaceFile } from '../../utils/placeFiles';
import { trashFileWithToast } from '../Files/fileActions';
import { useToast } from '../shared/Toast';

/** What the button on a place's file does, and the words for it. */
export interface PlaceFileRemoval {
  /** `trash` moves the file to the trash, `unlink` takes it off the place and keeps it. */
  kind: 'trash' | 'unlink';
  label: string;
  run: () => Promise<void>;
}

/** The removal a file offers here, or null when there is none. */
export type PlaceFileRemovalOf = (file: TripFile) => PlaceFileRemoval | null;

/**
 * Removing a file from a place, for the place and tour cards and the place
 * editors on both shells (#3480). A file only this place has moves to the
 * trash, where the Files tab can bring it back. One that something else holds
 * too is only taken off the place. A booking's file, which the card shows as
 * well, is managed on the booking and offers nothing here.
 */
export function usePlaceFileRemoval(
  placeId: number | null | undefined,
  assignmentIds: number[] = []
): PlaceFileRemovalOf {
  const { t } = useTranslation();
  const toast = useToast();
  const can = useCanDo();
  const trip = useTripStore((s) => s.trip);
  const budgetItems = useTripStore((s) => s.budgetItems);
  const deleteFile = useTripStore((s) => s.deleteFile);
  const unlinkFile = useTripStore((s) => s.unlinkFileFromPlace);
  // A second click while the first is out would ask for a file that is already gone.
  const running = useRef(new Set<number>());

  const once = (file: TripFile, remove: () => Promise<void>) => async () => {
    if (running.current.has(file.id)) return;
    running.current.add(file.id);
    try {
      await remove();
    } finally {
      running.current.delete(file.id);
    }
  };

  return (file) => {
    if (!trip || placeId == null || !isOwnPlaceFile(file, placeId, assignmentIds)) return null;
    if (isHeldElsewhere(file, placeId, assignmentIds, budgetItems)) {
      if (!can('file_edit', trip)) return null;
      return {
        kind: 'unlink',
        label: t('files.unlink'),
        run: once(file, async () => {
          try {
            await unlinkFile(trip.id, file, placeId, assignmentIds);
          } catch (err: unknown) {
            toast.error(translateApiError(t, err, 'places.saveError'));
          }
        }),
      };
    }
    if (!can('file_delete', trip)) return null;
    return {
      kind: 'trash',
      label: t('common.delete'),
      run: once(file, () => trashFileWithToast(() => deleteFile(trip.id, file.id), { t, toast })),
    };
  };
}

/** The files a place's editor lists as attached: the place's own, not the ones its bookings carry. */
export function useAttachedPlaceFiles(placeId: number | null | undefined, assignmentId: number | null | undefined) {
  const files = useTripStore((s) => s.files);
  const assignmentIds = assignmentId == null ? [] : [assignmentId];
  const removalOf = usePlaceFileRemoval(placeId, assignmentIds);
  const attached =
    placeId == null ? [] : (files || []).filter((f) => !f.deleted_at && isOwnPlaceFile(f, placeId, assignmentIds));
  return { attached, removalOf };
}
