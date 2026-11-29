import type { PlacesLibraryEntry } from '@trek/shared';
import { ChevronRight, FileText } from 'lucide-react';
import { usePlaceMedia } from '../../../components/Collections/usePlaceMedia';
import PhotoLightbox from '../../../components/Journey/PhotoLightbox';
import type { TranslationFn } from '../../../types';
import { Eyebrow } from './MCollSheetKit';

/** How many pictures the phone's row shows before it counts the rest on the last one. */
const SHOWN = 6;

/** The pictures and trip files of a place on the phone (PLC-19, PLC-20); the logic is the desktop sheet's. */
export default function MPlaceMediaSection({ entry, t }: { entry: PlacesLibraryEntry; t: TranslationFn }) {
  const m = usePlaceMedia(entry);
  if (m.photos.length === 0 && m.files.length === 0) return null;
  const rest = m.photos.length - SHOWN;
  return (
    <>
      {m.photos.length > 0 && (
        <>
          <Eyebrow className="mb-[6px] mt-4">{t('places.media.photos').toUpperCase()}</Eyebrow>
          <div className="grid grid-cols-3 gap-[6px]">
            {m.photos.slice(0, SHOWN).map((p, i) => (
              <button
                key={p.id}
                type="button"
                onClick={() => m.setOpen(i)}
                className="relative aspect-square overflow-hidden rounded-xl bg-m-ic"
                aria-label={p.caption}
              >
                <img src={p.thumbSrc} alt="" loading="lazy" className="h-full w-full object-cover" />
                {i === SHOWN - 1 && rest > 0 && (
                  <>
                    <span className="absolute inset-0 bg-m-sheet opacity-75" />
                    <span className="absolute inset-0 grid place-items-center text-body font-bold text-m-ink">
                      +{rest}
                    </span>
                  </>
                )}
              </button>
            ))}
          </div>
        </>
      )}
      {m.files.length > 0 && (
        <>
          <Eyebrow className="mb-[6px] mt-4">{t('places.media.files').toUpperCase()}</Eyebrow>
          <div className="flex flex-col gap-2">
            {m.files.map((f) => (
              <a
                key={f.file_id}
                href={f.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-[10px] rounded-2xl border border-m-rowbr bg-m-sheet p-3"
              >
                <span className="flex h-[34px] w-[34px] flex-none items-center justify-center rounded-[10px] bg-m-ic text-m-muted">
                  <FileText size={15} />
                </span>
                <span className="min-w-0 flex-1">
                  <span dir="auto" className="block truncate text-body font-bold text-m-ink">
                    {f.original_name}
                  </span>
                  <span className="block truncate text-caption text-m-muted">{f.trip_title}</span>
                </span>
                <ChevronRight size={16} className="flex-none text-m-faint rtl:-scale-x-100" />
              </a>
            ))}
          </div>
        </>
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
