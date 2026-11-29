import type { PlacesLibraryEntry } from '@trek/shared';
import { Bookmark, FileText, Images, Layers, Loader2, Luggage, Plus, Upload } from 'lucide-react';
import React from 'react';
import type { TranslationFn } from '../../types';
import PhotoLightbox from '../Journey/PhotoLightbox';
import { Tooltip } from '../shared/Tooltip';
import PlaceCard from './PlaceCard';
import { useMediaAdd } from './mediaAdd';
import { usePlaceMedia, type MediaTarget } from './usePlaceMedia';

type Media = ReturnType<typeof usePlaceMedia>;

/** How many pictures the strip shows before it counts the rest on the last one. */
const SHOWN = 8;

/** Where an upload goes, asked when the place takes one in more than one trip or list. */
function TargetChoice({ m, pick, t }: { m: Media; pick: (target: MediaTarget | 'all') => void; t: TranslationFn }) {
  if (!m.choosing) return null;
  return (
    <div className="place-editor-for">
      <span className="me-1">{t('placeMedia.where')}</span>
      <button type="button" data-no-press onClick={() => pick('all')} className="place-for-chip">
        <Layers size={12} /> {t('placeMedia.everywhere')}
      </button>
      {m.targets.map((x) => (
        <button key={x.key} type="button" data-no-press onClick={() => pick(x)} className="place-for-chip">
          {x.kind === 'trip' ? <Luggage size={12} /> : <Bookmark size={12} />}
          {t(x.kind === 'trip' ? 'placeMedia.toTrip' : 'placeMedia.toList', { name: x.source })}
        </button>
      ))}
    </div>
  );
}

/**
 * The pictures and the trip files of a place of All places (PLC-19, PLC-20), in
 * the desktop sheet: a strip of pictures that opens the lightbox, and the files
 * a trip attached to the place, each naming where it comes from.
 */
export function PlaceMediaView({
  state: m,
  label,
  t,
}: {
  state: ReturnType<typeof usePlaceMedia>;
  /** The place's name, for the lightbox. */
  label: string;
  t: TranslationFn;
}): React.ReactElement | null {
  const add = useMediaAdd(m);
  const canAdd = m.targets.length > 0;
  if (m.photos.length === 0 && m.files.length === 0 && !canAdd) return null;
  const rest = m.photos.length - SHOWN;
  const addAction = canAdd && (
    <button type="button" onClick={add.start} disabled={m.uploading} className="col-detail-action">
      {m.uploading ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} {t('placeMedia.add')}
    </button>
  );
  return (
    <>
      {add.field}
      {m.photos.length === 0 && m.files.length === 0 && (
        <PlaceCard icon={Images} title={t('placeSheet.tab.media')}>
          <button type="button" onClick={add.start} disabled={m.uploading} className="place-dropzone">
            {m.uploading ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />}
            <span className="font-semibold text-content">{t('placeMedia.addFirst')}</span>
            <span>{t('placeMedia.hint')}</span>
          </button>
          <TargetChoice m={m} pick={add.pick} t={t} />
        </PlaceCard>
      )}
      {m.photos.length > 0 && (
        <PlaceCard icon={Images} title={t('places.media.photos')} count={m.photos.length} action={addAction}>
          <TargetChoice m={m} pick={add.pick} t={t} />
          <div className="grid grid-cols-4 gap-1.5">
            {m.photos.slice(0, SHOWN).map((p, i) => (
              <div key={p.id} className="place-photo">
                <button
                  type="button"
                  onClick={() => m.setOpen(i)}
                  className="relative block h-full w-full"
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
                {p.src === m.cover && <span className="place-photo-badge">{t('placeMedia.isCover')}</span>}
                {m.canCover(p) && !(i === SHOWN - 1 && rest > 0) && (
                  <Tooltip label={t('placeMedia.setCover')}>
                    <button
                      type="button"
                      onClick={() => void m.setCover(p)}
                      disabled={m.uploading}
                      aria-label={t('placeMedia.setCover')}
                      className="place-photo-cover"
                    >
                      <ImageUp size={13} />
                    </button>
                  </Tooltip>
                )}
              </div>
            ))}
          </div>
        </PlaceCard>
      )}
      {m.files.length > 0 && (
        <PlaceCard
          rows
          icon={FileText}
          title={t('places.media.files')}
          count={m.files.length}
          action={m.photos.length === 0 ? addAction : undefined}
        >
          {m.photos.length === 0 && <TargetChoice m={m} pick={add.pick} t={t} />}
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
        </PlaceCard>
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
          label={label}
        />
      )}
    </>
  );
}

export default function PlaceMediaSection({
  entry,
  t,
}: {
  entry: PlacesLibraryEntry;
  t: TranslationFn;
}): React.ReactElement | null {
  const m = usePlaceMedia(entry, t);
  return <PlaceMediaView state={m} label={entry.name} t={t} />;
}
