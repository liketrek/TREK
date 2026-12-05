import { EyeOff, MapPin, NotebookPen, Pencil, Play } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import JournalBody from '../../../components/Journey/JournalBody';
import PhotoLightbox from '../../../components/Journey/PhotoLightbox';
import { cardTitle } from '../../../components/Journey/journeyCard';
import { useTranslation } from '../../../i18n';
import { photoUrl, posterlessVideo } from '../../../pages/journeyDetail/JourneyDetailPage.helpers';
import type { JourneyEntry, JourneyPhoto } from '../../../store/journeyStore';
import { useSettingsStore } from '../../../store/settingsStore';
import { formatClockTime } from '../../../utils/formatters';
import MIconBtn from '../../components/MIconBtn';
import MSheet from '../../components/MSheet';
import { DETAIL_SECTION_TITLE } from '../trip/sheets/MTripSheetUi';
import { FormSheetBody, FormSheetHeader, FormSheetSection } from '../trip/sheets/PlSheetChrome';
import MJourneyVerdict from './MJourneyVerdict';
import { moodMeta, weatherMeta } from './mobileJourneyMeta';

interface Props {
  entry: JourneyEntry;
  showVerdict: boolean;
  showMood: boolean;
  showWeather: boolean;
  comments?: ReactNode;
  onEdit?: () => void;
  onClose: () => void;
}

export default function MJourneyEntryRead({
  entry,
  showVerdict,
  showMood,
  showWeather,
  comments,
  onEdit,
  onClose,
}: Props) {
  const { t, language } = useTranslation();
  const is12h = useSettingsStore((s) => s.settings.time_format === '12h');
  const [photoIndex, setPhotoIndex] = useState<number | null>(null);
  const title = cardTitle(entry, t);
  const date = entry.entry_date
    ? new Date(`${entry.entry_date}T00:00:00Z`).toLocaleDateString(language, {
        weekday: 'short',
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      })
    : '';
  const time = entry.entry_time ? formatClockTime(entry.entry_time.slice(0, 5), is12h) : '';
  const when = [date, time].filter(Boolean).join(', ');
  const photos = entry.photos ?? [];
  const lead = photos[0];
  const mood = showMood ? moodMeta(entry.mood) : undefined;
  const weather = showWeather ? weatherMeta(entry.weather) : undefined;
  const metadata = [
    ...(mood ? [{ label: t('journey.editor.mood'), value: t(mood.labelKey), Icon: mood.icon }] : []),
    ...(weather ? [{ label: t('journey.editor.weather'), value: t(weather.labelKey), Icon: weather.icon }] : []),
  ];
  const tags = entry.tags ?? [];

  const photoTile = (photo: JourneyPhoto, index: number, className: string) => (
    <button
      key={photo.id}
      type="button"
      aria-label={photo.caption || `${t('journey.photo.add')} ${index + 1}`}
      aria-haspopup="dialog"
      onClick={() => setPhotoIndex(index)}
      className={`relative overflow-hidden rounded-2xl bg-m-ic ${className}`}
    >
      {!posterlessVideo(photo) && (
        <img
          src={photoUrl(photo, index === 0 ? 'preview' : 'thumbnail')}
          alt=""
          loading={index === 0 ? 'eager' : 'lazy'}
          className="absolute inset-0 size-full object-cover"
        />
      )}
      {photo.media_type === 'video' && (
        <span className="absolute inset-0 grid place-items-center" aria-hidden>
          <span className="grid size-10 place-items-center rounded-full bg-m-act text-m-actfg">
            <Play size={16} fill="currentColor" />
          </span>
        </span>
      )}
    </button>
  );

  const renderPhotosAndLocation = () => (
    <>
      {lead && (
        <div className="space-y-2">
          <figure>
            {photoTile(lead, 0, 'block aspect-video max-h-[34vh] w-full')}
            {lead.caption && (
              <figcaption className="mt-1.5 text-caption text-m-muted">
                <bdi>{lead.caption}</bdi>
              </figcaption>
            )}
          </figure>
          {photos.length > 1 && (
            <div className="m-no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {photos.slice(1).map((photo, index) => photoTile(photo, index + 1, 'size-16 shrink-0'))}
            </div>
          )}
        </div>
      )}
      {entry.location_name && entry.location_name !== title && (
        <p
          className={`flex w-full items-center gap-2 rounded-xl bg-m-ic px-3 py-2 text-control text-m-ink ${lead ? '!mt-2' : ''}`}
        >
          <MapPin size={14} className="shrink-0 text-m-muted" aria-hidden />
          <bdi className="min-w-0 [overflow-wrap:anywhere]">{entry.location_name}</bdi>
        </p>
      )}
    </>
  );

  return (
    <>
      <MSheet open onClose={onClose} covered={photoIndex !== null} material="glass" form ariaLabel={title}>
        <FormSheetHeader
          icon={NotebookPen}
          title={<bdi>{title}</bdi>}
          subtitle={when}
          onClose={onClose}
          closeLabel={t('common.close')}
          trailing={
            onEdit && (
              <MIconBtn variant="neutral" size={40} onClick={onEdit} ariaLabel={t('common.edit')}>
                <Pencil size={16} aria-hidden />
              </MIconBtn>
            )
          }
        />
        <FormSheetBody className="space-y-4">
          {renderPhotosAndLocation()}
          {entry.story?.trim() && (
            <FormSheetSection>
              <div className="min-w-0 overflow-x-auto rounded-xl border border-m-rowbr bg-m-sheetop p-3 text-body font-normal text-m-ink [--journal-accent:var(--m-ink)] [--journal-border:var(--m-rowbr)] [--journal-muted:var(--m-muted)] [overflow-wrap:anywhere]">
                <JournalBody text={entry.story} />
              </div>
            </FormSheetSection>
          )}
          {showVerdict && entry.pros_cons && <MJourneyVerdict value={entry.pros_cons} />}
          {metadata.length > 0 && (
            <dl className="divide-y divide-m-rowbr rounded-2xl bg-m-ic px-3">
              {metadata.map(({ label, value, Icon }) => (
                <div
                  key={label}
                  className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-2 text-control"
                >
                  <dt className="text-m-muted">{label}</dt>
                  <dd className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-m-sheetop px-2 py-1 text-caption font-semibold text-m-ink">
                    <Icon size={14} className="shrink-0" aria-hidden />
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('journey.editor.tags')}>
              {tags.map((tag) => (
                <bdi
                  key={tag}
                  className="max-w-full break-words rounded-lg bg-m-ic px-2 py-1 text-caption text-m-muted"
                >
                  {tag}
                </bdi>
              ))}
            </div>
          )}
          {entry.stats_excluded && (
            <p className="flex items-center gap-1.5 text-caption text-m-muted">
              <EyeOff size={14} aria-hidden />
              {t('journey.editor.statsExcluded')}
            </p>
          )}
          {comments && (
            <section>
              <h2 className={`${DETAIL_SECTION_TITLE} mb-2.5`}>{t('journey.comments.title')}</h2>
              <div className="rounded-2xl bg-m-ic px-3 py-2.5">{comments}</div>
            </section>
          )}
        </FormSheetBody>
      </MSheet>
      {photoIndex !== null && (
        <PhotoLightbox
          photos={photos.map((photo) => ({
            id: String(photo.id),
            src: photoUrl(photo, 'original'),
            thumbSrc: photoUrl(photo),
            caption: photo.caption,
            provider: photo.provider,
            asset_id: photo.asset_id,
            owner_id: photo.owner_id,
            mediaType: photo.media_type,
          }))}
          startIndex={photoIndex}
          onClose={() => setPhotoIndex(null)}
        />
      )}
    </>
  );
}
