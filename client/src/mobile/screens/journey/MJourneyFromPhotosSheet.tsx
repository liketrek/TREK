import { Images } from 'lucide-react';
import JourneyFromPhotosList from '../../../components/Journey/JourneyFromPhotosList';
import { useJourneyEntriesFromPhotos } from '../../../components/Journey/useJourneyEntriesFromPhotos';
import { useTranslation } from '../../../i18n';
import MSheet from '../../components/MSheet';
import { SHEET_PRIMARY, SHEET_SECONDARY } from '../trip/sheets/MTripSheetUi';
import { FormSheetHeader } from '../trip/sheets/PlSheetChrome';

/** "Entries from photos" on the phone (#1920), on the same hook and list as the desktop dialog. */
export default function MJourneyFromPhotosSheet({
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
  const state = useJourneyEntriesFromPhotos({ journeyId, onCreated, onClose });
  const close = () => {
    if (!state.busy) onClose();
  };
  const allOn = state.clusters.length > 0 && state.selectedCount === state.clusters.length;
  return (
    <MSheet open onClose={close} variant="bottom" material="glass" ariaLabel={t('journey.fromPhotos.title')}>
      <div className="flex max-h-[86dvh] min-h-0 flex-col">
        <FormSheetHeader
          icon={Images}
          title={t('journey.fromPhotos.title')}
          subtitle={t('journey.fromPhotos.text')}
          onClose={close}
          closeLabel={t('common.close')}
        />
        <div className="min-h-0 flex-1 overflow-y-auto px-[14px] pb-3">
          <JourneyFromPhotosList state={state} coverOf={coverOf} />
        </div>
        <div className="flex flex-none items-center gap-2 border-t border-[color:var(--m-rowbr)] px-[18px] pb-4 pt-3">
          {state.clusters.length > 1 && (
            <button
              type="button"
              onClick={() => state.selectAll(!allOn)}
              disabled={state.busy}
              className={`${SHEET_SECONDARY} whitespace-nowrap`}
            >
              {allOn ? t('common.deselectAll') : t('common.selectAll')}
            </button>
          )}
          <button
            type="button"
            disabled={!state.canSubmit}
            onClick={state.submit}
            className={`${SHEET_PRIMARY} flex-1 justify-center disabled:opacity-50`}
          >
            {t('journey.fromPhotos.create', { count: state.selectedCount })}
          </button>
        </div>
      </div>
    </MSheet>
  );
}
