import React from 'react';
import PhotoLightbox from '../Journey/PhotoLightbox';
import type { usePlaceMedia } from './usePlaceMedia';

/** The open picture of a place's media, for the desktop sheet and the phone sheet alike. */
export default function PlaceMediaLightbox({
  media,
  label,
}: {
  media: ReturnType<typeof usePlaceMedia>;
  label: string;
}): React.ReactElement | null {
  if (media.open === null) return null;
  return (
    <PhotoLightbox
      photos={media.photos.map((p) => ({
        id: p.id,
        src: p.src,
        thumbSrc: p.thumbSrc,
        caption: p.caption,
        provider: p.provider,
        mediaType: p.mediaType,
      }))}
      startIndex={media.open}
      onClose={media.close}
      label={label}
    />
  );
}
