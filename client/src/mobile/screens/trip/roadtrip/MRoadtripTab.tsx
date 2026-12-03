import { Fragment, useCallback, useId, useMemo } from 'react'
import { AlertTriangle, CarFront, MapPin, Navigation, Plus } from 'lucide-react'
import MDayPager from '../../../components/MDayPager'
import { showStopOnMap, useMRoadtrip } from './useMRoadtrip'
import { useMRtCorridor } from './useMRtCorridor'
import { useMRtAlternatives } from './useMRtAlternatives'
import MRtCorridorBar from './MRtCorridorBar'
import MRtAlternativesBar from './MRtAlternativesBar'
import { MRtTrackEntry } from './MRtTrackSheet'
import { RtAutoRow, RtBookendRow, RtBookingRows, RtDryRow, RtLegRow, RtRideRow, RtSpillRow, RtStopRow, type RowChrome } from './MRoadtripRows'
import MBadge from '../../../components/MBadge'
import MDancingTrek from '../../../components/MDancingTrek'
import { formatDurationShort } from '../../../../components/Roadtrip/roadtripModel'
import { navigationTargetLabel, getNavigationTargets } from '../../../../components/Planner/placeNavigation'
import { useSettingsStore } from '../../../../store/settingsStore'
import { formatDistance } from '../../../../utils/units'
import { formatClockTime } from '../../../../utils/formatters'
import type { MTripTabPanelProps } from '../MTripShell'
import { arrivingReroutable, legReroutable, type StopRow } from '../../../../components/Roadtrip/roadtripRowModel'
import { ARRIVING_DRIVE, type RailDrive } from '../../../../components/Roadtrip/useRouteAlternatives'
import { dayBookings } from '../../../../components/Roadtrip/stopBookings'
import { seatStageBookings, stageBookingApproaches } from './stageBookings'
import { stopDayIds } from '../../../../utils/dayMerge'
import { bookendBooking } from '../../../../components/Roadtrip/nightBookend'
import { getDayOrder } from '../../../../utils/dayOrder'
import { undatedRides } from '@trek/shared/roadtrip'
import type { Reservation, TranslationFn } from '../../../../types'
import { useDayPreviewStore } from '../../../dayPreviewStore'

const STAGE_SURFACE = 'rounded-[22px] border border-[color:var(--m-gbr)] bg-[color:var(--m-glass)] shadow-sm backdrop-blur-xl backdrop-saturate-150'

/**
 * The road trip tab: one day of the drive, as a chain or on the map.
 *
 * Both halves are this one component because they share a stage, and the switch
 * between them must not lose it. The map itself is not here: it is the shell's single
 * instance, shared with the plan tab and lying underneath, so the map half of this
 * screen is nothing but the stage bar floating over it.
 *
 * The stage picker is the shell's day-chip rail. This panel renders at z-20, below the
 * chips at z-25, which is the whole of that: the chips were always mounted and only
 * ever hidden because the other tabs cover them at z-30. With them come the auto
 * scroll, the day tints, the label format and the second tap that opens the day sheet.
 */
export default function MRoadtripTab({ planner, shell }: MTripTabPanelProps) {
  const setDayPreview = useDayPreviewStore(s => s.setDayId)
  const { t, days } = planner
  const rt = useMRoadtrip(planner)
  const corridor = useMRtCorridor(planner, shell)
  // Called once here and handed down, like `rt`: the chain's leg buttons and the bar over
  // the map read one controller, so a leg shows pressed for exactly the picker on the map.
  const alts = useMRtAlternatives(planner, shell)
  const unit = useSettingsStore(s => s.settings.distance_unit)
  const is12h = useSettingsStore(s => s.settings.time_format) === '12h'
  const chrome: RowChrome = { t, unit, is12h }

  const stage = rt.stage

  // The search bar sits in the same band on both halves, at the same offset, so the
  // list/map switch never moves it: it is one stage seen two ways, and a control that
  // jumps between them is a control you have to find twice. The band and the margins
  // are the plan tab's POI bar, for the same reason.
  //
  // Only over a stage. Without one there is no drive to search along: the corridor would
  // fall back to the trip's first routed day, which is not the one on screen, and every
  // distance it answered with would be measured against a road nobody is looking at.
  const searchBar = stage && (
    <div className="m-safe-row pointer-events-auto absolute inset-x-4 top-[calc(var(--m-safe-top,12px)+96px)] z-[26]">
      <MRtCorridorBar planner={planner} corridor={corridor} onOpen={() => shell.openSheet('rtsearch')} />
    </div>
  )

  // ── Map half: the search bar, and the picker's bar while it is open. Everything
  // between them belongs to the map instance the shell keeps mounted, so this layer must
  // not swallow taps.
  //
  // A stage bar used to stand over the dock whenever the map was up: the day's
  // destination with its picture, its stop count, its arrival and its distance. It went
  // because the day and the distance are already in the shell's stage header, and on a
  // map that fills the screen a permanent card over the bottom edge costs more than the
  // three facts it added.
  //
  // While other ways of driving a leg are on offer, their bar stands in that now empty
  // slot and the search bar steps away. The picker is modal on the map: its lines are the
  // question on screen, a corridor search started under it would draw its pins over
  // them, and the band it frees at the top is room the leg is framed into.
  if (shell.rtView === 'map') {
    return (
      <div className="pointer-events-none absolute inset-0 z-20">
        {!alts.open && searchBar}
        {/* Just above the dock, the same gap everything else on this shell keeps from it.
            Mounted only while the picker is open, so nothing invisible lies over the map's
            own buttons the rest of the time. */}
        {alts.open && (
          <div className="pointer-events-auto absolute inset-x-4 bottom-[calc(var(--bottom-nav-h,84px)+4px)]">
            <MRtAlternativesBar planner={planner} alts={alts} />
          </div>
        )}
      </div>
    )
  }

  // ── List half ────────────────────────────────────────────────────────────────
  // The stages page like the plan tab's days (#2051): the day pager draws the stage on
  // either side as well, so a swipe drags the next one in. The search bar stays put over
  // the strip, because the corridor it searches is the selected stage's.
  return (
    <div className="absolute inset-0">
      <MDayPager
        days={days}
        selectedDayId={planner.selectedDayId}
        // skipFit: the map underneath stays mounted, and the stage's own focus points
        // frame it as soon as the selection moves.
        onSelectDay={dayId => planner.handleSelectDay(dayId, true)}
        onPreview={setDayPreview}
        locked={!!shell.sheet}
        describeDay={(i, n) => t('mobileTrip.dayAnnounce', { current: i + 1, total: n })}
        renderDay={dayId => (
          <RoadtripStagePage planner={planner} shell={shell} dayId={dayId} alts={alts} chrome={chrome} />
        )}
      />
      {searchBar}
    </div>
  )
}

/**
 * One stage of the list half, as the day pager draws it: the selected stage and the
 * ones either side. Each page reads its own stage, so the one that slides in is
 * exactly the one that lands.
 */
function RoadtripStagePage({ planner, shell, dayId: pageDayId, alts, chrome }: Omit<MTripTabPanelProps, 'tab'> & {
  dayId: number | null
  alts: ReturnType<typeof useMRtAlternatives>
  chrome: RowChrome
}) {
  const { t } = planner
  const rt = useMRoadtrip(planner, pageDayId)
  const stage = rt.stage
  const { unit, is12h } = chrome

  // The map's whole-trip view leaves no day selected, and it stays that way when the
  // list comes up: the switch here restores nothing on purpose, and the plan tab's
  // toggle does that job only for its own timeline. The chain is one stage wide, so
  // with routed days and no day picked it asks for one, rather than claiming there is
  // no route while the header above prints the whole drive's distance. A day that is
  // picked and has no drive of its own still gets the empty stage further down.
  const noDayPicked = !stage && !rt.empty && !rt.loading && pageDayId == null

  // The disc is only a control for somebody who may change a place. Read here rather than
  // inside the row so the whole chain asks once, the way `rt` and `chrome` are handled.
  const canEditPlaces = planner.can('place_edit', planner.trip)
  const canEditStage = canEditPlaces && planner.can('day_edit', planner.trip)
  const stageDayId = stage?.dayId ?? pageDayId
  const addStop = canEditStage && stageDayId != null
    ? () => planner.openNewPlaceForDay(stageDayId)
    : undefined
  const addStopButton = addStop && (
    <button type="button" onClick={addStop}
      className="flex min-h-11 w-full items-center justify-center gap-2 rounded-[13px] bg-m-act px-4 py-2 text-body font-semibold text-m-actfg">
      <Plus size={18} aria-hidden />
      {t('dayplan.addPlaceHere')}
    </button>
  )

  const openStop = (row: StopRow) => {
    // A terminal is the booking's, and opens it: there is no stop sheet for an airport.
    if (row.stop.carrier) shell.openSheet('transport', { reservationId: row.stop.carrier.reservationId })
    else if (row.bookend) openBookend(row.stop.ownerDayId, row.bookend)
    else shell.openSheet('rtstop', { dayId: row.stop.ownerDayId, assignmentId: row.stop.assignmentId })
  }

  // Where each day stands in the trip, so a booking spanning several days is listed on
  // the days between its ends as well.
  const dayOrder = useCallback((dayId: number) => {
    const stored = planner.days.find(d => d.id === dayId)
    return stored ? getDayOrder(stored, planner.days) : null
  }, [planner.days])
  // Keep the correct day for pinned bookings (#2604), then place them within the
  // day's visible times.
  const stopDays = useMemo(() => stopDayIds(planner.assignments), [planner.assignments])
  const bookings = useMemo(() => {
    if (!stage) return { atRow: null, loose: [] }
    const { atStop, loose } = dayBookings(stage, planner.reservations, dayOrder, stopDays)
    return { atRow: seatStageBookings(stage, rt.rows, atStop), loose }
  }, [stage, rt.rows, planner.reservations, dayOrder, stopDays])
  const legRouter = planner.roadtripRoutes.legRouter
  const approaches = useMemo(() => stage && bookings.atRow && legRouter
    ? stageBookingApproaches(stage, rt.rows, bookings.atRow, planner.places, legRouter)
    : undefined, [stage, rt.rows, bookings.atRow, planner.places, legRouter])
  // The rides on no day, which the drive leaves out: listed above the stage, whichever it is.
  const undated = useMemo(() => undatedRides(planner.reservations), [planner.reservations])
  // A chip that may not be opened is not a button in the first place (`bookingOpens`),
  // so nothing is turned away silently here.
  const canEditBookings = planner.can('reservation_edit', planner.trip)
  // Every booking opens its detail sheet, as on the desktop; its pencil edits it there.
  const openBooking = (res: Reservation) => shell.openSheet('transport', { reservationId: res.id })
  const bookingRows = (index: number, connectAfter = false) => {
    const group = bookings.atRow?.get(index)
    return group && <RtBookingRows bookings={group.bookings} dayId={stage?.dayId} chrome={chrome} canEdit={canEditBookings} onOpen={openBooking} linked={group.linked} connectAfter={connectAfter} approaches={approaches} />
  }
  // A booked night at the edge of the stage is no stop, and has no stop sheet: it opens the
  // booking behind the night, else the stay for somebody who may edit days, else the
  // hotel's place, the way a stay chip in the day timeline does (#2210).
  const openBookend = (dayId: number, reading: NonNullable<StopRow['bookend']>) => {
    const booking = bookendBooking(reading, canEditBookings)
    const res = booking === null ? undefined : planner.reservations.find(r => r.id === booking)
    if (res) openBooking(res)
    else if (planner.can('day_edit', planner.trip)) shell.openSheet('accommodation', { dayId, accId: reading.accommodationId })
    else planner.handlePlaceClick(reading.placeId)
  }

  // Room for the search bar, which only stands over a stage.
  return (
    <div
      className={`absolute inset-0 overflow-x-hidden overflow-y-auto overscroll-y-contain px-4 pb-[calc(var(--bottom-nav-h,84px)+22px)] ${
        stage ? 'pt-[calc(var(--m-safe-top,12px)+150px)]' : 'pt-[calc(var(--m-safe-top,12px)+102px)]'
      }`}
    >
        <UndatedRides rides={undated} t={t} onOpen={openBooking} />
        {noDayPicked ? (
          <PickDay planner={planner} />
        ) : rt.empty || !stage ? (
          <div className="mx-auto max-w-sm">
            <EmptyStage planner={planner} loading={rt.loading} />
            {!rt.loading && addStopButton}
          </div>
        ) : (
          <>
            <section className={`${STAGE_SURFACE} px-4 py-3`}>
              <div className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1.5">
                <h2 className="me-auto min-w-0 text-body font-semibold text-m-ink">
                  {stageDateLabel(planner, stage.dayId) ?? t('roadtrip.day', { number: stage.dayNumber })}
                </h2>
                <div className="flex max-w-full flex-wrap items-center gap-1.5">
                  {stage.distance > 0 && (
                    <MBadge tone="glass" size="sm" caps={false} wrap className="break-words" icon={<CarFront size={11} />}>
                      {t('roadtrip.leg.driveText', {
                        distance: formatDistance(stage.distance / 1000, unit),
                        time: formatDurationShort(stage.duration),
                      })}
                    </MBadge>
                  )}
                  {rt.stops > 0 && <MBadge tone="glass" size="sm" caps={false} icon={<MapPin size={11} />}>{t('roadtrip.day.stopCount', { count: rt.stops })}</MBadge>}
                </div>
                <MRtTrackEntry planner={planner} dayId={stage.dayId} />
              </div>

              <div className="mt-2 flex items-end gap-3">
                <StageClock label={t('mobileTrip.rtStart')} time={rt.clocks.start} is12h={is12h} />
                <StageTravelArrow />
                <StageClock label={t('roadtrip.stay.arrive')} time={rt.clocks.arrive} is12h={is12h} end />
              </div>
              {stage.dayWarning && (
                <div
                  className="mt-2 rounded-[13px] px-[11px] py-[7px]"
                  style={{ background: 'color-mix(in srgb, var(--m-st-pending) 12%, transparent)', color: 'var(--m-st-pending)' }}
                >
                  <span className="flex items-center gap-[6px] text-[0.71875rem] font-semibold">
                    <AlertTriangle size={13} strokeWidth={2} aria-hidden="true" />
                    {t('roadtrip.limit.dayOver', {
                      time: formatDurationShort((stage.dayWarning.minutes - stage.dayWarning.limitMinutes) * 60),
                    })}
                  </span>
                  {/* The sentence the desktop hides in a title attribute. */}
                  <span className="mt-[3px] block font-geist text-[0.65625rem] text-m-muted">
                    {t('roadtrip.limit.hint')}
                  </span>
                </div>
              )}
            </section>

            {rt.upNext && <UpNext planner={planner} shell={shell} rt={rt} stageDayId={stage.dayId} onOpen={openStop} />}

            <section className={`${STAGE_SURFACE} mt-2.5 overflow-hidden px-3.5 pb-3 pt-1`}>
              {bookingRows(-1)}
              {rt.rows.map((row, i) => {
                if (row.kind === 'stop' && row.bookend) {
                  return <RtBookendRow key={`s${i}`} row={row} bookend={row.bookend} chrome={chrome} onOpen={() => openStop(row)} />
                }
                if (row.kind === 'stop') {
                  const group = bookings.atRow?.get(i)
                  const previous = rt.rows[i - 1]?.kind
                  const beforeLeg = previous === 'leg' || previous === 'arriving'
                  const afterLeg = rt.rows[i + 1]?.kind === 'leg'
                  return (
                    <div key={`s${i}`}>
                      <RtStopRow
                        row={row}
                        chrome={chrome}
                        connectBefore={beforeLeg}
                        connectAfter={afterLeg || Boolean(group?.linked || group?.bookings.some(booking => approaches?.has(booking.id)))}
                        onOpen={() => openStop(row)}
                        onPickKind={canEditPlaces && !row.stop.carrier
                          ? () => shell.openSheet('rtkind', {
                              placeId: row.stop.placeId,
                              stopType: row.stop.stopType ?? null,
                              name: row.stop.name,
                            })
                          : undefined}
                      />
                      {bookingRows(i, afterLeg)}
                    </div>
                  )
                }
                if (row.kind === 'leg' || row.kind === 'arriving') {
                  // Only where the desk rail offers it too (legReroutable, arrivingReroutable),
                  // and with the card's day id, the one the desk passes: the planner finds the
                  // day each stop is stored on by itself.
                  const leg = row.kind === 'leg'
                  const drive: RailDrive = leg ? { kind: 'leg', index: row.index } : ARRIVING_DRIVE
                  const reroutable = leg ? legReroutable(stage, row.index) : arrivingReroutable(stage)
                  return (
                    <RtLegRow
                      key={`l${i}`}
                      seg={row.seg}
                      mode={row.mode}
                      origin={leg ? undefined : row.from.name}
                      chrome={chrome}
                      onAlternatives={alts.canAsk && reroutable ? () => alts.ask(stage.dayId, drive) : undefined}
                      alternativesOpen={alts.isOpenFor(stage.dayId, drive)}
                      alternativesDisabled={!alts.editable}
                    />
                  )
                }
                if (row.kind === 'ride') {
                  return (
                    <RtRideRow
                      key={`r${i}`}
                      row={row}
                      reservation={planner.reservations.find(res => res.id === row.carrier.reservationId)}
                      chrome={chrome}
                      onOpen={rideDetails => shell.openSheet('transport', { reservationId: row.carrier.reservationId, rideDetails })}
                    />
                  )
                }
                if (row.kind === 'auto') return <RtAutoRow key={`a${i}`} phase={row.phase} time={row.time} chrome={chrome} />
                if (row.kind === 'spill') {
                  return <RtSpillRow key={`p${i}`} fromDayNumber={row.fromDayNumber} departs={row.departs} chrome={chrome} />
                }
                return (
                  <RtDryRow
                    key={`d${i}`}
                    intoLegKm={row.intoLegKm}
                    chrome={chrome}
                    electric={rt.electric}
                    offline={rt.offline}
                    refuel={planner.refuel}
                    dayId={stage.dayId}
                    legIndex={row.legIndex}
                    onSearch={planner.can('day_edit', planner.trip)
                      ? () => planner.askRefuel(stage.dayId, dryPointFor(planner, stage.dayId, row.legIndex))
                      : undefined}
                    onAccept={planner.can('day_edit', planner.trip)
                      ? poi => planner.acceptRefuel(stage.dayId, poi, dryPointFor(planner, stage.dayId, row.legIndex))
                      : undefined}
                  />
                )
              }).map((row, i) => (
                <Fragment key={row.key}>
                  {row}
                  {(rt.rows[i]?.kind !== 'stop' || rt.rows[i]?.bookend) && bookingRows(i)}
                </Fragment>
              ))}
            </section>
            {bookings.loose.length > 0 && (
              <section className={`${STAGE_SURFACE} mt-3 px-3.5 pt-3`}>
                <h3 className="mb-1.5 ps-1 text-body font-semibold text-m-ink">
                  {t('roadtrip.bookings.additional')}
                </h3>
                <RtBookingRows bookings={bookings.loose} dayId={stage.dayId} chrome={chrome} canEdit={canEditBookings} onOpen={openBooking} linked={false} />
              </section>
            )}
          </>
        )}
    </div>
  )
}

function StageTravelArrow() {
  const marker = useId()
  return (
    <span className="flex h-6 min-w-0 flex-1 items-center text-m-muted rtl:rotate-180" aria-hidden>
      <svg width="100%" height="12" className="block overflow-visible" fill="none" stroke="currentColor" strokeWidth="1.5">
        <defs>
          <marker id={marker} viewBox="0 0 8 12" markerWidth="8" markerHeight="12" markerUnits="userSpaceOnUse" refX="7" refY="6" orient="auto">
            <path d="M2 1L7 6L2 11" strokeLinecap="round" strokeLinejoin="round" />
          </marker>
        </defs>
        <line x1="0" y1="6" x2="100%" y2="6" markerEnd={`url(#${marker})`} />
      </svg>
    </span>
  )
}

function StageClock({ label, time, is12h, end = false }: {
  label: string
  time?: string | null
  is12h: boolean
  end?: boolean
}) {
  return (
    <span className={`min-w-0 ${end ? 'text-end' : ''}`}>
      <span className="block text-caption text-m-muted">{label}</span>
      <span dir="ltr" className="mt-0.5 block text-[1.5rem] font-semibold leading-none tabular-nums text-m-ink">
        {time ? formatClockTime(time, is12h) : '-'}
      </span>
    </span>
  )
}


/**
 * What is coming up, measured against the clock rather than the plan.
 *
 * Without it the stage is a morning plan in a narrow column: leave at 09:15 instead of
 * 08:30 and every figure on the screen is quietly wrong for the rest of the day. The
 * planned time stays put and the delta sits beside it, because the planned time is the
 * number you want to compare against.
 */
function UpNext({ planner, shell, rt, stageDayId, onOpen }: {
  planner: MTripTabPanelProps['planner']
  shell: MTripTabPanelProps['shell']
  rt: ReturnType<typeof useMRoadtrip>
  stageDayId: number
  onOpen: (row: StopRow) => void
}) {
  const { t } = planner
  const is12h = useSettingsStore(s => s.settings.time_format) === '12h'
  const next = rt.upNext
  if (!next) return null
  const late = next.minutesUntil < 0
  const place = planner.places.find(p => p.id === next.row.stop.placeId)
  const targets = place ? getNavigationTargets(place) : []

  return (
    <section className={`${STAGE_SURFACE} mt-2.5 px-4 py-3.5`}>
      <button type="button" onClick={() => onOpen(next.row)} className="w-full text-start">
        <span className="flex items-center justify-between gap-2">
          <span className="font-geist text-[0.65625rem] font-bold uppercase tracking-[.08em] text-m-muted">
            {t('mobileTrip.upNext')}
          </span>
          {/* One pill, two readings: a countdown while the stop is still ahead, the
              delay once its planned time has passed. There is no position source, so
              "behind plan" is the strongest honest claim available. */}
          <span
            className="whitespace-nowrap rounded-full px-2 py-[2px] text-[0.6875rem] font-semibold"
            style={late
              ? { background: 'color-mix(in srgb, var(--m-st-pending) 16%, transparent)', color: 'var(--m-st-pending)' }
              : { background: 'var(--m-ic)', color: 'var(--m-ink)' }}
          >
            {late
              ? t('mobileTrip.rtBehind', { time: formatDurationShort(-next.minutesUntil * 60) })
              : t('mobileTrip.inCountdown', { time: formatDurationShort(next.minutesUntil * 60) })}
          </span>
        </span>
        <span className="mt-1.5 block truncate text-[1.125rem] font-bold text-m-ink">{next.row.stop.name}</span>
        {next.row.time && (
          <span className="mt-[2px] block font-geist text-[0.75rem] tabular-nums text-m-muted">{formatClockTime(next.row.time, is12h)}</span>
        )}
      </button>
      <div className="mt-3 flex gap-2">
        <a
          href={targets[0]?.url ?? '#'}
          target="_blank"
          rel="noopener noreferrer"
          aria-disabled={!targets.length}
          className={`flex h-11 flex-1 items-center justify-center gap-[7px] rounded-full bg-m-act text-[0.8125rem] font-semibold text-m-actfg shadow-[0_10px_24px_-10px_rgba(0,0,0,.45)] ${targets.length ? '' : 'pointer-events-none opacity-40'}`}
        >
          <Navigation size={15} strokeWidth={2.2} aria-hidden="true" />
          {targets.length === 1 ? navigationTargetLabel(targets[0], t) : t('inspector.navigation')}
        </a>
        <button
          type="button"
          // Up next is a stop of the stage on screen, so the day stays put and only the camera moves.
          onClick={() => showStopOnMap(planner, shell, next.row.stop, stageDayId)}
          aria-label={t('mobileTrip.showOnMap')}
          className="flex h-11 w-11 flex-none items-center justify-center rounded-full border border-[color:var(--m-gbr)] bg-[color:var(--m-glass)] text-m-ink backdrop-blur-[24px] backdrop-saturate-[1.7]"
        >
          <MapPin size={17} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
    </section>
  )
}

/**
 * The rides the drive leaves out because they are on no day (#2461), each with its
 * booking a tap away.
 *
 * The map half draws such a booking's arc between its terminals all the same, so without
 * this the ferry looked planned while the chain went round it by road. Which bookings
 * these are is decided once, in @trek/shared (`undatedRides`), for the desktop rail too.
 */
function UndatedRides({ rides, t, onOpen }: {
  rides: readonly Reservation[]
  t: TranslationFn
  onOpen: (res: Reservation) => void
}) {
  if (!rides.length) return null
  return (
    <div role="status" className="mb-2.5 rounded-[18px] bg-[color-mix(in_srgb,var(--m-st-pending)_12%,transparent)] px-3.5 py-2.5">
      <ul className="flex flex-col gap-1.5">
        {rides.map(ride => (
          <li key={ride.id} className="flex items-start gap-2 text-caption font-semibold text-[color:var(--m-st-pending)]">
            <AlertTriangle size={13} strokeWidth={2} aria-hidden="true" className="mt-[2px] shrink-0" />
            <span className="min-w-0 flex-1">{t('roadtrip.ride.undated', { title: ride.title })}</span>
            <button type="button" onClick={() => onOpen(ride)} className="shrink-0 text-m-ink underline underline-offset-2">
              {t('roadtrip.ride.open')}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Explains how the first route is calculated, above the stage's actions. */
function EmptyStage({ planner, loading }: { planner: MTripTabPanelProps['planner']; loading: boolean }) {
  const { t } = planner
  return (
    <div className="flex flex-col items-center justify-center px-5 pb-5 pt-9 text-center">
      <MDancingTrek scene="guide" className="mb-2" />
      <p className="text-[0.9375rem] font-semibold text-m-ink">
        {loading ? t('roadtrip.summary.partial') : t('roadtrip.empty.title')}
      </p>
      {!loading && (
        <>
          <p className="mt-1.5 max-w-[27ch] font-geist text-[length:calc(12.5px*var(--fs-scale-body,1))] leading-[1.5] text-m-muted">
            {t('mobileTrip.rtDriveOnTwoPlaces')}
          </p>
        </>
      )}
    </div>
  )
}

/**
 * No day on screen, because the map is showing all of them.
 *
 * Same shape as the empty stage, different sentence: the drive is there, the chips
 * above are where a stage comes back from, and the line says so.
 */
function PickDay({ planner }: { planner: MTripTabPanelProps['planner'] }) {
  const { t } = planner
  return (
    <div className="flex flex-col items-center justify-center px-5 py-16 text-center">
      <MDancingTrek scene="guide" className="mb-2" />
      <p className="text-[0.9375rem] font-semibold text-m-ink">{t('mobileTrip.rtNoDay')}</p>
      <p className="mt-1.5 max-w-[27ch] font-geist text-[0.78125rem] leading-[1.5] text-m-muted">
        {t('mobileTrip.rtNoDayHint')}
      </p>
    </div>
  )
}

/* ── small helpers ────────────────────────────────────────────────────────── */

function stageDateLabel(planner: MTripTabPanelProps['planner'], dayId: number): string | null {
  const day = planner.days.find(d => d.id === dayId)
  if (!day?.date) return null
  const date = new Date(`${day.date.slice(0, 10)}T00:00:00`)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat(planner.language, { weekday: 'short', day: 'numeric', month: 'short' }).format(date)
}

/** The dry point the refuel search measures from, looked up by its leg. */
function dryPointFor(planner: MTripTabPanelProps['planner'], dayId: number, legIndex: number) {
  const day = planner.roadtripRoutes.days.find(d => d.dayId === dayId)
  const point = day?.dryPoints?.find(p => p.legIndex === legIndex)
  return point!
}
