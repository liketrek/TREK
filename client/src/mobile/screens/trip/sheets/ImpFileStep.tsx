import { useRef } from 'react'
import { AlertCircle, Check, ChevronRight, FileDown } from 'lucide-react'
import MToggle from '../../../components/MToggle'
import { FormSheetBody, FormSheetFooter, FormSheetSection } from './PlSheetChrome'
import type { TripPlanner } from '../MTripShell'
import { usePlacesFileImport } from '../../../../components/Planner/usePlacesFileImport'
import { documentPickerAccept } from '../../../../native/platform'

interface ImpFileStepProps {
  planner: TripPlanner
  /** Back to the import menu. */
  onBack: () => void
  /** Close the whole sheet after a clean import. */
  onDone: () => void
  /** Files already chosen: what the Tours import found no line in, handed on to the places import. */
  initialFiles?: readonly File[]
}

/**
 * GPX/KML/KMZ file import step — same endpoints and undo behaviour as the
 * desktop FileImportModal (placesApi.importGpx / importMapFile), reduced to a
 * tap-to-pick flow.
 */
export default function ImpFileStep({ planner, onBack, onDone, initialFiles }: ImpFileStepProps) {
  const { t, toast, tripId, tripActions, pushUndo } = planner
  const inputRef = useRef<HTMLInputElement>(null)
  const {
    files, loading, error, summary, gpxOpts, toggleGpxOpt, kmlOpts, toggleKmlOpt, canEnrich, enrich, setEnrich,
    handleInputChange, handleImport, isGpx, isKml, gpxNoneSelected, kmlNoneSelected, canImport,
  } = usePlacesFileImport({
    tripId, t, toast, loadTrip: tripActions.loadTrip, pushUndo, onDone, variant: 'sheet',
    open: initialFiles !== undefined, initialFiles,
  })

  return (
    <>
      <FormSheetBody className="space-y-3">
        <input
          ref={inputRef}
          type="file"
          accept={documentPickerAccept('.gpx,.kml,.kmz')}
          multiple
          className="hidden"
          onChange={handleInputChange}
        />
        <button
          type="button"
          disabled={loading}
          onClick={() => inputRef.current?.click()}
          className="flex min-h-12 w-full items-center gap-3 rounded-[14px] bg-m-ic px-3 py-2.5 text-start disabled:opacity-50"
        >
          <span className="grid size-9 flex-none place-items-center rounded-xl bg-m-sheetop text-m-muted">
            <FileDown size={17} aria-hidden />
          </span>
          <span className="min-w-0 flex-1 text-body font-semibold text-m-ink">{t('files.attach')}</span>
          <ChevronRight size={16} aria-hidden className="flex-none text-m-muted rtl:rotate-180" />
        </button>
        {files.length > 0 ? (
          <ul className="m-0 list-none divide-y divide-m-rowbr rounded-[14px] bg-m-ic px-3">
            {files.map((file, index) => (
              <li key={index} dir="auto" className="break-words py-2.5 text-control text-m-ink">{file.name}</li>
            ))}
          </ul>
        ) : <p className="m-0 px-1 text-caption text-m-muted">{t('places.importFileHint')}</p>}

        {isGpx && (
          <ImpTypeToggles
            title={t('places.gpxImportTypes')}
            options={[
              { key: 'waypoints', label: t('places.gpxImportWaypoints'), on: gpxOpts.waypoints },
              { key: 'routes', label: t('places.gpxImportRoutes'), on: gpxOpts.routes },
              { key: 'tracks', label: t('places.gpxImportTracks'), on: gpxOpts.tracks },
            ]}
            onToggle={toggleGpxOpt}
            noneSelected={gpxNoneSelected}
            noneSelectedLabel={t('places.gpxImportNoneSelected')}
          />
        )}
        {isKml && (
          <ImpTypeToggles
            title={t('places.kmlImportTypes')}
            options={[
              { key: 'points', label: t('places.kmlImportPoints'), on: kmlOpts.points },
              { key: 'paths', label: t('places.kmlImportPaths'), on: kmlOpts.paths },
            ]}
            onToggle={toggleKmlOpt}
            noneSelected={kmlNoneSelected}
            noneSelectedLabel={t('places.kmlImportNoneSelected')}
          />
        )}

        {canEnrich && ((isGpx && gpxOpts.waypoints) || (isKml && kmlOpts.points)) && (
          <FormSheetSection>
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-control font-semibold text-m-ink">{t('places.enrichOnImport')}</div>
                <div className="mt-0.5 text-caption text-m-muted">{t('places.enrichOnImportFileHint')}</div>
              </div>
              <MToggle checked={enrich} onChange={setEnrich} ariaLabel={t('places.enrichOnImport')} />
            </div>
          </FormSheetSection>
        )}

        {summary && (
          <div className="mt-3 rounded-[13px] border border-[color:var(--m-rowbr)] bg-[color:var(--m-ic)] px-3 py-[10px]">
            <div className="text-caption text-m-muted">
              {t('places.kmlKmzSummaryValues', {
                total: summary.totalPlacemarks,
                created: summary.createdCount,
                skipped: summary.skippedCount,
              })}
            </div>
            {summary.warnings?.length > 0 && (
              <div className="mt-2 whitespace-pre-wrap text-caption text-warning">
                {summary.warnings.join('\n')}
              </div>
            )}
          </div>
        )}

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-[14px] bg-danger-soft px-3 py-2.5 text-control text-danger">
            <AlertCircle size={16} aria-hidden className="mt-0.5 flex-none" />
            <span className="min-w-0 whitespace-pre-wrap break-words">{error}</span>
          </div>
        )}
      </FormSheetBody>

      <FormSheetFooter
        onCancel={onBack}
        cancelLabel={t('common.cancel')}
        onSubmit={() => { void handleImport() }}
        submitLabel={loading ? t('common.loading') : t('common.import')}
        submitDisabled={!canImport}
      />
    </>
  )
}

interface ImpTypeTogglesProps<K extends string> {
  title: string
  options: { key: K; label: string; on: boolean }[]
  onToggle: (key: K) => void
  noneSelected: boolean
  noneSelectedLabel: string
}

/** GPX/KML entity checkboxes ("what do you want to import?"). */
function ImpTypeToggles<K extends string>({ title, options, onToggle, noneSelected, noneSelectedLabel }: ImpTypeTogglesProps<K>) {
  return (
    <FormSheetSection title={title}>
      <div className="divide-y divide-m-rowbr">
      {options.map(opt => (
        <button
          key={opt.key}
          type="button"
          onClick={() => onToggle(opt.key)}
          aria-pressed={opt.on}
          className="flex min-h-11 w-full items-center justify-between gap-2 py-2 text-start"
        >
          <span className="min-w-0 break-words text-control font-medium text-m-ink">{opt.label}</span>
          <span
            className={`flex h-4 w-4 flex-none items-center justify-center rounded-[4px] ${
              opt.on ? 'bg-m-act text-m-actfg' : 'border-[1.5px] border-[color:var(--m-trackoff)]'
            }`}
          >
            {opt.on && <Check size={11} strokeWidth={2.6} />}
          </span>
        </button>
      ))}
      </div>
      {noneSelected && (
        <div role="status" className="mt-1 text-caption text-m-muted">{noneSelectedLabel}</div>
      )}
    </FormSheetSection>
  )
}
