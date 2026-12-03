import { useEffect, useMemo, useRef } from 'react'
import { AlertTriangle, Clock3, Minus, Plus } from 'lucide-react'
import MSheet from '../../../components/MSheet'
import MChip from '../../../components/MChip'
import type { MTripSheetsProps } from '../MTripShell'
import { useTranslation } from '../../../../i18n'
import { useSettingsStore } from '../../../../store/settingsStore'
import { formatDurationShort } from '../../../../components/Roadtrip/roadtripModel'
import { stageOf } from '../../../../components/Roadtrip/roadtripRowModel'
import { isStoredStop } from '@trek/shared/roadtrip'
import { locateStop, missedLeaveOf } from '../../../../components/Roadtrip/stayReading'
import { useLeaveMode, type LeaveMode } from '../../../../components/Roadtrip/useLeaveMode'
import {
  STAY_MAX as MAX, STAY_PRESETS as PRESETS, STAY_STEP as STEP, clampStay as clampMinutes, useStayDraft,
} from '../../../../components/Roadtrip/useStayDraft'
import { FormSheetBody, FormSheetFooter, FormSheetHeader, FormSheetSection } from '../sheets/PlSheetChrome'
import { displayTime } from '../sheets/MTripSheetUi'
import { ITINERARY_TIME_CHIP } from '../MItineraryBookingCard'

/** What the chain hands over when a stop's stay is tapped. */
interface RtStaySheetPayload {
  placeId?: number
  /** The stay the place carries right now; absent and zero mean the same thing. */
  minutes?: number | null
  name?: string
  /** Where the stop sheet was standing, so saving can hand the traveller back to it. */
  dayId?: number
  assignmentId?: number
}

/**
 * How long the traveller stays at one stop, on the phone ('rtstay', payload
 * { placeId, minutes, name }).
 *
 * Writes the stay of the visit it was opened on through `planner.setRoadtripStay`, which
 * is the same single write the desktop dialog makes, so two visits of one place keep
 * their own lengths (#3092). Zero rather than null clears it: a null would hand the visit
 * back to the place's stay instead of taking the stay away.
 *
 * Two things this sheet deliberately does not do:
 *
 * 1. The two buttons do not auto-repeat on hold. Five-minute steps under a repeat land
 *    forty minutes past the intended value about as often as they land on it, and the
 *    eight presets already cover every length anybody holds a button for.
 * 2. The preview moves this stop's own departure and nothing else. Every later arrival
 *    shifts too, but that is the routing round's answer after the write, and computing
 *    second time here would be two sources for one number, and they would disagree the
 *    first time a rule changed.
 */
export default function MRtStaySheet({ planner, shell }: MTripSheetsProps) {
  const { t, locale } = useTranslation()
  const open = shell.sheet?.id === 'rtstay'
  const payload = (shell.sheet?.payload ?? {}) as RtStaySheetPayload
  const is12h = useSettingsStore(s => s.settings.time_format) === '12h'
  // A visit's stay is part of the day plan; only a stop with no saved visit writes the place.
  const onVisit = typeof payload.assignmentId === 'number' && payload.assignmentId > 0
  const canEdit = planner.can(onVisit ? 'day_edit' : 'place_edit', planner.trip)

  // Hold the last payload so the name and the number survive the exit animation
  // instead of blinking out while the sheet slides away.
  const heldRef = useRef<RtStaySheetPayload | null>(null)
  if (open && typeof payload.placeId === 'number') heldRef.current = payload
  const stop = open && typeof payload.placeId === 'number' ? payload : heldRef.current

  /** What the place carries now: the value the draft starts from and falls back to. */
  const stored = clampMinutes(stop?.minutes ?? 0)

  /**
   * When the drive gets here.
   *
   * Read off the stage (the one day both halves of the road trip tab show) rather than
   * passed in, so the arrival on screen is the arrival the chain drew, from the same
   * routing round, for the same day. A place planned on several days has an arrival per
   * day, and the stage is the day the tap came from.
   */
  const stages = planner.roadtripRoutes.days
  const stage = stageOf(stages, stop?.dayId ?? planner.selectedDayId)
  const stopPlaceId = stop?.placeId
  // The visit itself when the stop sheet named it, read off the same stage: its end time
  // decides whether there is a stay to choose here at all.
  const located = stop?.assignmentId != null ? locateStop(stages, stop.assignmentId, stage?.dayId) : null
  const arrival = useMemo(() => {
    if (located) return located.entry?.arrival ?? null
    if (!stage || stopPlaceId == null) return null
    // A stored stop at the place: the hotel a day sets out from shares the place of the
    // hotel's own stop and comes first on the card, with a clock of its own.
    const index = stage.stops.findIndex(s => isStoredStop(s) && s.placeId === stopPlaceId)
    if (index === -1) return null
    return stage.schedule.entries[index]?.arrival ?? null
  }, [located, stage, stopPlaceId])
  // What the stay does to this stop: the arrival is fixed by the drive, the departure is
  // the one end this sheet moves.
  const { minutes, setMinutes, saving, setSaving, nudge, preview } = useStayDraft({
    arrival, is12h, initial: stored, wholeMinutes: true,
  })

  // Reopened on a different stop, so it starts from that stop's own value rather than
  // from whatever the last one was left on.
  useEffect(() => {
    if (!open) return
    setMinutes(clampMinutes(payload.minutes ?? 0))
    setSaving(false)
  }, [open, payload.placeId, payload.minutes, setMinutes, setSaving])

  const leave = useLeaveMode(located && {
    leaveAt: located.stop.leaveAt,
    arrival: located.entry?.arrival,
    departure: located.entry?.departure,
    missedBy: missedLeaveOf(located.day, located.index),
    assignmentId: located.stop.assignmentId,
    dayId: located.stop.ownerDayId,
  })

  /**
   * Writes the draft, then hands the traveller back to the stop they came from.
   *
   * Reopening 'rtstop' is the point of the save: the times that just moved are shown
   * there, in the chain's own reading, so the change lands where it was asked for.
   * Closing without saving deliberately does not reopen it: nothing moved.
   *
   * A rejected write leaves the draft visible so it can be retried.
   */
  const save = async () => {
    const placeId = stop?.placeId
    if (!canEdit || saving || placeId == null) return
    const value = minutes
    setSaving(true)
    try {
      if (await planner.setRoadtripStay(placeId, value, stop?.assignmentId) === false) return
      // 'rtstop' is located by day and assignment, not by place: spreading this sheet's own
      // payload into it opened a sheet that resolved to nothing, drew nothing, and still
      // counted as open, which blocks the day swipe until something else closes it.
      if (stop?.dayId != null && stop.assignmentId != null) {
        shell.openSheet('rtstop', { dayId: stop.dayId, assignmentId: stop.assignmentId })
      } else {
        shell.closeSheet()
      }
    } catch {
      setMinutes(stored)
      planner.toast.error(t('common.unknownError'))
    } finally {
      setSaving(false)
    }
  }

  const stepCls =
    'grid size-11 shrink-0 place-items-center rounded-full border border-m-rowbr bg-m-sheetop text-m-ink disabled:opacity-35'

  return (
    <MSheet
      open={open && !!stop}
      onClose={shell.closeSheet}
      variant="bottom"
      className="m-roadtrip-sheet"
      form
      // Named for what it holds: a stop left at a set time has no stay to add.
      ariaLabel={leave.until ? t('roadtrip.stop.stay') : t('roadtrip.stay.add')}
    >
      {stop && leave.until && (
        <RtLeaveTime name={stop.name} leave={leave} arrival={arrival} departure={located?.entry?.departure ?? null} onClose={shell.closeSheet} />
      )}
      {stop && !leave.until && (
        <>
          <FormSheetHeader
            icon={Clock3}
            title={t('roadtrip.stay.add')}
            subtitle={stop.name}
            onClose={shell.closeSheet}
            closeLabel={t('common.close')}
          />

          <FormSheetBody className="space-y-3">
            {!onVisit && (
              <p className="text-caption text-m-muted">{t('mobileTrip.rtStayScope')}</p>
            )}

            <FormSheetSection>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => nudge(-STEP)}
                  disabled={!canEdit || saving || minutes <= 0}
                  aria-label={t('mobileTrip.rtStayLess', { count: STEP })}
                  className={stepCls}
                >
                  <Minus size={17} strokeWidth={2.2} aria-hidden="true" />
                </button>
                <div className="flex min-w-0 flex-col items-center">
                  <output
                    aria-live="polite"
                    className="text-title font-semibold leading-none tabular-nums text-m-ink"
                  >
                    {minutes}
                  </output>
                  <span className="mt-1 text-caption text-m-muted">
                    {t('roadtrip.stay.custom')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => nudge(STEP)}
                  disabled={!canEdit || saving || minutes >= MAX}
                  aria-label={t('mobileTrip.rtStayMore', { count: STEP })}
                  className={stepCls}
                >
                  <Plus size={17} strokeWidth={2.2} aria-hidden="true" />
                </button>
              </div>
              {canEdit && (
                <fieldset disabled={saving} className="mt-3 grid grid-cols-4 gap-1.5 border-t border-m-rowbr pt-3">
                  {PRESETS.map(value => (
                    <MChip
                      key={value}
                      active={minutes === value}
                      pressable
                      onClick={() => setMinutes(value)}
                      className={`min-h-11 w-full justify-center !rounded-xl !px-1 text-center leading-tight tabular-nums ${minutes === value ? '' : '!bg-m-sheetop'}`}
                    >
                      {value > 60 && value % 60 !== 0
                        ? `${new Intl.NumberFormat(locale).format(value / 60)} h`
                        : formatDurationShort(value * 60)}
                    </MChip>
                  ))}
                </fieldset>
              )}
            </FormSheetSection>

            {/* Arrival, arrow, new departure. Only this stop's own two ends. */}
            {preview && (
              <StayClocks arrival={preview.arrive} departure={preview.leave} carry={preview.carry} />
            )}
          </FormSheetBody>

          <FormSheetFooter onCancel={() => setMinutes(0)} cancelLabel={t('roadtrip.stay.none')}
            cancelDisabled={!canEdit || saving || minutes === 0} onSubmit={() => void save()}
            submitLabel={t('common.save')} submitDisabled={!canEdit || saving} />
        </>
      )}
    </MSheet>
  )
}

function StayClocks({ arrival, departure, carry = 0 }: { arrival: string; departure: string; carry?: number }) {
  const { t } = useTranslation()
  return (
    <div className="flex items-center justify-between gap-3 rounded-[14px] border border-m-rowbr bg-m-sheetop px-3 py-2.5">
      <div className="min-w-0">
        <p className="text-caption text-m-muted">{t('roadtrip.stay.arrive')}</p>
        <span dir="ltr" className={`mt-1 inline-block tabular-nums text-m-ink ${ITINERARY_TIME_CHIP}`}>{arrival}</span>
      </div>
      <span className="relative min-w-4 flex-1 self-center border-t border-current text-m-muted after:absolute after:-end-px after:-top-[4px] after:size-2 after:rotate-45 after:border-e after:border-t after:border-current rtl:after:-rotate-45" aria-hidden />
      <div className="min-w-0 text-end">
        <p className="text-caption text-m-muted">{t('roadtrip.stay.leave')}</p>
        <span dir="ltr" className={`mt-1 inline-block tabular-nums text-m-ink ${ITINERARY_TIME_CHIP}`}>
          {departure}
          {carry > 0 && (
            <span className="ms-0.5">
              {`+${carry}`}
              <span className="sr-only">{` ${t('roadtrip.warn.overnight')}`}</span>
            </span>
          )}
        </span>
      </div>
    </div>
  )
}

/**
 * The sheet for a stop the traveller leaves at a set time, where there is no stay to pick.
 *
 * It says when the drive leaves and what stay that makes, and offers the one thing there
 * is to do: take the end time off the visit, after which the stay is a choice again.
 */
function RtLeaveTime({ name, leave, arrival, departure, onClose }: {
  name?: string
  leave: LeaveMode
  arrival: string | null
  departure: string | null
  onClose: () => void
}) {
  const { t, locale } = useTranslation()
  const timeFormat = useSettingsStore(s => s.settings.time_format) || '24h'
  const until = displayTime(leave.until, locale, timeFormat)
  return (
    <>
      <FormSheetHeader icon={Clock3} title={t('roadtrip.stop.stay')} subtitle={name} onClose={onClose} closeLabel={t('common.close')} />
      <FormSheetBody className="space-y-3">
        <FormSheetSection>
          <div className="text-title font-semibold leading-tight tabular-nums text-m-ink">
            {leave.minutes === null ? t('roadtrip.stay.until', { time: until }) : formatDurationShort(leave.minutes * 60)}
          </div>
          {/* What the drive actually does, as the desktop dialog says it: reached too late it
              leaves on arrival, with the travel hours over first it goes on in the morning. */}
          {leave.missedBy !== null ? (
            <div className="mt-2 flex items-start gap-1.5 text-control text-m-muted">
              <AlertTriangle size={14} strokeWidth={2} className="mt-px shrink-0 text-[color:var(--m-st-pending)]" aria-hidden="true" />
              {t('roadtrip.warn.missedLeave', { count: leave.missedBy })}
            </div>
          ) : (
            <p className="mt-2 text-control text-m-muted">
              {t(leave.dayEndsFirst ? 'roadtrip.stay.dayEndsFirst' : 'roadtrip.stay.leavesAt', { time: until })}
            </p>
          )}
        </FormSheetSection>
        {arrival && !leave.dayEndsFirst && (
          <StayClocks
            arrival={displayTime(arrival, locale, timeFormat)}
            departure={displayTime(departure ?? leave.until, locale, timeFormat)}
          />
        )}
      </FormSheetBody>
      {leave.remove && (
        <div className="flex flex-none items-center gap-2 px-[18px] pb-4 pt-2">
          <button
            type="button"
            onClick={() => { void leave.remove?.() }}
            disabled={leave.removing}
            className="ms-auto inline-flex min-h-11 items-center rounded-full bg-m-act px-5 text-control font-semibold text-m-actfg disabled:opacity-40"
          >
            {t('roadtrip.stay.clearLeave')}
          </button>
        </div>
      )}
    </>
  )
}
