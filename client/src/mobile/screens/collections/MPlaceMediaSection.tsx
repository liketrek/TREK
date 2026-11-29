import type { PlacesLibraryEntry } from '@trek/shared';
import { Bookmark, ChevronRight, FileText, Images, Layers, Loader2, Luggage, Plus, Upload } from 'lucide-react';
import { useMediaAdd } from '../../../components/Collections/mediaAdd';
import { usePlaceMedia, type MediaTarget } from '../../../components/Collections/usePlaceMedia';
import PhotoLightbox from '../../../components/Journey/PhotoLightbox';
import type { TranslationFn } from '../../../types';
import MPlaceCard, { M_ICO, M_ROW } from './MPlaceCard';
import './libraryCover.css';

/** How many pictures the phone's grid shows before it counts the rest on the last one. */
const SHOWN = 6;

type Media = ReturnType<typeof usePlaceMedia>;

/** Where an upload goes, asked when the place takes one in more than one trip or list. */
function MTargetChoice({ m, pick, t }: { m: Media; pick: (target: MediaTarget | 'all') => void; t: TranslationFn }) {
  if (!m.choosing) return null;
  const chip =
    'inline-flex h-[30px] items-center gap-[5px] rounded-full border border-m-rowbr bg-m-ic px-3 text-caption font-semibold text-m-ink';
  return (
    <div className="flex flex-wrap items-center gap-[6px] rounded-[14px] border border-m-rowbr bg-m-inner py-[6px] pe-[6px] ps-3">
      <span className="me-1 text-caption font-semibold text-m-faint">{t('placeMedia.where')}</span>
      <button type="button" onClick={() => pick('all')} className={chip}>
        <Layers size={12} /> {t('placeMedia.everywhere')}
      </button>
      {m.targets.map((x) => (
        <button key={x.key} type="button" onClick={() => pick(x)} className={chip}>
          {x.kind === 'trip' ? <Luggage size={12} /> : <Bookmark size={12} />}
          {t(x.kind === 'trip' ? 'placeMedia.toTrip' : 'placeMedia.toList', { name: x.source })}
        </button>
      ))}
    </div>
  );
}

/** The pictures and trip files of a place on the phone (PLC-19, PLC-20); the logic is the desktop view's. */
export function MPlaceMediaView({
  state: m,
  label,
  t,
}: {
  state: ReturnType<typeof usePlaceMedia>;
  label: string;
  t: TranslationFn;
}) {
  const add = useMediaAdd(m);
  const canAdd = m.targets.length > 0;
  if (m.photos.length === 0 && m.files.length === 0 && !canAdd) return null;
  const rest = m.photos.length - SHOWN;
  const addAction = canAdd && (
    <button
      type="button"
      onClick={add.start}
      disabled={m.uploading}
      aria-label={t('placeMedia.add')}
      className="flex h-7 w-7 items-center justify-center rounded-full bg-m-ic text-m-ink disabled:opacity-50"
    >
      {m.uploading ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
    </button>
  );
  return (
    <>
      {add.field}
      {m.photos.length === 0 && m.files.length === 0 && (
        <MPlaceCard icon={<Images size={14} />} title={t('placeSheet.tab.media')}>
          <button
            type="button"
            onClick={add.start}
            disabled={m.uploading}
            className="flex w-full flex-col items-center gap-1 rounded-[14px] border-[1.5px] border-dashed border-m-rowbr px-4 py-6 text-center text-caption text-m-muted"
          >
            {m.uploading ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />}
            <span className="text-body font-semibold text-m-ink">{t('placeMedia.addFirst')}</span>
            <span>{t('placeMedia.hint')}</span>
          </button>
          <MTargetChoice m={m} pick={add.pick} t={t} />
        </MPlaceCard>
      )}
      {m.photos.length > 0 && (
        <MPlaceCard
          icon={<Images size={14} />}
          title={t('places.media.photos')}
          count={m.photos.length}
          action={addAction}
        >
          <MTargetChoice m={m} pick={add.pick} t={t} />
          <div className="grid grid-cols-3 gap-[6px]">
            {m.photos.slice(0, SHOWN).map((p, i) => {
              const more = i === SHOWN - 1 && rest > 0;
              return (
                <div key={p.id} className="relative aspect-square overflow-hidden rounded-xl bg-m-ic">
                  <button
                    type="button"
                    onClick={() => m.setOpen(i)}
                    className="relative block h-full w-full"
                    aria-label={p.caption}
                  >
                    <img src={p.thumbSrc} alt="" loading="lazy" className="h-full w-full object-cover" />
                    {more && (
                      <>
                        <span className="absolute inset-0 bg-m-sheet opacity-75" />
                        <span className="absolute inset-0 grid place-items-center text-body font-bold text-m-ink">
                          +{rest}
                        </span>
                      </>
                    )}
                  </button>
                  {p.src === m.cover && (
                    <span className="m-photo-chip pointer-events-none absolute bottom-[5px] start-[5px]">
                      {t('placeMedia.isCover')}
                    </span>
                  )}
                  {m.canCover(p) && !more && (
                    <button
                      type="button"
                      onClick={() => void m.setCover(p)}
                      disabled={m.uploading}
                      aria-label={t('placeMedia.setCover')}
                      className="m-photo-chip absolute end-[5px] top-[5px] flex h-7 w-7 items-center justify-center"
                    >
                      <ImageUp size={13} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </MPlaceCard>
      )}
      {m.files.length > 0 && (
        <MPlaceCard
          icon={<FileText size={14} />}
          title={t('places.media.files')}
          count={m.files.length}
          action={m.photos.length === 0 ? addAction : undefined}
        >
          {m.photos.length === 0 && <MTargetChoice m={m} pick={add.pick} t={t} />}
          {m.files.map((f) => (
            <a key={f.file_id} href={f.url} target="_blank" rel="noreferrer" className={M_ROW}>
              <span className={M_ICO}>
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
        </MPlaceCard>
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

export default function MPlaceMediaSection({ entry, t }: { entry: PlacesLibraryEntry; t: TranslationFn }) {
  const m = usePlaceMedia(entry, t);
  return <MPlaceMediaView state={m} label={entry.name} t={t} />;
}
