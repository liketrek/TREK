import { useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Download, FileDown, MapPin } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import MSheet from '../../../components/MSheet'
import MIconBtn from '../../../components/MIconBtn'
import { FormSheetHeader } from './PlSheetChrome'
import ImpFileStep from './ImpFileStep'
import ImpListStep from './ImpListStep'
import MGpxPreviewFrame, { MGpxImportTypeField, MGpxPreviewSection } from './MGpxPreviewFrame'
import { usePlacesColumnFileImport } from '../../../../components/Planner/usePlacesColumnFileImport'
import TourGpxPreviewDialog from '../../../../components/Tours/TourGpxPreviewDialog'
import { useTripAddonEnabled } from '../../../../store/tripAddonsStore'
import type { TripPlanner } from '../MTripShell'

export interface MImportSheetProps {
  planner: TripPlanner
  open: boolean
  onClose: () => void
}

type ImportStep = 'menu' | 'file' | 'list'

/**
 * "Import places" sheet — the demo's two-option card, expanded into working
 * steps on the real endpoints: GPX/KML/KMZ file import and Google/Naver
 * shared-list import (same flows as the desktop PlacesSidebar).
 *
 * With the Tours addon on, the file option opens the Tours file picker and a
 * route or track lands in the Tours import preview, as on the desktop column;
 * a file the preview finds no line in comes back here, on the file step, with
 * it already chosen. The routing is the desktop's, from usePlacesColumnFileImport.
 */
export default function MImportSheet({ planner, open, onClose }: MImportSheetProps) {
  const { t, tripId, trip, can } = planner
  const [view, setView] = useState<{ open: boolean; step: ImportStep }>({ open, step: 'menu' })
  if (view.open !== open) setView({ open, step: open ? 'menu' : view.step })
  const step = view.step
  const setStep = (next: ImportStep) => setView({ open, step: next })
  const toursEnabled = useTripAddonEnabled(tripId, 'tours')
  const fileImport = usePlacesColumnFileImport({
    tripId,
    toursEnabled,
    canEdit: can('place_edit', trip),
    onToursChanged: placeIds => planner.invalidateTourPlaceIds(placeIds ? { placeIds } : undefined),
    onImported: onClose,
  })
  // A file the Tours preview had no line in opens the file step with it chosen.
  const fileStep = step === 'file' || fileImport.placesImportOpen
  const menuOpen = step === 'menu' && !fileStep
  const backToMenu = () => {
    fileImport.closePlacesImport()
    setStep('menu')
  }
  const closeSheet = () => {
    if (fileImport.tourImport.importing) return
    if (fileStep) setStep('file')
    fileImport.closePlacesImport()
    onClose()
  }

  const previewOpen = open && fileImport.tourImport.preview !== null
  let title = t('mobileTrip.importPlaces')
  if (fileStep) title = t('places.importFile')
  else if (step === 'list') title = t('places.importList')

  return (
    <>
      <MSheet open={open} covered={!open || previewOpen}
        onClose={menuOpen ? closeSheet : backToMenu} ariaLabel={title}
        form={!menuOpen}>
        <FormSheetHeader
          icon={Download}
          leading={
            !menuOpen ? (
              <MIconBtn ariaLabel={t('common.back')} onClick={backToMenu} variant="neutral" size={34}>
                <ChevronLeft size={17} strokeWidth={2.2} />
              </MIconBtn>
            ) : undefined
          }
          title={title}
          onClose={closeSheet}
          closeLabel={t('common.close')}
          closeDisabled={fileImport.tourImport.importing}
        />

        {menuOpen && (
          <div className="mx-[18px] mb-4 divide-y divide-m-rowbr overflow-hidden rounded-[14px] bg-m-ic">
            <ImpMenuRow
              icon={FileDown}
              title={t('places.importFile')}
              sub="GPX, KML, KMZ"
              onClick={toursEnabled ? fileImport.pickFile : () => setStep('file')}
              disabled={fileImport.tourImport.importing}
            />
            <ImpMenuRow
              icon={MapPin}
              title={t('places.importList')}
              sub={t('mobileTrip.importListSub')}
              onClick={() => setStep('list')}
              disabled={fileImport.tourImport.importing}
            />
          </div>
        )}
        {fileImport.tourImport.importing && !previewOpen && (
          <div role="status" className="px-[18px] pb-4 text-caption text-m-muted">{t('common.loading')}</div>
        )}
        {fileStep && (
          <ImpFileStep
            planner={planner}
            onBack={backToMenu}
            onDone={closeSheet}
            initialFiles={fileImport.placesImportOpen ? fileImport.placesImportFiles : undefined}
          />
        )}
        {step === 'list' && !fileStep && <ImpListStep planner={planner} onBack={() => setStep('menu')} onDone={onClose} />}
      </MSheet>
      {previewOpen && <TourGpxPreviewDialog gpxImport={fileImport.tourImport} offerPoints
        frame={MGpxPreviewFrame} typeField={MGpxImportTypeField} section={MGpxPreviewSection} />}
    </>
  )
}

interface ImpMenuRowProps {
  icon: LucideIcon
  title: ReactNode
  sub: ReactNode
  onClick: () => void
  disabled?: boolean
}

/** Option row of the import menu: 38px glass tile, title + sub, chevron. */
function ImpMenuRow({ icon: Icon, title, sub, onClick, disabled }: ImpMenuRowProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex min-h-12 w-full items-center gap-3 px-3 py-3 text-start active:bg-m-rowbr disabled:opacity-50"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-m-sheetop">
        <Icon size={17} strokeWidth={1.9} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-body font-semibold text-m-ink">{title}</span>
        <span className="block text-caption leading-snug text-m-muted">{sub}</span>
      </span>
      <ChevronRight size={15} strokeWidth={2} className="shrink-0 text-m-muted rtl:rotate-180" aria-hidden />
    </button>
  )
}
