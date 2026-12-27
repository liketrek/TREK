import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';

import { placePictureRepo } from '../../repo/placePictureRepo';
import { useTripStore } from '../../store/tripStore';
import type { Place, TripFile } from '../../types';
import { filesForPlace } from '../../utils/placeFiles';
import { chosenImage, pickableImages, type ChosenImage, type PendingPlaceImage } from './placeImageChoice';
import type { PlaceImageOwn } from './PlaceImagePicker';
import { useAttachedImage } from './useAttachedImage';

interface PlaceImageFieldOptions {
  /** Whether the editor is on screen; both shells keep it mounted while closed. */
  open: boolean;
  /** The place being edited; null or undefined while a new one is made. */
  place: Pick<Place, 'id' | 'image_url'> | null | undefined;
  /** The form's image field: undefined keeps the picture, null drops it, a URL takes a source's photo. */
  imageUrl: string | null | undefined;
  pendingImage: PendingPlaceImage | null;
  canUploadFiles: boolean;
  stageUpload: (file: File) => void;
  stageAttached: (file: TripFile) => void;
  pickImage: (url: string | null) => void;
  removeImage: () => void;
}

const NO_SOURCES: readonly number[] = [];

/**
 * The attached images the place's picture was made from: its own tile already shows them (#3478).
 * Comparing reads whole pictures, so a closed editor keeps the last answer and reads nothing.
 */
function usePictureSources(open: boolean, currentUrl: string | null, attached: readonly TripFile[]): readonly number[] {
  const [found, setFound] = useState<{ url: string; ids: readonly number[] } | null>(null);
  useEffect(() => {
    if (!open || !currentUrl) return undefined;
    const reading = new AbortController();
    void placePictureRepo.sourcesOf(currentUrl, attached, reading.signal).then((ids) => {
      if (!reading.signal.aborted) setFound({ url: currentUrl, ids });
    });
    return () => reading.abort();
  }, [open, currentUrl, attached]);
  return found && found.url === currentUrl ? found.ids : NO_SOURCES;
}

function previewOf(
  chosen: ChosenImage,
  currentUrl: string | null,
  pendingImage: PendingPlaceImage | null,
  pendingSrc: string | null
): string | null {
  if (chosen.kind === 'current') return currentUrl;
  if (chosen.kind === 'url') return chosen.url;
  if (chosen.kind === 'attached') return pendingSrc;
  return pendingImage?.kind === 'upload' ? pendingImage.preview : null;
}

/**
 * The editor's picture of a place, the same for the desktop dialog and the
 * phone sheet: the picture it has now, the images attached to it, the one
 * waiting for the save, which tile of the picker stands for the choice, and
 * `preview`, the picture the save leaves the place with.
 * A new place has no attached files yet; it can still be given a picture from
 * the device, uploaded once the save has made it.
 */
export function usePlaceImageField({
  open,
  place,
  imageUrl,
  pendingImage,
  canUploadFiles,
  stageUpload,
  stageAttached,
  pickImage,
  removeImage,
}: PlaceImageFieldOptions): { own: PlaceImageOwn; chosen: ChosenImage; preview: string | null } {
  const { files, reservations } = useTripStore(useShallow((s) => ({ files: s.files, reservations: s.reservations })));
  const placeId = place?.id;
  const images = useMemo(
    () => (placeId ? pickableImages(filesForPlace(files, placeId, reservations)) : []),
    [files, placeId, reservations]
  );
  const currentUrl = place?.image_url ?? null;
  const sources = usePictureSources(open, currentUrl, images);
  const attached = useMemo(() => images.filter((file) => !sources.includes(file.id)), [images, sources]);
  const pendingFile = pendingImage?.kind === 'attached' ? pendingImage.file : null;
  // Deleted while it waited for the save, here or by another member, the file can no longer become the picture.
  const pendingGone = pendingFile != null && !files.some((file) => file.id === pendingFile.id && !file.deleted_at);
  useEffect(() => {
    if (open && pendingGone) pickImage(null);
  }, [open, pendingGone, pickImage]);
  const pendingSrc = useAttachedImage(pendingFile?.url ?? null);
  // The file the picture was made from has no tile of its own: taking it is keeping the picture.
  const chosen: ChosenImage =
    pendingFile && sources.includes(pendingFile.id)
      ? { kind: 'current' }
      : chosenImage(imageUrl, pendingImage, currentUrl);
  return {
    own: {
      currentUrl,
      currentName: images.find((file) => sources.includes(file.id))?.original_name ?? null,
      attached,
      pendingPreview: pendingImage?.kind === 'upload' ? pendingImage.preview : null,
      canUpload: canUploadFiles,
      onUpload: stageUpload,
      onPickAttached: stageAttached,
      // A pick not saved yet is only let go of (#3522); the place's picture goes when it is the chosen one.
      onRemove: chosen.kind === 'current' ? removeImage : () => pickImage(null),
    },
    chosen,
    preview: previewOf(chosen, currentUrl, pendingImage, pendingSrc),
  };
}
