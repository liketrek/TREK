import type { PlaceMediaFile, PlaceMediaResponse, PlacesLibraryEntry, PlacesLibraryKind } from '@trek/shared';
import { useEffect, useMemo, useState } from 'react';

import { placesLibraryRepo } from '../../repo/placesLibraryRepo';
import { placeVisitsRepo } from '../../repo/placeVisitsRepo';
import type { TranslationFn } from '../../types';
import { getApiErrorMessage } from '../../utils/apiError';
import { useToast } from '../shared/Toast';
import { originName } from './originName';

/** Where a picture or file added here goes: a trip's files, or a list's picture of the place. */
export interface MediaTarget {
  key: string;
  kind: 'trip' | 'list';
  source: string;
  ref: { kind: 'trip'; trip_id: number; place_id: number } | { kind: 'list'; collection_place_id: number };
}

/** Every trip and list of the place that takes an upload from the reader: trips first, they keep any file. */
function mediaTargets(entry: PlacesLibraryEntry | null): MediaTarget[] {
  const origins = entry?.origins ?? [];
  const out: MediaTarget[] = [];
  for (const o of origins)
    if (o.kind === 'trip' && o.can_edit && !o.read_only)
      out.push({
        key: `trip:${o.place_id}`,
        kind: 'trip',
        source: originName(o),
        ref: { kind: 'trip', trip_id: o.trip_id, place_id: o.place_id },
      });
  for (const o of origins)
    if (o.kind === 'list' && o.can_edit)
      out.push({
        key: `list:${o.collection_place_id}`,
        kind: 'list',
        source: originName(o),
        ref: { kind: 'list', collection_place_id: o.collection_place_id },
      });
  return out;
}

/** One picture of a place, as the strip and the lightbox show it. */
export interface PlacePhoto {
  id: string;
  src: string;
  thumbSrc: string;
  /** Where it comes from: the trip, the list or the journey and its day. */
  caption: string;
  provider?: string;
  mediaType?: string | null;
}

const journeyPhoto = (photoId: number, size: 'thumbnail' | 'original') => `/api/photos/${photoId}/${size}`;

/** The pictures of a place from all its origins, the place's own first, then the journeys', each once. */
export function photosOf(media: PlaceMediaResponse | null): PlacePhoto[] {
  if (!media) return [];
  const seen = new Set<string>();
  const out: PlacePhoto[] = [];
  for (const img of media.images) {
    if (seen.has(img.image_url)) continue;
    seen.add(img.image_url);
    out.push({
      id: `img:${img.image_url}`,
      src: img.image_url,
      thumbSrc: img.image_url,
      caption: img.kind === 'trip' ? img.trip_title : img.collection_name,
    });
  }
  for (const p of media.journey_photos) {
    out.push({
      id: `jp:${p.journey_photo_id}`,
      src: journeyPhoto(p.photo_id, 'original'),
      thumbSrc: journeyPhoto(p.photo_id, 'thumbnail'),
      caption: p.caption?.trim() || p.journey_title,
      provider: p.provider,
      mediaType: p.media_type,
    });
  }
  return out;
}

/** The open entry's origin the media are read through: its first trip place or saved place. */
function originKey(entry: PlacesLibraryEntry | null): string | null {
  const o = entry?.origins[0];
  if (!o) return null;
  return o.kind === 'trip' ? `trip:${o.place_id}` : `list:${o.collection_place_id}`;
}

/**
 * The pictures and trip files of a place of All places (PLC-19, PLC-20), for the
 * desktop and the phone sheet: the place's own images from its trips and lists,
 * the photos of journey entries made from it, and the files a trip attached to
 * it, each with where it comes from and only where the reader may open it.
 */
export function usePlaceMedia(entry: PlacesLibraryEntry | null, t?: TranslationFn, onChanged?: () => void) {
  const toast = useToast();
  const [media, setMedia] = useState<{ key: string; res: PlaceMediaResponse } | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [seq, setSeq] = useState(0);
  const [uploading, setUploading] = useState(false);
  /** The target picked when there are several, until the file dialog answers. */
  const [choosing, setChoosing] = useState(false);
  const key = originKey(entry);
  const targets = useMemo(() => mediaTargets(entry), [entry]);

  useEffect(() => {
    if (!key) return;
    const [kind, id] = key.split(':');
    const ctrl = new AbortController();
    placeVisitsRepo
      .media(kind as PlacesLibraryKind, Number(id), ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted) setMedia({ key, res });
      })
      // Pictures are extra: without them the sheet simply shows none.
      .catch(() => {
        if (!ctrl.signal.aborted) setMedia({ key, res: { images: [], journey_photos: [], files: [] } });
      });
    return () => ctrl.abort();
  }, [key, seq]);

  const current = media && media.key === key ? media.res : null;
  const photos = useMemo(() => photosOf(current), [current]);
  const files: PlaceMediaFile[] = current?.files ?? [];

  /**
   * Adds the picked files where each target keeps them: a trip takes every file,
   * a list one picture (the first image picked). Several targets ("everywhere")
   * get the same files, each as it can keep them.
   */
  const upload = async (to: readonly MediaTarget[], picked: readonly File[]) => {
    const jobs = to.flatMap((target) =>
      (target.kind === 'list' ? picked.filter((f) => f.type.startsWith('image/')).slice(0, 1) : picked).map(
        (file) => [target, file] as const
      )
    );
    if (!jobs.length || uploading) return;
    setUploading(true);
    setChoosing(false);
    let uploaded = 0;
    try {
      for (const [target, file] of jobs) {
        await placesLibraryRepo.uploadMedia(target.ref, file);
        uploaded++;
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, t ? t('files.uploadError') : 'Upload failed'));
    } finally {
      setUploading(false);
      // What did go up shows, even when a later file failed, and a list's new picture reaches the place.
      if (uploaded > 0) {
        setSeq((n) => n + 1);
        onChanged?.();
      }
    }
  };

  /** The place's own picture now, to mark it among the photos. */
  const cover = entry?.image_url ?? null;
  /** A photo that may become the place's picture: one of the place's own images, not a journey's. */
  const canCover = (photo: PlacePhoto) => targets.length > 0 && photo.id.startsWith('img:') && photo.src !== cover;

  /** The photo as the place's picture in every list and trip the reader may change it in. */
  const setCover = async (photo: PlacePhoto) => {
    if (!canCover(photo) || uploading) return;
    setUploading(true);
    try {
      for (const target of targets) await placesLibraryRepo.setImage(target.ref, photo.src);
      setSeq((n) => n + 1);
      onChanged?.();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t ? t('common.error') : 'Error'));
    } finally {
      setUploading(false);
    }
  };

  return {
    cover,
    canCover,
    setCover,
    photos,
    files,
    open,
    setOpen,
    close: () => setOpen(null),
    targets,
    choosing,
    setChoosing,
    upload,
    uploading,
  };
}
