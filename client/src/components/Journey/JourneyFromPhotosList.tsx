import type { JourneyEntriesFromPhotosCluster } from '@trek/shared';
import { Check, Image as ImageIcon, MapPin } from 'lucide-react';
import { useTranslation } from '../../i18n';
import type { useJourneyEntriesFromPhotos } from './useJourneyEntriesFromPhotos';

type FromPhotos = ReturnType<typeof useJourneyEntriesFromPhotos>;

function Cover({ src }: { src: string | null }) {
  if (!src) {
    return (
      <span className="flex h-12 w-12 flex-none items-center justify-center rounded-xl bg-surface-secondary text-content-faint">
        <ImageIcon size={16} />
      </span>
    );
  }
  return <img src={src} alt="" className="h-12 w-12 flex-none rounded-xl object-cover" loading="lazy" />;
}

/**
 * The groups the gallery's loose photos fall into (#1920), one row each: a
 * tick, the first picture, a title to keep or change, and when and how many.
 * The desktop dialog and the phone sheet both draw this list.
 */
export default function JourneyFromPhotosList({
  state,
  coverOf,
}: {
  state: FromPhotos;
  /** The thumbnail of a gallery photo, or null for a clip without a poster. */
  coverOf: (galleryPhotoId: number) => string | null;
}) {
  const { t, locale } = useTranslation();

  const dayOf = (cluster: JourneyEntriesFromPhotosCluster) =>
    new Date(`${cluster.date}T00:00:00`).toLocaleDateString(locale || undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });

  if (state.loading && state.clusters.length === 0) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[68px] animate-pulse rounded-2xl bg-surface-secondary" />
        ))}
      </div>
    );
  }

  if (state.error) {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <p className="text-body text-content-muted">{state.error}</p>
        <button
          type="button"
          onClick={state.retry}
          className="rounded-full bg-surface-secondary px-3.5 py-1.5 text-caption font-semibold text-content hover:bg-surface-tertiary"
        >
          {t('common.errorRetry')}
        </button>
      </div>
    );
  }

  const skippedPhotos = state.withoutCaptureTime > 0 && (
    <p className="px-1 pt-1 text-caption text-content-faint">
      {t('journey.fromPhotos.withoutTime', { count: state.withoutCaptureTime })}
    </p>
  );

  if (state.clusters.length === 0) {
    return (
      <div className="py-6 text-center">
        <p className="text-body text-content-muted">{t('journey.fromPhotos.empty')}</p>
        {skippedPhotos}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2" aria-busy={state.loading || state.busy}>
      {state.clusters.map((cluster) => {
        const on = state.isSelected(cluster);
        return (
          <div
            key={`${cluster.date}-${cluster.coverPhotoId}`}
            className={`flex items-center gap-3 rounded-2xl border p-2.5 transition-colors ${
              on ? 'border-edge bg-surface-card' : 'border-edge-faint opacity-60'
            }`}
          >
            <button
              type="button"
              role="checkbox"
              aria-checked={on}
              aria-label={state.titleOf(cluster).trim() || cluster.suggestedTitle}
              disabled={state.busy}
              onClick={() => state.toggle(cluster)}
              className={`flex h-6 w-6 flex-none items-center justify-center rounded-full border transition-colors ${
                on ? 'border-accent bg-accent text-accent-text' : 'border-edge text-transparent'
              }`}
            >
              <Check size={13} strokeWidth={2.6} />
            </button>
            <Cover src={coverOf(cluster.coverPhotoId)} />
            <div className="min-w-0 flex-1">
              <input
                value={state.titleOf(cluster)}
                placeholder={cluster.suggestedTitle}
                onChange={(e) => state.rename(cluster, e.target.value)}
                disabled={!on || state.busy}
                maxLength={255}
                aria-label={t('common.title')}
                className="-mx-1.5 w-[calc(100%+12px)] truncate rounded-lg bg-transparent px-1.5 py-0.5 text-body font-semibold text-content outline-none hover:bg-surface-secondary focus:bg-surface-secondary disabled:hover:bg-transparent"
              />
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-caption text-content-faint">
                <span>{dayOf(cluster)}</span>
                <span className="tabular-nums">
                  {cluster.startTime === cluster.endTime
                    ? cluster.startTime
                    : t('journey.fromPhotos.timeRange', { start: cluster.startTime, end: cluster.endTime })}
                </span>
                <span className="rounded-full bg-surface-secondary px-1.5 py-px tabular-nums">
                  {t('journey.fromPhotos.photoCount', { count: cluster.photoCount })}
                </span>
                {cluster.lat === null && (
                  <span className="inline-flex items-center gap-0.5">
                    <MapPin size={10} />
                    {t('journey.fromPhotos.noPlace')}
                  </span>
                )}
              </div>
            </div>
          </div>
        );
      })}
      {skippedPhotos}
    </div>
  );
}
