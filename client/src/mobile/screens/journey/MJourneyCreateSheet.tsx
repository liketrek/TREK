import { useId, useRef, useState } from 'react'
import { Check, Luggage, NotebookPen } from 'lucide-react'
import MSheet from '../../components/MSheet'
import { FIELD_CLS, FORM_LABEL_CLS, FormSheetBody, FormSheetFooter, FormSheetHeader, FormSheetSection } from '../trip/sheets/PlSheetChrome'
import { DETAIL_SECTION_TITLE } from '../trip/sheets/MTripSheetUi'
import { useTranslation } from '../../../i18n'
import { formatDate } from '../../../utils/formatters'

export interface CreateSheetTrip {
  id: number
  title: string
  start_date?: string | null
  end_date?: string | null
  place_count?: number
  cover_image?: string | null
}

interface MJourneyCreateSheetProps {
  open: boolean
  title: string
  onTitleChange: (value: string) => void
  trips: CreateSheetTrip[]
  selectedTripIds: Set<number>
  onToggleTrip: (id: number) => void
  onCreate: () => Promise<void> | void
  onClose: () => void
}

const TRIP_META_BADGE = 'max-w-full break-words rounded-md bg-m-sheetop px-1.5 py-0.5 text-caption text-m-muted'

export default function MJourneyCreateSheet({
  open, title, onTitleChange, trips, selectedTripIds, onToggleTrip, onCreate, onClose,
}: MJourneyCreateSheetProps) {
  const { t, locale } = useTranslation()
  const nameId = useId()
  const tripTitleId = useId()
  const busyRef = useRef(false)
  const [busy, setBusy] = useState(false)
  const close = () => { if (!busyRef.current) onClose() }

  const create = async () => {
    if (busyRef.current || !title.trim()) return
    busyRef.current = true
    setBusy(true)
    try {
      await onCreate()
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  return (
    <MSheet open={open} onClose={close} variant="card" material="glass" ariaLabel={t('journey.frontpage.createJourney')} form>
      <FormSheetHeader icon={NotebookPen} title={t('journey.frontpage.createJourney')} onClose={close} closeLabel={t('common.close')} />
      <FormSheetBody className="space-y-4">
        <FormSheetSection>
          <label htmlFor={nameId} className={`mb-2 block ${FORM_LABEL_CLS}`}>{t('journey.frontpage.journeyName')}</label>
          <input
            id={nameId} value={title} onChange={event => onTitleChange(event.target.value)}
            placeholder={t('journey.frontpage.namePlaceholder')} className={FIELD_CLS} disabled={busy}
          />
        </FormSheetSection>

        <div>
          <h3 id={tripTitleId} className={`mb-2 flex items-center gap-2 ${DETAIL_SECTION_TITLE}`}>
            {t('journey.frontpage.selectTrips')}
            {selectedTripIds.size > 0 && (
              <span className="rounded-full bg-m-ic px-2 py-0.5 text-caption text-m-muted">{selectedTripIds.size}</span>
            )}
          </h3>
          <div role="group" aria-labelledby={tripTitleId} className="divide-y divide-m-rowbr rounded-[14px] bg-m-ic px-3">
            {trips.length === 0 && (
              <p className="py-3 text-control text-m-muted">{t('journey.trips.noTripsAvailable')}</p>
            )}
            {trips.map(trip => {
              const selected = selectedTripIds.has(trip.id)
              const cover = trip.cover_image
              const date = formatDate(trip.start_date, locale)
              return (
                <button key={trip.id} type="button" onClick={() => onToggleTrip(trip.id)} aria-pressed={selected} disabled={busy}
                  className="flex min-h-12 w-full items-center gap-3 py-2 text-start">
                  <span className="grid size-9 flex-none place-items-center overflow-hidden rounded-lg bg-m-sheetop text-m-muted" aria-hidden>
                    {cover ? <img src={cover} alt="" className="size-full object-cover" /> : <Luggage size={17} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span dir="auto" className="block break-words text-control font-semibold">{trip.title}</span>
                    <span className="mt-1 flex flex-wrap gap-1">
                      {date && <span className={TRIP_META_BADGE}>{date}</span>}
                      <span className={TRIP_META_BADGE}>{t('mobileJourney.placesCount', { count: trip.place_count ?? 0 })}</span>
                    </span>
                  </span>
                  <span className={`grid size-5 flex-none place-items-center rounded-full border ${selected ? 'border-m-act bg-m-act text-m-actfg' : 'border-m-rowbr bg-m-sheetop'}`} aria-hidden>
                    {selected && <Check size={13} strokeWidth={2.5} />}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </FormSheetBody>
      <FormSheetFooter
        onCancel={close} cancelLabel={t('common.cancel')} cancelDisabled={busy}
        onSubmit={() => void create()} submitLabel={t(busy ? 'common.saving' : 'journey.create')}
        submitDisabled={busy || !title.trim()}
      />
    </MSheet>
  )
}
