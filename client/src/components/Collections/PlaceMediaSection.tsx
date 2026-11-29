import type { PlacesLibraryEntry } from '@trek/shared';
import { FileText, Images } from 'lucide-react';
import React from 'react';
import type { TranslationFn } from '../../types';
import PhotoLightbox from '../Journey/PhotoLightbox';
import { usePlaceMedia } from './usePlaceMedia';

/** How many pictures the strip shows before it counts the rest on the last one. */
const SHOWN = 8;

/**
 * The pictures and the trip files of a place of All places (PLC-19, PLC-20), in
 * the desktop sheet: a strip of pictures that opens the lightbox, and the files
 * a trip attached to the place, each naming where it comes from.
 */
export default function PlaceMediaSection({
  entry,
  t,
}: {
  entry: PlacesLibraryEntry;
  t: TranslationFn;
}): React.ReactElement | null {
  const m = usePlaceMedia(entry);
  if (m.photos.length === 0 && m.files.length === 0) return null;
  const rest = m.photos.length - SHOWN;
  return (
    <>
      {m.photos.length > 0 && (
        <section className="col-detail-field">
          <div className="col-detail-label">
            <Images size={12} /> {t('places.media.photos')}
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {m.photos.slice(0, SHOWN).map((p, i) => (
              <button
                key={p.id}
                type="button"
                onClick={() => m.setOpen(i)}
                className="relative aspect-square overflow-hidden rounded-lg bg-surface-secondary"
                aria-label={p.caption}
              >
                <img src={p.thumbSrc} alt="" loading="lazy" className="h-full w-full object-cover" />
                {i === SHOWN - 1 && rest > 0 && (
                  <>
                    <span className="absolute inset-0 bg-surface-card opacity-75" />
                    <span className="absolute inset-0 grid place-items-center text-body font-bold text-content">
                      +{rest}
                    </span>
                  </>
                )}
              </button>
            ))}
          </div>
        </section>
      )}
      {m.files.length > 0 && (
        <section className="col-detail-field">
          <div className="col-detail-label">
            <FileText size={12} /> {t('places.media.files')}
          </div>
          {m.files.map((f) => (
            <a key={f.file_id} href={f.url} target="_blank" rel="noreferrer" className="col-origin">
              <span className="col-origin-head">
                <span className="col-origin-ico">
                  <FileText size={16} />
                </span>
                <span className="col-origin-title">
                  <span className="nm">{f.original_name}</span>
                  <span className="sub">{f.trip_title}</span>
                </span>
              </span>
            </a>
          ))}
        </section>
      )}
      {m.open !== null && (
        <PhotoLightbox
          photos={m.photos.map((p) => ({
            id: p.id,
            src: p.src,
            thumbSrc: p.thumbSrc,
            caption: p.caption,
            provider: p.provider,
            mediaType: p.mediaType,
          }))}
          startIndex={m.open}
          onClose={m.close}
          label={entry.name}
        />
      )}
    </>
  );
}
