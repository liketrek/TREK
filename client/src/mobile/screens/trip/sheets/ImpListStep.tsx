import MToggle from '../../../components/MToggle'
import { FIELD_CLS, FORM_LABEL_CLS, FormSheetBody, FormSheetFooter, FormSheetSection } from './PlSheetChrome'
import { formOptionClass } from './formOptionClass'
import type { TripPlanner } from '../MTripShell'
import { useListImport } from '../../../../components/Planner/useListImport'

interface ImpListStepProps {
  planner: TripPlanner
  /** Back to the import menu. */
  onBack: () => void
  /** Close the whole sheet after a successful import. */
  onDone: () => void
}

/**
 * Shared-list import step (Google Maps / Naver URL) — the mobile counterpart
 * of the PlacesSidebar list import, on the same endpoints, undo and optional
 * Google enrichment.
 */
export default function ImpListStep({ planner, onBack, onDone }: ImpListStepProps) {
  const { t, toast, tripId, tripActions, pushUndo } = planner
  const { provider, setProvider, url, setUrl, enrich, setEnrich, loading, canEnrich, handleImport } = useListImport({
    tripId, t, toast, loadTrip: tripActions.loadTrip, pushUndo, onDone,
  })

  return (
    <>
      <FormSheetBody className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <button type="button" aria-pressed={provider === 'google'} onClick={() => setProvider('google')}
            className={`${formOptionClass(provider === 'google')} justify-center`}>
            {t('places.importGoogleList')}
          </button>
          <button type="button" aria-pressed={provider === 'naver'} onClick={() => setProvider('naver')}
            className={`${formOptionClass(provider === 'naver')} justify-center`}>
            {t('places.importNaverList')}
          </button>
        </div>

        <FormSheetSection>
          <label className="flex flex-col gap-1.5">
            <span className={FORM_LABEL_CLS}>{t('files.link')}</span>
            <input
              type="url"
              value={url}
              onChange={event => setUrl(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  void handleImport()
                }
              }}
              placeholder={provider === 'google' ? 'https://maps.app.goo.gl/…' : 'https://naver.me/…'}
              className={FIELD_CLS}
            />
          </label>
          <p className="mb-0 mt-2 text-caption text-m-muted">
            {t(provider === 'google' ? 'places.googleListHint' : 'places.naverListHint')}
          </p>
          {provider === 'google' && <p className="mb-0 mt-1 text-caption text-m-muted">{t('places.googleDirHint')}</p>}
        </FormSheetSection>

        {canEnrich && (
          <FormSheetSection>
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-control font-semibold text-m-ink">{t('places.enrichOnImport')}</div>
                <div className="mt-0.5 text-caption text-m-muted">{t('places.enrichOnImportHint')}</div>
              </div>
              <MToggle checked={enrich} onChange={setEnrich} ariaLabel={t('places.enrichOnImport')} />
            </div>
          </FormSheetSection>
        )}
      </FormSheetBody>

      <FormSheetFooter
        onCancel={onBack}
        cancelLabel={t('common.cancel')}
        onSubmit={() => { void handleImport() }}
        submitLabel={loading ? t('common.loading') : t('common.import')}
        submitDisabled={!url.trim() || loading}
      />
    </>
  )
}
