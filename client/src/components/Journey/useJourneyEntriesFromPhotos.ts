import type { JourneyEntriesFromPhotosCluster, JourneyEntriesFromPhotosPreviewResponse } from '@trek/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../../i18n';
import { journeyEntriesFromPhotosRepo } from '../../repo/journeyEntriesFromPhotosRepo';
import { browserTimeZone } from '../../utils/localDate';
import { useToast } from '../shared/Toast';
import {
  carryChoice,
  chooseAll,
  clusterKey,
  renameCluster,
  requestOf,
  toggleCluster,
  type FromPhotosChoice,
} from './journeyEntriesFromPhotosModel';

/** What the desktop dialog and the phone sheet are opened with. */
interface JourneyEntriesFromPhotosOptions {
  journeyId: number;
  /** Drafts were written: the journey is read again. */
  onCreated: () => void;
  onClose: () => void;
}

interface Answer {
  key: string;
  preview: JourneyEntriesFromPhotosPreviewResponse | null;
  failed: boolean;
}

const NO_ANSWER: Answer = { key: '', preview: null, failed: false };

/**
 * The preview of the gallery's photos as proposed entries, read again when
 * the gap changes or on retry; the choice carries over to the groups that are
 * still there. The last answer stays shown while the next one is read.
 */
function usePreview(journeyId: number, maxGapMinutes: number | undefined, timezone: string | undefined, lang: string) {
  const [reloadToken, setReloadToken] = useState(0);
  const requestKey = `${journeyId}|${maxGapMinutes ?? ''}|${timezone ?? ''}|${lang}|${reloadToken}`;
  const [answer, setAnswer] = useState<Answer>(NO_ANSWER);
  const [chosen, setChosen] = useState<{ keys: number[]; choice: FromPhotosChoice } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    journeyEntriesFromPhotosRepo
      .preview(
        journeyId,
        { ...(maxGapMinutes ? { maxGapMinutes } : {}), ...(timezone ? { timezone } : {}), lang },
        controller.signal
      )
      .then((preview) => {
        if (cancelled) return;
        setAnswer({ key: requestKey, preview, failed: false });
        setChosen((prev) => ({
          keys: preview.clusters.map(clusterKey),
          choice: carryChoice(prev?.choice ?? null, prev?.keys ?? [], preview.clusters),
        }));
      })
      .catch(() => {
        if (!cancelled) setAnswer((prev) => ({ key: requestKey, preview: prev.preview, failed: true }));
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [journeyId, maxGapMinutes, timezone, lang, requestKey]);

  const update = useCallback(
    (change: (choice: FromPhotosChoice) => FromPhotosChoice) =>
      setChosen((prev) => (prev ? { ...prev, choice: change(prev.choice) } : prev)),
    []
  );

  return {
    preview: answer.preview,
    loading: answer.key !== requestKey,
    failed: answer.key === requestKey && answer.failed,
    choice: chosen?.choice ?? null,
    update,
    reload: useCallback(() => setReloadToken((n) => n + 1), []),
  };
}

/**
 * Journal entries made from the photos of the journey's gallery (#1920), for
 * the desktop dialog and the phone sheet alike: the gallery photos on no
 * entry grouped by local day, time and place, the choice of groups and their
 * titles, and the create. Nothing is written before `submit`; the entries
 * are drafts, and a photo put on an entry meanwhile is left out by the server
 * and reported. Markup-free: the views only render what it answers.
 */
export function useJourneyEntriesFromPhotos({ journeyId, onCreated, onClose }: JourneyEntriesFromPhotosOptions) {
  const { t, locale } = useTranslation();
  const toast = useToast();
  const timezone = useMemo(() => browserTimeZone(), []);
  const [maxGapMinutes, setMaxGapMinutes] = useState<number | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const state = usePreview(journeyId, maxGapMinutes, timezone, locale);
  const { preview, choice, update, reload, loading, failed } = state;
  const canUsePreview = !loading && !failed;
  const clusters = useMemo<JourneyEntriesFromPhotosCluster[]>(() => preview?.clusters ?? [], [preview]);
  const request = useMemo(
    () => (choice ? requestOf(clusters, choice, { timezone, lang: locale }) : null),
    [clusters, choice, timezone, locale]
  );

  const submit = useCallback(async () => {
    if (!request || busy || !canUsePreview) return;
    setBusy(true);
    try {
      const result = await journeyEntriesFromPhotosRepo.create(journeyId, request);
      const created = result.entries.length;
      if (created > 0) toast.success(t('journey.fromPhotos.created', { count: created }));
      else toast.info(t('journey.fromPhotos.nothingCreated'));
      if (result.skippedPhotoIds.length > 0) {
        toast.info(t('journey.fromPhotos.skipped', { count: result.skippedPhotoIds.length }));
      }
      if (created > 0) onCreated();
      onClose();
    } catch {
      // Nothing was written: the create is one transaction. Read the gallery again, it may have changed.
      toast.error(t('journey.fromPhotos.createFailed'));
      reload();
    } finally {
      setBusy(false);
    }
  }, [request, busy, canUsePreview, journeyId, toast, t, onCreated, onClose, reload]);

  return {
    clusters,
    /** Gallery photos on no entry that do not know when they were taken and so are in no group. */
    withoutCaptureTime: preview?.withoutCaptureTime ?? 0,
    /** The gap the groups were cut with, in minutes. */
    maxGapMinutes: preview?.maxGapMinutes ?? maxGapMinutes ?? null,
    setMaxGapMinutes,
    loading: state.loading,
    /** Translated; null while the last preview did not fail. */
    error: state.failed ? t('journey.fromPhotos.previewFailed') : null,
    retry: reload,
    isSelected: (cluster: JourneyEntriesFromPhotosCluster) => !!choice?.selected.has(clusterKey(cluster)),
    titleOf: (cluster: JourneyEntriesFromPhotosCluster) =>
      choice?.titles[clusterKey(cluster)] ?? cluster.suggestedTitle,
    selectedCount: request?.groups.length ?? 0,
    toggle: (cluster: JourneyEntriesFromPhotosCluster) => update((c) => toggleCluster(c, clusterKey(cluster))),
    selectAll: (on: boolean) => update((c) => chooseAll(c, clusters, on)),
    rename: (cluster: JourneyEntriesFromPhotosCluster, title: string) =>
      update((c) => renameCluster(c, clusterKey(cluster), title)),
    busy,
    canSubmit: !!request && !busy && canUsePreview,
    submit: () => void submit(),
  };
}
