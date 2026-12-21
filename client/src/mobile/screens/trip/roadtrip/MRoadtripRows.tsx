import { AlertTriangle, Bike, CarFront, Footprints, Fuel, Hourglass, Moon, Pin, Plus, RotateCcw, Shuffle, Sunrise, X, Zap } from 'lucide-react'
import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import MDancingTrek from '../../../components/MDancingTrek'
import MIconBtn from '../../../components/MIconBtn'
import { formatDurationShort, serviceColor } from '../../../../components/Roadtrip/roadtripModel'
import { bookingOpens, carrierIcon, rideReading, terminalReading, type CheckInReading, type RideEnd, type RideReading } from '../../../../components/Roadtrip/carrierRide'
import { BOOKEND_DISC, BOOKEND_ICON, bookendBadge } from '../../../../components/Roadtrip/nightBookend'
import { bookingIcon } from '../../../../components/Roadtrip/stopBookings'
import { STOP_KIND_BY_KEY } from '../../../../components/Roadtrip/stopKinds'
import { formatDistance } from '../../../../utils/units'
import { formatClockTime, formatTime, splitReservationDateTime } from '../../../../utils/formatters'
import { getDisplayTimeForDay, getSpanPhase } from '../../../../utils/dayMerge'
import { useTranslation } from '../../../../i18n'
import MItineraryBookingCard, { ITINERARY_TIME_CHIP, MItineraryBookingMarker } from '../MItineraryBookingCard'
import { parseReservationMeta, transportSubtitle } from '../plan/planTimelineModel'
import type { BookendReading, RoadtripRow, StopRow } from '../../../../components/Roadtrip/roadtripRowModel'
import type { RailLegRoute, RailLegRouter } from '../../../../components/Roadtrip/useRoadtripRoutes'
import type { RefuelSearch } from '../../../../components/Roadtrip/useRefuelSearch'
import { REFUEL_EMPTY_KEY, REFUEL_WORDS, refuelBandState, type RefuelCandidate } from '../../../../components/Roadtrip/refuelSuggestion'
import type { DistanceUnit, RouteSegment, ScheduleWarning } from '@trek/shared/roadtrip'
import type { Reservation, TranslationFn } from '../../../../types'

/**
 * The row types of the mobile drive chain, plus the two bands that interrupt it.
 *
 * What the desktop rail does in five stacked 8px badges per stop, this does in at most
 * two 10.5px marks: on touch there is no hover, so a badge nobody can explain is worse
 * than no badge. The rest of a stop's findings live in its sheet, written out as full
 * sentences. Which mark survives is decided in `roadtripRowModel.pickWarning`, not here.
 *
 * Few things in the chain react to a tap, and each looks like the control it is. A
 * destination row is its own tap target, a leg has one round button that asks for other
 * ways of driving it, and the dry band has its reserve lamp and the offers it brings
 * back. The drive pill, discs, marks, the night block and the day-end point carry no role
 * and no chevron, so nothing looks like a button that isn't one.
 */

export interface RowChrome {
  t: TranslationFn
  unit: DistanceUnit
  /**
   * Whether this reader is on a twelve hour clock.
   *
   * The model hands every clock over as `HH:MM`, which is the shape the schedule computes
   * in, and printing that straight to the screen ignored the setting the desktop rail, the
   * day timeline and this tab's own sheets all honour. It rides in the chrome rather than
   * being read per row: the chain draws dozens of rows and they must not disagree.
   */
  is12h: boolean
}

const ROUTE_STOP_TIME = `mt-2 inline-flex items-center gap-[3px] self-start tabular-nums ${ITINERARY_TIME_CHIP}`

/**
 * 30px disc: a number for a destination, the kind's colour for a service stop.
 *
 * With `onPickKind` it is also the control that switches between the two, which is what
 * the desktop rail does with its own disc. The disc is what changes, so it is its own
 * preview: tap the 3, pick the pump, and the 3 becomes an orange disc while everything
 * below it renumbers. The tap is stopped here rather than allowed to reach the row, which
 * opens the stop, and the 34px column the row gives this disc is the whole target.
 */
function Disc({ row, t, onPickKind }: { row: StopRow; t: TranslationFn; onPickKind?: () => void }) {
  const kind = row.stop.stopType ? STOP_KIND_BY_KEY[row.stop.stopType] : undefined
  // A terminal wears the booking's icon and is not a control: nobody turns an airport
  // into a petrol station.
  if (row.stop.carrier) {
    const Icon = carrierIcon(row.stop.carrier.type)
    return <MItineraryBookingMarker type={row.stop.carrier.type} icon={Icon} />
  }
  const face = row.service && kind
    ? (
      <span
        className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full text-white"
        // theme-lint-disable: the stop kinds share their colour with the map markers,
        // which sit on tiles rather than on one of the app's own surfaces.
        style={{ background: serviceColor(row.stop.stopType) }}
      >
        <kind.Icon size={15} strokeWidth={2.1} aria-hidden="true" />
      </span>
    )
    : (
      // Deliberately not font-geist: `.m-root .font-geist` caps the tier at Medium,
      // which would quietly undo the bold on a number that has to read at 12px.
      <span className="m-roadtrip-stop-number grid size-[30px] shrink-0 place-items-center rounded-full border border-[color:var(--m-gbr)] bg-m-ic text-[0.75rem] font-bold tabular-nums text-m-ink">
        {row.number}
      </span>
    )

  if (!onPickKind) return face
  return (
    <button
      type="button"
      aria-label={row.service ? t('roadtrip.stop.kind') : t('roadtrip.stop.makeService')}
      onClick={e => { e.stopPropagation(); onPickKind() }}
      onKeyDown={e => { e.stopPropagation() }}
      className="m-round-control grid place-items-center rounded-full"
    >
      {face}
    </button>
  )
}

/**
 * A small pill: an icon and a word or figure. With `value` the figure sits in a pill of its
 * own inside it, the phone's badge in a badge, and `label` is the sentence a screen reader
 * hears in place of the two, since a row that opens a booking sheet has no other place to
 * say it.
 */
function Mark({ icon, children, tone, value, label }: {
  icon: ReactNode
  children: ReactNode
  tone?: 'warn'
  value?: ReactNode
  label?: string
}) {
  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      className="inline-flex h-[22px] items-center gap-[4px] rounded-full px-[8px] font-geist text-[0.65625rem] font-semibold"
      style={tone === 'warn'
        ? { background: 'color-mix(in srgb, var(--m-st-pending) 14%, transparent)', color: 'var(--m-st-pending)' }
        : { background: 'var(--m-ic)', color: 'var(--m-muted)' }}
    >
      {icon}
      {children}
      {value !== undefined && <span className="ms-[2px] rounded-full bg-[color:var(--m-card)] px-[6px] tabular-nums">{value}</span>}
    </span>
  )
}

/** The short form of a finding: the number only, the sentence waits in the sheet. */
function warningMark(warning: ScheduleWarning, chrome: RowChrome): ReactNode {
  const { t, unit } = chrome
  if (warning.code === 'late' || warning.code === 'missedLeave') {
    return <Mark tone="warn" icon={<AlertTriangle size={10} strokeWidth={2} />}>{`+${formatDurationShort((warning.minutes ?? 0) * 60)}`}</Mark>
  }
  if (warning.code === 'range') {
    return <Mark tone="warn" icon={<Fuel size={10} strokeWidth={2} />}>{formatDistance(warning.sinceKm ?? 0, unit)}</Mark>
  }
  if (warning.code === 'leg') {
    return <Mark tone="warn" icon={<Hourglass size={10} strokeWidth={2} />}>{formatDurationShort((warning.overMinutes ?? 0) * 60)}</Mark>
  }
  return <Mark tone="warn" icon={<Moon size={10} strokeWidth={2} />}>{t('roadtrip.warn.overnight')}</Mark>
}

/**
 * A row of the stage that is its own tap target, at least 46px tall, which is why it is a
 * div with role rather than a button: the desktop needs controls nested inside its row,
 * and a button inside a button is not markup.
 */
function TapRow({ onOpen, children }: { onOpen: () => void; children: ReactNode }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpen() } }}
      className="grid cursor-pointer items-center gap-x-[10px] py-1" style={{ gridTemplateColumns: '34px 1fr auto' }}
    >
      {children}
    </div>
  )
}

/** A stop of the stage; see `TapRow`. */
export function RtStopRow({ row, chrome, onOpen, onPickKind, connectBefore, connectAfter }: {
  row: StopRow
  chrome: RowChrome
  onOpen: () => void
  /** Absent for a traveller who may not edit places: the disc is then not a control. */
  onPickKind?: () => void
  connectBefore?: boolean
  connectAfter?: boolean
}) {
  const { t, unit } = chrome
  if (row.stop.carrier) return <RtTerminalRow row={row} chrome={chrome} onOpen={onOpen} />
  const stay = row.dwellMinutes ? formatDurationShort(row.dwellMinutes * 60) : null
  const marks: ReactNode[] = []
  // A night booked without an hour still says so, like the desktop rail (#3406).
  if (row.stop.night) {
    const checkIn = row.stop.checkInTime ? formatClockTime(row.stop.checkInTime, chrome.is12h) : undefined
    marks.push(
      <Mark key="checkin" icon={null} value={checkIn}>{t('roadtrip.bookend.checkIn')}</Mark>,
    )
  }
  if (row.warning) marks.push(<span key="warn">{warningMark(row.warning, chrome)}</span>)
  if (!marks.length && !stay && row.offRoadMeters) {
    marks.push(
      <Mark key="off" icon={<Footprints size={10} strokeWidth={2} />}>
        {formatDistance(row.offRoadMeters / 1000, unit)}
      </Mark>,
    )
  }

  return (
    <TapRow onOpen={onOpen}>
      <span className="relative flex items-center justify-center self-stretch">
        <Disc row={row} t={t} onPickKind={onPickKind} />
        {connectBefore && (
          <span className="absolute inset-x-0 -top-1 bottom-[calc(50%+19px)] mx-auto w-px bg-[color:var(--m-conn)]" aria-hidden />
        )}
        {connectAfter && (
          <span className="absolute inset-x-0 -bottom-1 top-[calc(50%+19px)] mx-auto w-px bg-[color:var(--m-conn)]" aria-hidden />
        )}
      </span>
      <span className="min-w-0 py-2">
        <span className="flex items-start gap-1.5">
          <span className={`min-w-0 text-body leading-5 ${row.service ? 'truncate font-medium text-m-muted' : 'line-clamp-2 font-semibold text-m-ink'}`}>
            {row.stop.name}
          </span>
          {stay && (
            <span className={`${ITINERARY_TIME_CHIP} text-m-muted`}>
              <span aria-hidden>{stay}</span>
              <span className="sr-only">{t('roadtrip.stop.dwellDuration', { duration: stay })}</span>
            </span>
          )}
        </span>
        {marks.length > 0 && <span className="mt-[4px] flex flex-wrap items-center gap-[5px]">{marks}</span>}
      </span>
      {row.time && (
        <span dir="ltr" className={`${ROUTE_STOP_TIME} ${row.pinned ? 'text-m-ink' : 'text-m-faint'}`}>
          {row.pinned && <Pin size={9} strokeWidth={2.4} className="flex-none text-m-faint" aria-label={t('roadtrip.stop.pinned')} />}
          {formatClockTime(row.time, chrome.is12h)}
        </span>
      )}
    </TapRow>
  )
}

/**
 * A booked night at the edge of the stage: the hotel the day sets out from, or the one it
 * ends at. Laid out like a stop, on the hotel stop's own disc with the bed a stay wears,
 * with no number and no kind to pick: it is the stay's place, not a stop of the day. Under
 * it the latest hour the room is handed back, on the morning it is, and the one finding a
 * row has room for. The whole row opens the booking behind the night, or the stay.
 */
export function RtBookendRow({ row, bookend, chrome, onOpen }: {
  row: StopRow
  bookend: BookendReading
  chrome: RowChrome
  onOpen: () => void
}) {
  const badge = bookendBadge(bookend, row.entry, chrome.t, chrome.is12h)
  return (
    <TapRow onOpen={onOpen}>
      <span className="flex justify-center">
        <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full" style={BOOKEND_DISC}>
          <BOOKEND_ICON size={15} strokeWidth={2.1} aria-hidden="true" />
        </span>
      </span>
      <span className="min-w-0 py-2">
        <span className="line-clamp-2 block text-body font-semibold leading-5 text-m-ink">{bookend.name}</span>
        <span className="mt-[4px] flex flex-wrap items-center gap-[5px]">
          <Mark
            tone={badge.warning ? 'warn' : undefined}
            icon={badge.warning ? <AlertTriangle size={10} strokeWidth={2} /> : null}
            value={badge.value ?? undefined}
            label={badge.warning ? [badge.lead, badge.value, badge.hint].filter(Boolean).join(' ') : undefined}
          >
            {badge.lead}
          </Mark>
          {row.warning && warningMark(row.warning, chrome)}
        </span>
      </span>
      {row.time && (
        <span dir="ltr" className={`${ROUTE_STOP_TIME} text-m-faint`}>
          {formatClockTime(row.time, chrome.is12h)}
        </span>
      )}
    </TapRow>
  )
}

const LEG_ICONS: Record<string, typeof CarFront> = {
  walking: Footprints,
  cycling: Bike,
}

/** A terminal's code, or the name of one without it. On the card it takes the chain's own ground. */
function RtChip({ text, onCard }: { text: string; onCard?: boolean }) {
  return (
    <span title={text} className={`block min-w-0 max-w-[min(100%,7.5rem)] flex-none truncate rounded-lg px-[7px] py-px text-caption font-semibold text-m-ink ${
      onCard ? 'bg-[color:var(--m-ic)]' : 'bg-[color:var(--m-card)]'
    }`}
    >
      {text}
    </span>
  )
}

/** The timetable's clock at one end, with the day it falls on and its role said to a screen reader. */
function RtClock({ end, t }: { end: RideEnd; t: TranslationFn }) {
  if (!end.clock) return null
  return (
    <span dir="ltr" className={`${ROUTE_STOP_TIME} text-m-ink`}>
      <span aria-hidden="true">
        {end.clock}
        {end.dayOffset > 0 && <span className="ms-px text-[0.6875rem]">{`+${end.dayOffset}`}</span>}
      </span>
      <span className="sr-only">{end.dayOffset > 0 ? `${end.label} ${t('roadtrip.warn.overnight')}` : end.label}</span>
    </span>
  )
}

/** The check-in as one mark with the hour, or the lateness, in a pill inside it; see `carrierRide`. */
function CheckInMark({ checkIn }: { checkIn: CheckInReading }) {
  const warning = checkIn.state !== 'ok'
  return (
    <Mark
      tone={warning ? 'warn' : undefined}
      icon={warning ? <AlertTriangle size={10} strokeWidth={2} /> : null}
      value={checkIn.value}
      label={checkIn.hint}
    >
      {checkIn.lead}
    </Mark>
  )
}

/**
 * A terminal whose ride lands on another day, or a hire car's desk: the code and the place,
 * the timetable's clock, and on a departure the check-in, which carries the lateness the
 * row's own mark would otherwise repeat. A desk says which one it is. The tap opens the
 * booking, as the rail's row does.
 */
function RtTerminalRow({ row, chrome, onOpen }: { row: StopRow; chrome: RowChrome; onOpen: () => void }) {
  const { t, is12h } = chrome
  const { end, desk, checkIn } = terminalReading(row.stop, row.entry, row.warning ? [row.warning] : [], t, is12h)
  const warning = checkIn && row.warning?.code === 'late' ? null : row.warning
  return (
    <TapRow onOpen={onOpen}>
      <span className="flex justify-center"><Disc row={row} t={t} /></span>
      <span className="min-w-0 py-2">
        <span className="flex min-w-0 items-center gap-[6px]">
          {end.code && <RtChip text={end.code} onCard />}
          <span className="line-clamp-2 min-w-0 text-body font-semibold leading-5 text-m-ink">{end.place}</span>
        </span>
        {(desk || checkIn || warning) && (
          <span className="mt-[4px] flex flex-wrap items-center gap-[5px]">
            {desk && <span className="font-geist text-[0.65625rem] font-medium text-m-muted">{desk}</span>}
            {checkIn && <CheckInMark checkIn={checkIn} />}
            {warning && warningMark(warning, chrome)}
          </span>
        )}
      </span>
      {end.clock ? <RtClock end={end} t={t} /> : row.time && (
        <span dir="ltr" className={`${ROUTE_STOP_TIME} text-m-faint`}>
          {formatClockTime(row.time, is12h)}
        </span>
      )}
    </TapRow>
  )
}

/**
 * A same-day ride uses the itinerary's compact booking row. Schedule warnings stay
 * visible, while routine boarding and duration are available in the booking details.
 */
export function RtRideRow({ row, reservation, chrome, onOpen }: {
  row: Extract<RoadtripRow, { kind: 'ride' }>
  reservation?: Reservation
  chrome: RowChrome
  onOpen?: (details: Pick<RideReading, 'checkIn' | 'duration'>) => void
}) {
  const { language } = useTranslation()
  const Icon = carrierIcon(row.carrier.type)
  const ride = rideReading({
    departure: row.departure.stop,
    arrival: row.arrival.stop,
    entries: [row.departure.entry, row.arrival.entry],
    warnings: row.departure.warning ? [row.departure.warning] : [],
    seg: row.seg,
  }, chrome.t, chrome.is12h)
  const format = chrome.is12h ? '12h' : '24h'
  const from = formatTime(row.departure.stop.carrier?.at, language, format)
  const to = formatTime(row.arrival.stop.carrier?.at, language, format)
  const time = [from, to && `${to}${ride.to.dayOffset > 0 ? `+${ride.to.dayOffset}` : ''}`].filter(Boolean).join(' – ')
  const meta = reservation && parseReservationMeta(reservation)
  const service = row.carrier.type === 'flight'
    ? [meta?.airline, meta?.flight_number].filter(value => typeof value === 'string' || typeof value === 'number').join(', ')
    : ''
  const subtitle = (
    <span className="flex min-w-0 items-baseline gap-1">
      {service && <span className="max-w-[45%] shrink-0 truncate" title={service}>{service},</span>}
      <span dir="auto" className="min-w-0 truncate" title={ride.from.place}>
        {ride.from.chip}{ride.from.placeLine && <span className="sr-only"> {ride.from.placeLine}</span>}
      </span>
      <span className="shrink-0 rtl:rotate-180">→</span>
      <span dir="auto" className="min-w-0 truncate" title={ride.to.place}>
        {ride.to.chip}{ride.to.placeLine && <span className="sr-only"> {ride.to.placeLine}</span>}
      </span>
    </span>
  )
  const body = (
    <MItineraryBookingCard
      type={row.carrier.type}
      title={ride.title}
      time={time}
      subtitle={subtitle}
      plain
      singleLineTitle
      marker={<span className="grid w-[34px] flex-none place-items-center"><MItineraryBookingMarker type={row.carrier.type} icon={Icon} /></span>}
    >
      {ride.checkIn && ride.checkIn.state !== 'ok' && (
        <span className="mt-1 flex flex-wrap">
          <CheckInMark checkIn={ride.checkIn} />
        </span>
      )}
    </MItineraryBookingCard>
  )
  const cls = `flex min-h-11 w-full min-w-0 items-start gap-2.5 rounded-lg py-1.5 text-start ${ride.checkIn?.state === 'missed' ? 'ring-1 ring-inset ring-[color:var(--m-st-pending)]' : ''}`
  return onOpen ? (
    <button type="button" onClick={() => onOpen({ checkIn: ride.checkIn, duration: ride.duration })} className={cls}>{body}</button>
  ) : (
    <div className={cls}>{body}</div>
  )
}

/** Bookings use the same presentation as in the day plan. */
export function RtBookingRows({ bookings, dayId, chrome, canEdit, onOpen, linked = true, connectAfter = false, approaches }: {
  bookings: Reservation[]
  dayId?: number
  chrome: RowChrome
  canEdit: boolean
  onOpen?: (reservation: Reservation) => void
  linked?: boolean
  connectAfter?: boolean
  approaches?: ReadonlyMap<number, RailLegRouter>
}) {
  const { language } = useTranslation()
  const rowClass = 'flex min-h-11 w-full items-center gap-2.5 py-0.5 text-start'
  return (
    <div className={connectAfter ? 'pb-2.5' : 'pb-2'}>
      {bookings.map((booking, index) => {
        const displayedDay = dayId ?? booking.day_id ?? 0
        const clock = splitReservationDateTime(getDisplayTimeForDay(booking, displayedDay)).time
        const end = getSpanPhase(booking, displayedDay) === 'single' ? splitReservationDateTime(booking.reservation_end_time).time : ''
        const format = chrome.is12h ? '12h' : '24h'
        const time = [clock, clock && end].filter(Boolean).map(value => formatTime(value, language, format)).join(' – ')
        const Icon = bookingIcon(booking.type)
        const last = index === bookings.length - 1
        const approach = approaches?.get(booking.id)
        const card = (
          <MItineraryBookingCard
            type={booking.type}
            plain
            marker={
              <span className="relative grid w-[34px] flex-none place-items-center self-stretch" aria-hidden>
                {(linked || approach) && (
                  <span className="absolute inset-x-0 -top-0.5 bottom-[calc(50%+19px)] mx-auto w-px bg-[color:var(--m-conn)]" />
                )}
                <MItineraryBookingMarker type={booking.type} icon={Icon} />
                {linked && (!last || connectAfter) && (
                  <span className={`absolute inset-x-0 top-[calc(50%+19px)] mx-auto w-px bg-[color:var(--m-conn)] ${last ? '-bottom-3' : '-bottom-0.5'}`} />
                )}
              </span>
            }
            title={booking.title}
            time={time}
            subtitle={transportSubtitle(booking, chrome.t)}
          />
        )
        return (
          <Fragment key={booking.id}>
            {approach && <RtBookingApproach router={approach} chrome={chrome} />}
            {onOpen && bookingOpens(booking, canEdit) ? (
              <button type="button" onClick={() => onOpen(booking)} className={rowClass}>{card}</button>
            ) : (
              <div className={rowClass}>{card}</div>
            )}
          </Fragment>
        )
      })}
    </div>
  )
}

function RtBookingApproach({ router, chrome }: { router: RailLegRouter; chrome: RowChrome }) {
  const [leg, setLeg] = useState<{ router: RailLegRouter; route: RailLegRoute | null }>()
  useEffect(() => {
    const controller = new AbortController()
    void router.route([], controller.signal).then(
      route => { if (!controller.signal.aborted) setLeg({ router, route }) },
      () => { if (!controller.signal.aborted) setLeg({ router, route: null }) },
    )
    return () => controller.abort()
  }, [router])
  const route = leg?.router === router ? leg.route : undefined
  if (route === null) return null
  return <RtLegRow seg={route} mode={router.mode} chrome={chrome} />
}

type LegSummary = Pick<RouteSegment, 'distance' | 'duration'> &
  Partial<Pick<RouteSegment, 'distanceText' | 'durationText' | 'drivingText'>>

/**
 * The distance and duration of a leg, or a pending state while routing.
 *
 * A segment carries both a pre-formatted text and the raw metres and seconds, and the two
 * do not always arrive together: a segment that reaches the chain before its routing round
 * has landed has the numbers at zero and the texts empty. Reading only the texts printed
 * the template with nothing in its slots, so a leg showed as a bare " in " (the
 * separator of `roadtrip.leg.driveText` with both values missing) — the screenshot is a
 * hotel followed by a pill saying nothing.
 *
 * So the text is used when there is one and the numbers are formatted when there is not,
 * which is what the desktop rail does with the same segment. With neither, the leg says
 * it is pending, the honest answer and the one the missing-segment case already gave.
 */
function legText(seg: LegSummary | undefined, { t, unit }: RowChrome): string {
  if (!seg) return t('roadtrip.leg.pending')
  const metres = Number.isFinite(seg.distance) ? seg.distance : 0
  const seconds = Number.isFinite(seg.duration) ? seg.duration : 0
  const distance = seg.distanceText || (metres > 0 ? formatDistance(metres / 1000, unit) : '')
  const time = seg.durationText || seg.drivingText || (seconds > 0 ? formatDurationShort(seconds) : '')
  if (!distance || !time) return t('roadtrip.leg.pending')
  return t('roadtrip.leg.driveText', { distance, time })
}

/**
 * A drive connects two destinations. Only the separate route button can start
 * alternative routing, so touching the line while scrolling is harmless.
 */
export function RtLegRow({ seg, mode, origin, chrome, onAlternatives, alternativesOpen = false, alternativesDisabled = false }: {
  seg: LegSummary | undefined
  mode: string | null
  /** The place the drive leaves from, named when it is not the stop drawn above it. */
  origin?: string
  chrome: RowChrome
  /** Asks for other ways of driving this leg. Absent means the leg offers none. */
  onAlternatives?: () => void
  /** True while the picker is open on this leg. */
  alternativesOpen?: boolean
  alternativesDisabled?: boolean
}) {
  const { t } = chrome
  const Icon = mode && LEG_ICONS[mode] ? LEG_ICONS[mode] : mode?.startsWith('plugin:') ? Zap : CarFront
  const text = legText(seg, chrome)
  const summary = (
    <span className="m-glass-elevated flex min-h-8 w-full min-w-0 items-center gap-2 rounded-full border border-[color:var(--m-gbr)] bg-[color:var(--m-glass)] px-3 py-1 backdrop-blur-md backdrop-saturate-150">
      <Icon size={14} strokeWidth={2} className="flex-none text-m-muted" aria-hidden="true" />
      <span className="min-w-0 break-words text-caption font-medium tabular-nums text-m-ink">{text}</span>
    </span>
  )
  return (
    <div className={`grid min-h-10 items-center gap-x-[10px] ${onAlternatives ? 'grid-cols-[34px_minmax(0,1fr)_auto]' : 'grid-cols-[34px_minmax(0,1fr)]'}`}>
      <span className="flex justify-center self-stretch" aria-hidden="true">
        <span className="w-px bg-[color:var(--m-conn)]" />
      </span>
      {origin ? (
        <span className="min-w-0">
          <span className="mt-1.5 block truncate font-geist text-[0.65625rem] font-semibold text-m-muted">
            {t('roadtrip.leg.arrivingFrom', { name: origin })}
          </span>
          {summary}
        </span>
      ) : summary}
      {onAlternatives && (
        <button
          type="button"
          onClick={onAlternatives}
          disabled={alternativesDisabled}
          aria-pressed={alternativesOpen}
          aria-label={t('roadtrip.alt.ask')}
          className={`m-round-control grid size-10 flex-none place-items-center rounded-full disabled:opacity-35 ${alternativesOpen ? 'text-m-ink' : 'text-m-muted'}`}
        >
          <span className={`m-glass-elevated grid size-8 place-items-center rounded-full border backdrop-blur-md backdrop-saturate-150 ${
            alternativesOpen ? 'border-[color:var(--m-inbr)] bg-[color:var(--m-inner)]' : 'border-[color:var(--m-gbr)] bg-[color:var(--m-glass)]'
          }`}>
            <Shuffle size={15} strokeWidth={2} aria-hidden="true" />
          </span>
        </button>
      )}
    </div>
  )
}

/**
 * The ground the dry band stands on, where the mascot is.
 *
 * Opaque on purpose: the mascot cuts its eyes and wheel hubs out in `--m-bg`, and
 * `--m-card` is 55% alpha in both themes, so on the card's own ground the red body would
 * show through the eyes. `--m-sheetop` is the phone's opaque surface. Mixed against that
 * rather than against `--m-bg`, because the mascot's span renames `--m-bg` to this value
 * and a variable defined in terms of itself is invalid, which would drop the cutouts.
 */
const DRY_GROUND = 'color-mix(in srgb, var(--m-st-danger) 11%, var(--m-sheetop))'

/**
 * The lamp's circle: a soft wash of the band's own colour rather than the black action
 * fill. The lamp is a warning light that happens to be pressable, and the 44px circle is
 * what tells a thumb so without turning it into the loudest thing on the screen.
 */
const DANGER_SOFT: CSSProperties = {
  background: 'color-mix(in srgb, var(--m-st-danger) 14%, transparent)',
  color: 'var(--m-st-danger)',
}

/**
 * Where the tank runs out on this leg, and the reserve lamp that goes looking.
 *
 * The desktop band's design, sized for a thumb: the mascot on its skateboard and not
 * enjoying it, a small uppercase warning, and the lamp itself as the button. Not a pill
 * with the words on it, because a labelled pill beside a mascot and a title leaves the
 * title almost no room: the band's content box is only about
 * 299px wide at 375px and 284px at 360px, and a label like "Cerca un punt de recàrrega"
 * is a long way into that. So the lamp is the button, as on the desktop, and its words
 * live in the label a screen reader announces.
 *
 * 44px where the desktop lamp is 22px, because it is aimed with a thumb. The title clamps
 * to two lines instead of truncating, because a warning that loses its end says nothing
 * ("Qui il serbatoio si esaurisce" does not fit on one). Offline the lamp stops glowing,
 * because a lamp that glows invites a press that cannot work. Somebody who may not edit
 * the day still sees the lamp, as a plain mark: the empty tank is information, not an
 * action.
 *
 * While a search runs or its offers show, the lamp steps aside for a close, and an empty
 * answer leaves a retry in its place. The close matters because the map draws the offers,
 * and without it nothing in the band could clear those pins short of accepting one. It
 * stays while offline too, and the offline sentence stands down with it: closing is local,
 * so there is no dead control left to explain. Which control shows, which offers and which
 * empty sentence is decided in `refuelBandState`, the same place the desktop band reads
 * it from.
 */
export function RtDryRow({ intoLegKm, chrome, electric, onSearch, offline, refuel, dayId, legIndex, onAccept }: {
  intoLegKm: number
  chrome: RowChrome
  electric: boolean
  onSearch?: () => void
  offline: boolean
  refuel: RefuelSearch
  dayId: number
  legIndex: number
  /** Takes one of the offers onto the trip. Absent for somebody who may not edit days. */
  onAccept?: (poi: RefuelCandidate) => void
}) {
  const { t, unit } = chrome
  const band = refuelBandState(refuel, dayId, legIndex)
  const words = REFUEL_WORDS[electric ? 'electric' : 'fuel']
  const Lamp = electric ? Zap : Fuel
  return (
    <div
      className="-mx-1 my-2 flex flex-col gap-2 rounded-[16px] border px-3 py-2.5"
      style={{
        borderColor: 'color-mix(in srgb, var(--m-st-danger) 22%, transparent)',
        // Flat through the padding and the 44px header row, so the ground behind the
        // mascot's eyes is the one they are cut in, and only the answers below fade out.
        backgroundImage: `linear-gradient(180deg, ${DRY_GROUND} 0px, ${DRY_GROUND} 54px, var(--m-card) 100%)`,
        boxShadow: 'inset 0 1px 0 color-mix(in srgb, var(--m-st-danger) 20%, transparent)',
      }}
    >
      <div className="flex min-h-[44px] items-center gap-2.5">
        {/* Renamed on this span only, never on the band: the offers below are drawn in
            --m-ink too, and they have to stay ink. Not a tap target either: the lamp at
            the end of this line is its one control, and a mascot that reacted too would
            be a second one that looks like none. */}
        <span
          className="pointer-events-none flex flex-none"
          style={{ '--m-ink': 'var(--m-st-danger)', '--m-bg': DRY_GROUND } as CSSProperties}
        >
          {/* Out of fuel is a thing that happens to the drive, so it is the mascot with
              the vehicle, and it is not enjoying it. */}
          <MDancingTrek scene="transport" mood="sad" size={34} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 font-geist text-[0.625rem] font-bold uppercase leading-[1.35] tracking-[.09em] text-[color:var(--m-st-danger)]">
            {t(words.dry)}
          </span>
          <span className="mt-[2px] block font-geist text-[0.71875rem] tabular-nums text-m-muted">
            {t('roadtrip.refuel.after', { distance: formatDistance(Math.round(intoLegKm), unit) })}
          </span>
        </span>
        {band.control === 'close' ? (
          <MIconBtn variant="neutral" size={44} onClick={refuel.close} ariaLabel={t('common.close')}>
            <X size={16} strokeWidth={2.2} aria-hidden="true" />
          </MIconBtn>
        ) : onSearch ? (
          <button
            type="button"
            onClick={onSearch}
            disabled={offline}
            aria-label={t(band.control === 'again' ? 'roadtrip.refuel.again' : words.find)}
            style={offline ? undefined : DANGER_SOFT}
            className={`grid h-11 w-11 flex-none place-items-center rounded-full ${offline ? 'bg-[color:var(--m-ic)] text-m-faint' : ''}`}
          >
            {band.control === 'again'
              ? <RotateCcw size={17} strokeWidth={2.2} aria-hidden="true" />
              : <Lamp size={18} strokeWidth={2} className={offline ? undefined : 'trek-lowfuel'} aria-hidden="true" />}
          </button>
        ) : (
          <span className="grid h-11 w-11 flex-none place-items-center text-[color:var(--m-st-danger)]" aria-hidden="true">
            <Lamp size={18} strokeWidth={2} className="trek-lowfuel" />
          </span>
        )}
      </div>

      {/* Blunt rather than silent: the lamp keeps its place and this says why it is out. */}
      {onSearch && offline && band.control !== 'close' && (
        <span className="font-geist text-[0.6875rem] leading-[1.4] text-m-faint">{t('mobileTrip.rtSearchOffline')}</span>
      )}

      {band.loading && (
        <span className="font-geist text-[0.71875rem] text-m-muted">{t('roadtrip.refuel.looking')}</span>
      )}

      {/* The answer, in the band that asked. The desktop puts it in the rail row for the
          same reason: a station offered somewhere other than where the tank runs out is
          an offer somebody has to go and find. */}
      {band.offers.length > 0 && (
        <ul className="flex flex-col gap-[6px]">
          {band.offers.map(poi => (
            <RefuelOffer
              key={poi.osm_id}
              poi={poi}
              chrome={chrome}
              electric={electric}
              onAccept={onAccept ? () => onAccept(poi) : undefined}
            />
          ))}
        </ul>
      )}

      {/* Three sentences for three different facts. "Nothing on this stretch" after a
          request that failed states something that was never checked. */}
      {band.empty && (
        <span className="font-geist text-[0.71875rem] leading-[1.4] text-m-muted">{t(REFUEL_EMPTY_KEY[band.empty])}</span>
      )}
    </div>
  )
}

/**
 * One station on offer: what it is, the two figures that decide it, and a 38px plus.
 *
 * The detour is what the list is sorted by, because everything in it is reachable
 * already and what separates them is what the stop costs. What is left in the tank when
 * the car draws level comes second, with that detour counted in. Both as plain labelled
 * figures rather than the desktop's icon badges: a tooltip is the desktop's way of
 * saying which number is which, and there is no hover here to carry it.
 */
function RefuelOffer({ poi, chrome, electric, onAccept }: {
  poi: RefuelCandidate
  chrome: RowChrome
  electric: boolean
  onAccept?: () => void
}) {
  const { t, unit } = chrome
  const kind = STOP_KIND_BY_KEY[poi.category]
  const KindIcon = kind?.Icon ?? Fuel
  return (
    <li className="flex items-center gap-2.5 rounded-[14px] bg-[color:var(--m-card)] py-1.5 pe-1.5 ps-2.5">
      <span
        className="grid h-[26px] w-[26px] flex-none place-items-center rounded-full text-white"
        // theme-lint-disable: the stop kinds share their colour with the map markers.
        style={{ background: serviceColor(poi.category) }}
        aria-hidden="true"
      >
        <KindIcon size={13} strokeWidth={2.1} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.78125rem] font-semibold text-m-ink">{poi.name}</span>
        <span className="mt-px block truncate font-geist text-[0.6875rem] tabular-nums text-m-muted">
          {[
            t('roadtrip.poi.offRoute', { distance: formatDistance(poi.offRouteKm, unit) }),
            t('roadtrip.refuel.spare', { distance: formatDistance(Math.round(poi.spareKm), unit) }),
          ].join(' · ')}
        </span>
      </span>
      {onAccept && (
        <button
          type="button"
          onClick={onAccept}
          aria-label={t(REFUEL_WORDS[electric ? 'electric' : 'fuel'].add, { name: poi.name })}
          className="grid h-[38px] w-[38px] flex-none place-items-center rounded-full bg-[color:var(--m-ic)] text-m-ink"
        >
          <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
        </button>
      )}
    </li>
  )
}

/** Where a day ended for the night, or picked back up. Information, not a control. */
export function RtAutoRow({ phase, time, chrome }: {
  phase: 'end' | 'resume'
  time: string | null
  chrome: RowChrome
}) {
  const { t } = chrome
  const Icon = phase === 'end' ? Moon : Sunrise
  return (
    <div className="my-1.5 flex min-h-[38px] items-center gap-2 rounded-[13px] bg-[color:var(--m-ic)] px-[11px] py-[7px]">
      <Icon size={14} strokeWidth={2} className="flex-none text-m-muted" aria-hidden="true" />
      <span className="text-[0.75rem] font-semibold text-m-muted">
        {phase === 'end' ? t('roadtrip.window.stop') : t('roadtrip.window.resume')}
      </span>
      {time && <span className="ms-auto text-[0.8125rem] font-semibold tabular-nums text-m-ink">{formatClockTime(time, chrome.is12h)}</span>}
    </div>
  )
}

/**
 * A night drive crossing into this card.
 *
 * The only place a stage shows stops that belong to another day. Without it the
 * traveller counts wrong at a night crossing, because the card opens with stops it
 * does not own.
 */
export function RtSpillRow({ fromDayNumber, departs, chrome, children }: {
  fromDayNumber: number
  departs: string | null
  chrome: RowChrome
  children?: ReactNode
}) {
  const { t } = chrome
  return (
    <div
      className="-mx-1 mb-2 mt-1 overflow-hidden rounded-[16px] border px-3 py-2.5"
      style={{
        borderColor: 'color-mix(in srgb, var(--m-st-info) 26%, transparent)',
        background: 'linear-gradient(180deg, color-mix(in srgb, var(--m-st-info) 11%, var(--m-card)) 0%, var(--m-card) 100%)',
      }}
    >
      <div className="flex items-center gap-[6px]">
        <Moon size={13} strokeWidth={2} style={{ color: 'var(--m-st-info)' }} aria-hidden="true" />
        <span className="font-geist text-[0.625rem] font-bold uppercase tracking-[.09em] text-m-muted">
          {t('roadtrip.spill.title', { number: fromDayNumber })}
        </span>
        {departs && (
          <span className="ms-auto text-[0.71875rem] font-semibold tabular-nums text-m-ink">
            {t('roadtrip.spill.departs', { time: formatClockTime(departs, chrome.is12h) })}
          </span>
        )}
      </div>
      {children && <div className="mt-1 px-[7px]">{children}</div>}
    </div>
  )
}
