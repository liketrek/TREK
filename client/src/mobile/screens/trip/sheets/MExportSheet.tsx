import { useState, type ReactNode } from 'react'
import { CalendarPlus, ChevronRight, FileDown, MapPinned, Share2, UserRound } from 'lucide-react'
import MSheet from '../../../components/MSheet'
import MIcsSubscribeSheet from './MIcsSubscribeSheet'
import { useTripStore } from '../../../../store/tripStore'
import { useTranslation } from '../../../../i18n'
import { useTripExport } from '../../../../components/Planner/useTripExport'
import { useExportDeepLink } from '../../../../hooks/useExportDeepLink'
import { FormSheetBody, FormSheetDisclosure, FormSheetHeader } from './PlSheetChrome'
import type { MTripSheetsProps } from '../MTripShell'
import type { LucideIcon } from 'lucide-react'

/**
 * Export sheet ('export', opened from trip settings): the desktop day-plan
 * toolbar's PDF export, GPX download, KML for Google My Maps, ICS download and
 * calendar subscription in one place. The subscription sheet shares the
 * enable/rotate/disable token flow.
 */
export default function MExportSheet({ planner, shell }: MTripSheetsProps) {
  const { t, locale } = useTranslation()
  const open = shell.sheet?.id === 'export'
  const dayNotes = useTripStore(s => s.dayNotes)
  const { subscribeOpen, setSubscribeOpen, formatsOpen, setFormatsOpen } = useExportDisclosures(open)
  // The iOS Home Screen app hands the PDF to Safari, which lands here with ?export=pdf.
  useExportDeepLink(() => shell.openSheet('export'))
  // Fed the way the desktop dialog feeds it: the store's assignments, and the export
  // applies the day plan's filter itself, so both shells print the same. The PDF stays
  // open here; a calendar or GPX file closes the sheet.
  const { offerMine, isRunning, exportPdf, pdfRouting, pdfRoutingLabel, skipPdfRouting, downloadIcs, downloadGpx, downloadKml } = useTripExport({
    tripId: planner.tripId,
    open,
    data: {
      trip: planner.trip,
      days: planner.days,
      places: planner.places,
      assignments: planner.storedAssignments,
      categories: planner.categories,
      reservations: planner.reservations,
      dayNotes,
      viasByDay: planner.roadtripVias.byDay,
      tourStageStops: planner.tourStageStops,
      tourOfPlace: placeId => planner.tours.find(tour => tour.place_id === placeId),
    },
    t,
    locale,
    toast: planner.toast,
    exclusive: false,
    onExported: shell.closeSheet,
    requireTrip: true,
    closeAfterPdf: false,
    logPdfErrors: false,
  })
  // The subscription link reads the trip without an account, so it needs the
  // same permission as the public share link. The ICS download beside it does
  // not: that is a file this member may already read.
  const canManageShare = planner.can('share_manage', planner.trip)
  const showSubscription = open && subscribeOpen && canManageShare

  // Everything in one file here: the desktop menu's three scopes are a hover
  // affordance the phone does not have, and "the whole trip" is what you want
  // on a device anyway.
  return (
    <MSheet open={open} covered={!open || showSubscription} onClose={shell.closeSheet} variant="card" material="glass" form ariaLabel={t('mobileTrip.export')}>
      <FormSheetHeader icon={FileDown} title={t('mobileTrip.export')} onClose={shell.closeSheet} closeLabel={t('common.close')} />
      <FormSheetBody>
        <div className="divide-y divide-m-rowbr overflow-hidden rounded-[14px] bg-m-ic">
          <ExportRow
            icon={FileDown}
            title={isRunning('pdf') ? t('common.loading') : t('dayplan.pdf')}
            sub={pdfRoutingLabel('pdf') ?? t('dayplan.pdfTooltip')}
            onClick={() => void exportPdf()}
          />
          {offerMine && (
            <ExportRow
              icon={UserRound}
              title={isRunning('pdf:mine') ? t('common.loading') : t('dayplan.pdfMine')}
              sub={pdfRoutingLabel('pdf:mine') ?? t('dayplan.pdfMineSub')}
              onClick={() => void exportPdf(true)}
            />
          )}
          {pdfRouting && (
            <button
              type="button"
              onClick={skipPdfRouting}
              className="self-end rounded-[10px] px-2 py-1 text-caption font-semibold text-m-muted"
            >
              {t('dayplan.pdfSkipRouting')}
            </button>
          )}
          <ExportRow
            icon={FileDown}
            title={isRunning('ics') ? t('common.loading') : t('mobileTrip.icsDownload')}
            sub={`${planner.trip?.title || 'trip'}.ics`}
            onClick={() => void downloadIcs()}
          />
          {canManageShare && (
            <ExportRow
              icon={CalendarPlus}
              title={t('mobileTrip.icsSubscribe')}
              sub={t('mobileTrip.icsSubscribeSub')}
              onClick={() => setSubscribeOpen(true)}
            />
          )}
        </div>
        <FormSheetDisclosure label={t('common.showMore')} open={formatsOpen} onOpenChange={setFormatsOpen}>
          <div className="divide-y divide-m-rowbr">
            <ExportRow
              icon={Share2}
              title={isRunning('gpx:all') ? t('common.loading') : t('dayplan.gpxAll')}
              sub={t('dayplan.gpxTooltip')}
              onClick={() => void downloadGpx('all', '')}
            />
            <ExportRow
              icon={MapPinned}
              title={isRunning('kml') ? t('common.loading') : t('dayplan.kmlPlaces')}
              sub={t('dayplan.kmlHint')}
              onClick={() => void downloadKml()}
            />
          </div>
        </FormSheetDisclosure>
      </FormSheetBody>

      {showSubscription && (
        <MIcsSubscribeSheet
          endpoint={`/api/trips/${planner.tripId}/feed`}
          title={t('mobileTrip.icsSubscribe')}
          description={t('mobileTrip.icsSubscribeSub')}
          onClose={() => setSubscribeOpen(false)}
        />
      )}
    </MSheet>
  )
}

function ExportRow({ icon: Icon, title, sub, onClick }: {
  icon: LucideIcon
  title: ReactNode
  sub: ReactNode
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 w-full items-center gap-3 px-3 py-2.5 text-start active:bg-m-rowbr"
    >
      <span className="grid size-8 flex-none place-items-center rounded-lg bg-m-sheetop text-m-muted" aria-hidden>
        <Icon size={16} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block break-words text-control font-semibold">{title}</span>
        <span className="block break-words text-caption text-m-muted">{sub}</span>
      </span>
      <ChevronRight size={15} className="flex-none text-m-muted rtl:rotate-180" aria-hidden />
    </button>
  )
}

function useExportDisclosures(open: boolean) {
  const [subscribeOpen, setSubscribeOpen] = useState(false)
  const [formatsOpen, setFormatsOpen] = useState(false)
  if (!open && (subscribeOpen || formatsOpen)) {
    setSubscribeOpen(false)
    setFormatsOpen(false)
  }
  return { subscribeOpen, setSubscribeOpen, formatsOpen, setFormatsOpen }
}
