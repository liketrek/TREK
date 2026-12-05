import { useState } from 'react'
import { AlertTriangle, BedDouble, ChevronDown, ParkingSquare } from 'lucide-react'
import MSheet from '../../../components/MSheet'
import MChip from '../../../components/MChip'
import { FormSheetHeader } from '../sheets/PlSheetChrome'
import { DWELL_CHOICES, STOP_KINDS, isOvernightCategory } from '../../../../components/Roadtrip/stopKinds'
import { useStopDraftForm } from '../../../../components/Roadtrip/useStopDraftForm'
import { formatDurationShort } from '../../../../components/Roadtrip/roadtripModel'
import { bookingDayLabel } from '../../../../components/Planner/transportDetailModel'
import CustomTimePicker from '../../../../components/shared/CustomTimePicker'
import { useTranslation } from '../../../../i18n'
import type { RoadtripStopDraft } from '../../../../components/Roadtrip/RoadtripStopPopup'
import type { TripPlanner } from '../MTripShell'
import MRtChoice from './MRtChoice'

export interface MRtDraftSheetProps {
  planner: TripPlanner
}

function useMobileStopDraft(stopDraft: RoadtripStopDraft | null) {
  const [checkIn, setCheckIn] = useState('')
  const [checkOut, setCheckOut] = useState('')
  const [endDayId, setEndDayId] = useState<number>()
  const form = useStopDraftForm(null)
  // Keep the content during the closing animation. Seed before rendering a new
  // draft so the previous stop's dates and times never flash on screen.
  const [lastOpenDraft, setLastOpenDraft] = useState<RoadtripStopDraft | null>(null)
  const [draft, setDraft] = useState<RoadtripStopDraft | null>(null)
  if (lastOpenDraft !== stopDraft) {
    setLastOpenDraft(stopDraft)
    if (stopDraft) {
      setDraft(stopDraft)
      form.seed(stopDraft)
      setCheckIn(stopDraft.editing?.checkIn ?? '')
      setCheckOut(stopDraft.editing?.checkOut ?? '')
      setEndDayId(undefined)
      form.setSaving(false)
    }
  }
  return { ...form, draft, checkIn, setCheckIn, checkOut, setCheckOut, endDayId, setEndDayId }
}

function nightDates(draft: RoadtripStopDraft, endDayId?: number) {
  if (!draft.overnight) return null
  const { days, defaultEndDayId } = draft.overnight
  const start = days.find(day => day.id === draft.dayId)
  const end = days.find(day => day.id === (endDayId ?? defaultEndDayId))
  return start && end ? { start, end, days } : null
}

/**
 * Taking a hit found along the drive onto the trip, on the phone.
 *
 * Driven by `planner.stopDraft` rather than by `shell.sheet`, because the draft
 * is what every entry point produces: the fuel search accepting a station
 * (`acceptRefuel`), a corridor hit dropped on the map, and the chain opening a
 * service stop it already owns all set that one piece of state and nothing
 * else. Without a consumer here the fuel button on the phone visibly did
 * nothing, because the draft was set and no surface read it.
 *
 * The desktop and phone use the same writers for stops and overnight stays.
 * The planner inserts the stop, adjusts the route and reports write failures.
 */
export default function MRtDraftSheet({ planner }: MRtDraftSheetProps) {
  const { t, stopDraft, setStopDraft, saveStopDraft, saveStopDraftAsNight, stopDraftDuplicate } = planner
  const { locale } = useTranslation()
  const { draft, checkIn, setCheckIn, checkOut, setCheckOut, endDayId, setEndDayId, stopType, dwell, setDwell, saving, setSaving, kind, pickKind } =
    useMobileStopDraft(stopDraft)
  if (!draft) return null

  const dates = nightDates(draft, endDayId)
  const overnightOnly = draft.overnight != null || isOvernightCategory(draft.poi.category)
  const canWriteNight = planner.can('place_edit', planner.trip) && planner.can('day_edit', planner.trip)
  const nightFieldsDisabled = !canWriteNight || saving
  const canSave = !overnightOnly || Boolean(dates && canWriteNight)
  const dayLabel = (day: NonNullable<typeof dates>['start']) =>
    day.date ? bookingDayLabel(day.date, locale) : t('roadtrip.day', { number: day.number })
  const discard = () => { if (!saving) setStopDraft(null) }

  const submit = async (): Promise<void> => {
    if (!stopDraft || saving || !canSave) return
    setSaving(true)
    try {
      if (dates) {
        await saveStopDraftAsNight({ endDayId: dates.end.id, checkIn, checkOut })
      } else {
        await saveStopDraft({ stopType, dwellMinutes: dwell })
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <MSheet open={stopDraft != null} onClose={discard} variant="bottom" className="m-roadtrip-sheet" ariaLabel={draft.poi.name}>
      <FormSheetHeader
        icon={kind?.Icon ?? ParkingSquare}
        title={draft.poi.name}
        subtitle={draft.poi.address}
        onClose={discard}
        closeLabel={t('common.close')}
      />

      <div className="min-h-0 flex-1 overflow-y-auto px-[18px] pb-2">
        <p className="text-caption tabular-nums text-m-muted">
          {t('roadtrip.stop.landsOn', { day: draft.dayNumber, position: draft.position + 1 })}
        </p>

        {stopDraftDuplicate && (
          // The full place form warns about duplicates; without the same warning
          // here this would be the quickest way to add one petrol station twice.
          <div className="mt-2 flex items-start gap-2 text-caption text-m-muted">
            <AlertTriangle size={14} strokeWidth={2} className="mt-px flex-none text-[color:var(--m-st-pending)]" aria-hidden />
            <span>{t('roadtrip.stop.duplicate', { name: stopDraftDuplicate })}</span>
          </div>
        )}

        {dates ? (
          <section className="mt-3 divide-y divide-m-rowbr rounded-[16px] border border-m-rowbr bg-m-sheetop px-3">
            <NightTimeRow
              label={t('day.checkIn')}
              dayLabel={dayLabel(dates.start)}
              value={checkIn}
              onChange={setCheckIn}
              disabled={nightFieldsDisabled}
            />
            <NightTimeRow
              label={t('day.checkOut')}
              dayLabel={dayLabel(dates.end)}
              value={checkOut}
              onChange={setCheckOut}
              disabled={nightFieldsDisabled}
              dayChoice={canWriteNight && dates.days.length > 1 ? {
                label: t('reservations.endDate'),
                value: dates.end.id,
                options: dates.days.map(day => ({ id: day.id, label: dayLabel(day) })),
                onChange: setEndDayId,
              } : undefined}
            />
            {!canWriteNight && <p className="py-2.5 text-caption text-m-muted">{t('trip.journal.errorForbidden')}</p>}
          </section>
        ) : overnightOnly ? (
          <div className="mt-3 flex items-start gap-2.5 rounded-[16px] border border-m-rowbr bg-m-sheetop px-3 py-2.5">
            <BedDouble size={15} strokeWidth={1.8} className="mt-px flex-none text-m-muted" aria-hidden />
            <p className="text-control text-m-muted">
              {t('mobileTrip.rtNightDesktopOnly')}
            </p>
          </div>
        ) : (
          <>
            <h3 className="mb-1.5 mt-3 text-control font-semibold text-m-muted">{t('roadtrip.stop.kind')}</h3>
            <div role="group" aria-label={t('roadtrip.stop.kind')} className="grid grid-cols-2 gap-1.5 wide:grid-cols-3">
              {STOP_KINDS.map(({ key, labelKey, Icon }) => (
                <MRtChoice key={key} icon={Icon} active={stopType === key} disabled={saving} onClick={() => pickKind(key)}>
                  {t(labelKey)}
                </MRtChoice>
              ))}
            </div>

            <h3 className="mb-1.5 mt-3 text-control font-semibold text-m-muted">{t('roadtrip.stop.stay')}</h3>
            <fieldset disabled={saving} aria-label={t('roadtrip.stop.stay')} className="grid grid-cols-3 gap-1.5">
              {DWELL_CHOICES.map(minutes => (
                <MChip
                  key={minutes}
                  active={dwell === minutes}
                  pressable
                  onClick={() => setDwell(minutes)}
                  className="min-h-11 justify-center tabular-nums"
                >
                  {formatDurationShort(minutes * 60)}
                </MChip>
              ))}
            </fieldset>
          </>
        )}
      </div>

      <div className="flex flex-none items-center gap-2 px-[18px] pb-4 pt-2">
        <button
          type="button"
          onClick={discard}
          disabled={saving}
          className="flex min-h-11 items-center rounded-full px-3 text-control font-semibold text-m-muted disabled:opacity-40"
        >
          {t('common.discard')}
        </button>
        {canSave && (
          <button
            type="button"
            onClick={() => { void submit() }}
            disabled={saving}
            className="ms-auto flex min-h-11 items-center rounded-full bg-m-act px-5 text-control font-semibold text-m-actfg disabled:opacity-40"
          >
            {t(draft.editing ? 'common.save' : overnightOnly ? 'roadtrip.stay.nightAction' : 'roadtrip.poi.add')}
          </button>
        )}
      </div>
    </MSheet>
  )
}

function NightTimeRow({ label, dayLabel, value, onChange, disabled, dayChoice }: {
  label: string
  dayLabel: string
  value: string
  onChange: (value: string) => void
  disabled: boolean
  dayChoice?: {
    label: string
    value: number
    options: { id: number; label: string }[]
    onChange: (id: number) => void
  }
}) {
  return (
    <div className="flex min-h-16 items-center justify-between gap-2.5 py-2.5">
      {dayChoice ? (
        <label className="relative flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-lg pe-2 focus-within:ring-1 focus-within:ring-m-muted">
          <span className="min-w-0">
            <span className="block text-caption text-m-muted">{label}</span>
            <span className="block truncate text-control font-semibold">{dayLabel}</span>
          </span>
          <ChevronDown size={14} strokeWidth={2} className="shrink-0 text-m-muted" aria-hidden />
          <select
            aria-label={dayChoice.label}
            value={dayChoice.value}
            onChange={event => dayChoice.onChange(Number(event.currentTarget.value))}
            disabled={disabled}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          >
            {dayChoice.options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>
      ) : (
        <div className="min-w-0">
          <p className="text-caption text-m-muted">{label}</p>
          <p className="text-control font-semibold">{dayLabel}</p>
        </div>
      )}
      <div className="m-roadtrip-field">
        <CustomTimePicker aria-label={label} value={value} onChange={onChange} placeholder="" disabled={disabled} />
      </div>
    </div>
  )
}
