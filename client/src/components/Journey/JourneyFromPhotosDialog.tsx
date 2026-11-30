import { Images } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from '../../i18n';
import {
  DialogButton,
  DialogFooter,
  DialogHeader,
  DialogShell,
  DialogTile,
  FooterSpacer,
  NEUTRAL_TINT,
} from '../shared/DialogShell';
import JourneyFromPhotosList from './JourneyFromPhotosList';
import { useJourneyEntriesFromPhotos } from './useJourneyEntriesFromPhotos';

/**
 * "Entries from photos" on the desktop (#1920): the gallery's loose photos as
 * proposed drafts, chosen and named here, written in one go.
 */
export default function JourneyFromPhotosDialog({
  journeyId,
  coverOf,
  onCreated,
  onClose,
}: {
  journeyId: number;
  coverOf: (galleryPhotoId: number) => string | null;
  onCreated: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const labelId = useId();
  const state = useJourneyEntriesFromPhotos({ journeyId, onCreated, onClose });
  const allOn = state.clusters.length > 0 && state.selectedCount === state.clusters.length;

  return (
    <DialogShell
      onClose={onClose}
      labelledBy={labelId}
      width="detail"
      header={
        <DialogHeader
          tile={
            <DialogTile>
              <Images size={18} />
            </DialogTile>
          }
          tint={NEUTRAL_TINT}
          labelId={labelId}
          onClose={onClose}
          title={t('journey.fromPhotos.title')}
          sub={t('journey.fromPhotos.text')}
          subWraps
        />
      }
      footer={
        <DialogFooter>
          {state.clusters.length > 1 && (
            <DialogButton onClick={() => state.selectAll(!allOn)}>
              {allOn ? t('common.deselectAll') : t('common.selectAll')}
            </DialogButton>
          )}
          <FooterSpacer />
          <DialogButton onClick={onClose}>{t('common.cancel')}</DialogButton>
          <DialogButton variant="primary" disabled={!state.canSubmit} onClick={state.submit}>
            {t('journey.fromPhotos.create', { count: state.selectedCount })}
          </DialogButton>
        </DialogFooter>
      }
    >
      <div className="px-6 py-5">
        <JourneyFromPhotosList state={state} coverOf={coverOf} />
      </div>
    </DialogShell>
  );
}
