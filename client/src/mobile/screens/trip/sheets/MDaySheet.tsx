import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, Check, Eraser, Hotel, MapPin, MoreHorizontal, Navigation, Pencil, Plus, RotateCcw, Route as RouteIcon, TramFront } from 'lucide-react'
import MSheet from '../../../components/MSheet'
import MIconBtn from '../../../components/MIconBtn'
import MContextMenu from '../../../components/MContextMenu'
import type { MTripSheetsProps } from '../MTripShell'
import { useTranslation } from '../../../../i18n'
import { useSettingsStore } from '../../../../store/settingsStore'
import { routeModeIcon, useRouteModeOptions } from '../../../../components/Planner/routeModes'
import { dayHeadingParts } from '../../../../utils/dayLabel'
import { stayDayTimes } from '../../../../components/Planner/stayDayTimes'
import { useDayNotes } from '../../../../hooks/useDayNotes'
import { useDayForecast, useDayRename } from '../../../../components/Planner/useDayDetail'
import { dayBookings, stayDayLabel, toDisplayTemp } from '../../../../components/Planner/dayDetailModel'
import { RES_ICONS, getNoteIcon } from '../../../../components/Planner/DayPlanSidebar.constants'
import { getDayBookendHotels, isDayInAccommodationRange } from '../../../../utils/dayOrder'
import { getTransportForDay, hasCarrierEndpointOnDay, isCarrierTransport, pinnedAwayIn, stopDayIds } from '../../../../utils/dayMerge'
import { splitReservationDateTime } from '../../../../utils/formatters'
import { canOptimizeDay, dayExportStops, optimizeDayOrder } from '../../../../components/Planner/dayRoute'
import { dayRouteTargets } from '../../../../components/Planner/dayRouteApps'
import { BlurredCode } from '../../../../components/shared/BookingCode'
import { splitNoteTime } from '../../../../utils/dayNoteTime'
import { weatherIconFor } from '../../../../components/Weather/weatherIcons'
import { dayWeatherAnchor } from '../../../../utils/dayWeather'
import type { Assignment, DayNote, Reservation } from '../../../../types'
import { ActionCircle, DETAIL_SECTION_TITLE, StatBox, TileHeader, displayTime } from './MTripSheetUi'
import { FormSheetBody } from './PlSheetChrome'
import MRouteAppsSheet from '../plan/MRouteAppsSheet'
import { openRouteTarget } from '../plan/openRouteTarget'
import MItineraryBookingCard, { ITINERARY_TIME_CHIP } from '../MItineraryBookingCard'

interface DaySheetPayload {
  dayId?: number
}

const ADD_DAY_ITEM = 'flex min-h-11 w-full items-center gap-2 rounded-[14px] bg-m-ic px-3 py-2 text-start text-control font-semibold text-m-ink'

/**
 * Day-detail sheet ('day', glass card): 16-day weather (Open-Meteo via the
 * weather service, climate fallback), the day's bookings and notes, the
 * accommodation block and the day actions (rename, route on/off + profile,
 * optimize, transit search, Google-Maps export).
 */
export default function MDaySheet({ planner, shell }: MTripSheetsProps) {
  const { t, locale } = useTranslation()
  const open = shell.sheet?.id === 'day'
  const payload = (shell.sheet?.payload ?? {}) as DaySheetPayload
  const dayId = payload.dayId ?? planner.selectedDayId

  const day = planner.days.find(d => d.id === dayId) ?? null
  const dayIndex = day ? planner.days.indexOf(day) : -1
  const canEditDays = planner.can('day_edit', planner.trip)
  const canEditReservations = planner.can('reservation_edit', planner.trip)
  const tripHasDates = Boolean(planner.trip?.start_date && planner.trip?.end_date)

  const routeProfileOptions = useRouteModeOptions()

  const isFahrenheit = useSettingsStore(s => s.settings.temperature_unit) === 'fahrenheit'
  const timeFormat = useSettingsStore(s => s.settings.time_format) || '24h'
  const blurCodes = useSettingsStore(s => s.settings.blur_booking_codes)
  const optimizeFromAccommodation = useSettingsStore(s => s.settings.optimize_from_accommodation)
  const preferredNavApp = useSettingsStore(s => s.settings.preferred_nav_app)
  const dateFirst = useSettingsStore(s => s.settings.day_date_first === true)
  const [detailMenu, setDetailMenu] = useState<{ dayId: number; kind: 'more' | 'maps' } | null>(null)

  const dayAssignments = useMemo<Assignment[]>(() => {
    if (!day) return []
    return [...(planner.assignments[String(day.id)] || [])].sort((a, b) => a.order_index - b.order_index)
  }, [day, planner.assignments])

  // Weather anchor, day-local only (#2167): the day's first located stop, else the
  // hotel you wake up in (unconditional bookend lookup, mirroring useMPlanTimeline).
  // Never a place from another day — on a roadtrip that silently showed another
  // city's weather with nothing naming the place.
  const { lat, lng, name: weatherPlaceName } = dayWeatherAnchor(
    dayAssignments,
    () => (day ? getDayBookendHotels(day, planner.days, planner.tripAccommodations).morning : undefined),
  )

  const { weather, loading: weatherLoading } = useDayForecast(
    open && !!day?.date && lat != null && lng != null, day?.date, lat, lng, planner.language,
  )

  // Inline rename — the day sheet owns the pencil on mobile (#1065 parity).
  const { editingTitle, setEditingTitle, titleDraft, setTitleDraft, titleInputRef, startRename, commitRename } = useDayRename(title => {
    if (day) planner.handleUpdateDayTitle(day.id, title)
  })
  useEffect(() => {
    if (!open) {
      setEditingTitle(false)
      setDetailMenu(null)
    }
  }, [open, setEditingTitle])

  const notes = useDayNotes(planner.tripId)
  const dayNotes: DayNote[] = day
    ? [...(notes.dayNotes[String(day.id)] || [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    : []

  const dayReservations = useMemo(() => {
    if (!day) return []
    return dayBookings(day.id, dayAssignments, planner.reservations, pinnedAwayIn(planner.assignments, planner.days))
  }, [day, planner.reservations, dayAssignments, planner.assignments, planner.days])

  const dayAccommodations = useMemo(() => {
    if (!day) return []
    return planner.tripAccommodations.filter(a =>
      isDayInAccommodationRange(day, a.start_day_id, a.end_day_id, planner.days),
    )
  }, [day, planner.tripAccommodations, planner.days])

  const routedStops = dayAssignments.filter(a => a.place?.lat != null && a.place?.lng != null)
  const bookends = day && optimizeFromAccommodation !== false
    ? getDayBookendHotels(day, planner.days, planner.tripAccommodations)
    : null
  const routable = routedStops.length >= 2 || (routedStops.length >= 1 && !!bookends?.morning)
  const routeActive = planner.routeShown && planner.selectedDayId === day?.id

  const toggleRoute = () => {
    if (!day) return
    if (planner.selectedDayId === day.id) {
      planner.setRouteShown(v => !v)
    } else {
      planner.handleSelectDay(day.id, true)
      if (!planner.routeShown) planner.setRouteShown(true)
    }
  }

  // A booking opens its detail sheet, as on the desktop; its pencil edits it there.
  const canOpenReservation = (r: Reservation) => planner.TRANSPORT_TYPES.has(r.type) ? canEditDays : canEditReservations
  const openReservation = (r: Reservation) => {
    if (canOpenReservation(r)) shell.openSheet('transport', { reservationId: r.id })
  }

  const planTransit = () => {
    if (!day) return
    planner.setTransportModalDayId(day.id)
    planner.setEditingTransport(null)
    planner.setTransitPrefill(null)
    planner.setTransportModalAutomated(true)
    planner.setShowTransportModal(true)
    shell.closeSheet()
  }

  // Same optimizer as the desktop day plan: timed places stay anchored, the
  // rest is rerouted (optionally hotel-bookended); handleReorder owns the undo.
  const optimizeDay = () => {
    if (!day || !canEditDays) return
    const result = optimizeDayOrder(
      day, planner.days, dayAssignments, planner.tripAccommodations, optimizeFromAccommodation !== false, dayCarrier.located,
    )
    if (!result) return
    planner.handleReorder(day.id, result.order.map(a => a.id))
    planner.toast.success(result.usedHotel
      ? t('dayplan.toast.routeOptimizedFromHotel')
      : t('dayplan.toast.routeOptimized'))
  }

  // Carrier evidence for the export bookends (#2157) — via the span-aware transport
  // filter the timeline uses, not dayReservations above, which matches on day_id
  // only and would miss an overnight carrier that merely arrives today.
  const dayCarrier = useMemo(() => {
    if (!day) return { located: false, booked: false }
    const transports = getTransportForDay({
      reservations: planner.reservations,
      dayId: day.id,
      dayAssignmentIds: dayAssignments.map(a => a.id),
      days: planner.days,
      stopDays: stopDayIds(planner.assignments),
    })
    return {
      located: transports.some(r => hasCarrierEndpointOnDay(r, day.id)),
      booked: transports.some(isCarrierTransport),
    }
  }, [day, planner.reservations, planner.days, dayAssignments, planner.assignments])

  const routeTargets = day ? dayRouteTargets(
    dayExportStops(day, planner.days, dayAssignments, planner.tripAccommodations, optimizeFromAccommodation !== false, dayCarrier),
    day.default_transport_mode ?? planner.routeProfile,
  ) : []
  const openMaps = () => {
    if (!day) return
    const preferred = routeTargets.find(target => target.id === preferredNavApp)
    if (preferred) openRouteTarget(preferred)
    else setDetailMenu({ dayId: day.id, kind: 'maps' })
  }

  const addAccommodation = () => {
    if (!day) return
    shell.openSheet('accommodation', { dayId: day.id })
  }

  // Tapping the stay opens the stay. It used to open the place the stay is
  // pinned to, which put check-in/check-out/confirmation out of reach entirely —
  // MAccommodationSheet has taken an accId all along, nothing ever passed one (#2001).
  const editAccommodation = (accId: number) => {
    if (!day) return
    shell.openSheet('accommodation', { dayId: day.id, accId })
  }
  const openAccommodationPlace = (placeId: number) => {
    shell.closeSheet()
    planner.handlePlaceClick(placeId)
  }

  const cTemp = (c: number) => toDisplayTemp(c, isFahrenheit)
  const formattedDate = day?.date
    ? new Date(`${day.date.slice(0, 10)}T00:00:00Z`).toLocaleDateString(locale, {
        weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
      })
    : null
  // A day_number of 0 is as unusable as a missing one — both fall back to the row position.
  const dayLabel = day?.title || t('planner.dayN', { n: day ? day.day_number || dayIndex + 1 : '?' })
  const heading = dayHeadingParts(dayLabel, formattedDate, dateFirst)
  // The input takes the size of the line it edits: the heading, or the line under the date.
  const titleInput = (lead: boolean) => (
    <input
      ref={titleInputRef}
      value={titleDraft}
      onChange={e => setTitleDraft(e.target.value)}
      onBlur={commitRename}
      onKeyDown={e => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') setEditingTitle(false) }}
      placeholder={t('planner.dayN', { n: dayIndex + 1 })}
      className={`w-full border-b-[1.5px] border-[color:var(--m-ink)] bg-transparent p-0 font-[inherit] outline-none trek-field-outline ${lead ? 'text-[1.0625rem] font-bold' : ''}`}
    />
  )
  const renamePencil = canEditDays && day && (
    <button
      type="button"
      onClick={() => startRename(day.title || '')}
      aria-label={t('mobileTrip.renameDay')}
      className="flex flex-none p-[3px] text-m-faint"
    >
      <Pencil size={12} strokeWidth={1.8} />
    </button>
  )
  const WeatherIcon = weatherIconFor(weather?.main)

  const stayBadge = (acc: (typeof dayAccommodations)[number]) => {
    const label = stayDayLabel(acc, day?.id, t)
    if (label && acc.start_day_id === day?.id) return { label, cls: 'border-[color:var(--m-st-confirmed)] text-[color:var(--m-st-confirmed)]' }
    if (label) return { label, cls: 'border-[color:var(--m-st-danger)] text-[color:var(--m-st-danger)]' }
    return { label: t('mobileTrip.stay'), cls: 'border-[color:var(--m-faint)] text-m-muted' }
  }

  const canAddRoadtripPlace = shell.trTab === 'roadtrip' && canEditDays && planner.can('place_edit', planner.trip)
  const menuOpen = open && detailMenu !== null && detailMenu.dayId === day?.id
  const moreActions = day ? [
    ...(routable ? routeProfileOptions.map(profile => {
      const active = planner.routeProfile === profile.key
      const Icon = active ? Check : routeModeIcon(profile.key)
      return { key: profile.key, label: profile.label, icon: <Icon size={16} />, pressed: active, onClick: () => planner.setRouteProfile(profile.key) }
    }) : []),
    ...(canEditDays && canOptimizeDay(dayAssignments) ? [{
      key: 'optimize', label: t('dayplan.optimize'), icon: <RotateCcw size={16} />, onClick: optimizeDay,
    }] : []),
    ...(canEditDays && tripHasDates ? [{
      key: 'transit', label: t('transit.title'), icon: <TramFront size={16} />, onClick: planTransit,
    }] : []),
    ...(canEditDays && dayAssignments.length > 0 ? [{
      key: 'delete', label: t('dayplan.clearDay'), icon: <Eraser size={16} />, onClick: () => planner.handleClearDay(day.id),
    }] : []),
  ] : []

  return (
    <>
    <MSheet open={open && !!day} onClose={shell.closeSheet} variant="card" form covered={menuOpen} ariaLabel={dayLabel}>
      {day && (
        <>
          <div className="m-fs-head flex-none px-[18px] pb-2 pt-4">
            {/* The pencil and the input go with the name: under the date when it leads (#2921). */}
            <TileHeader
              icon={<CalendarDays size={19} strokeWidth={1.8} />}
              title={editingTitle && heading.nameFirst ? (
                titleInput(true)
              ) : (
                <>
                  <span className="truncate">{heading.primary}</span>
                  {heading.nameFirst && renamePencil}
                </>
              )}
              sub={!heading.nameFirst && heading.secondary ? (
                editingTitle ? titleInput(false) : (
                  <span className="flex min-w-0 items-center gap-1">
                    <span className="truncate">{heading.secondary}</span>
                    {renamePencil}
                  </span>
                )
              ) : heading.secondary}
              onClose={shell.closeSheet}
              closeLabel={t('common.close')}
            />
          </div>

          <FormSheetBody>
            {day.date && lat != null && lng != null && (
              <div className="rounded-[14px] bg-m-ic px-3 py-2.5">
                {weatherLoading ? (
                  <div className="flex min-h-10 items-center gap-3">
                    <div className="size-8 animate-pulse rounded-xl bg-m-ic" />
                    <div className="h-6 w-24 animate-pulse rounded-lg bg-m-ic" />
                  </div>
                ) : weather ? (
                  <>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex shrink-0 items-center gap-2">
                        <WeatherIcon size={23} strokeWidth={1.7} className="text-m-muted" aria-hidden />
                        <span className="whitespace-nowrap text-title font-bold leading-none tabular-nums">
                          {weather.type === 'climate' ? 'Ø ' : ''}{cTemp(weather.temp)}°
                        </span>
                      </div>
                      <div className="flex min-w-0 flex-wrap items-baseline justify-end gap-x-1.5 text-end text-caption text-m-muted">
                        <span className="font-semibold capitalize text-m-ink">{weather.description}</span>
                        {weather.temp_max != null && weather.temp_min != null && (
                          <span className="whitespace-nowrap tabular-nums">{cTemp(weather.temp_max)}° / {cTemp(weather.temp_min)}°</span>
                        )}
                      </div>
                    </div>
                    {weatherPlaceName && (
                      <p className="mt-1.5 text-caption leading-snug text-m-muted">
                        {weather.type === 'climate' ? weatherPlaceName : t('day.weatherFor', { name: weatherPlaceName })}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-caption text-m-muted">{t('day.noWeather')}</p>
                )}
              </div>
            )}

            {/* ── Bookings of the day ── */}
            {dayReservations.length > 0 && (
              <>
                <h3 className={`mb-2 mt-4 ${DETAIL_SECTION_TITLE}`}>{t('day.reservations')}</h3>
                <div className="flex flex-col gap-[6px]">
                  {dayReservations.map(r => {
                    const ResIcon = RES_ICONS[r.type as keyof typeof RES_ICONS] || RES_ICONS.other
                    const { time: startTime } = splitReservationDateTime(r.reservation_time)
                    const { time: endTime } = splitReservationDateTime(r.reservation_end_time)
                    const time = [startTime, endTime].filter(Boolean).map(value => displayTime(value, locale, timeFormat)).join(' – ')
                    const booking = <MItineraryBookingCard type={r.type} icon={ResIcon} title={r.title} time={time} />
                    const rowClass = 'flex min-h-11 w-full items-center gap-2.5 text-start'
                    return canOpenReservation(r) ? (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => openReservation(r)}
                        className={rowClass}
                      >
                        {booking}
                      </button>
                    ) : (
                      <div key={r.id} className={rowClass}>{booking}</div>
                    )
                  })}
                </div>
              </>
            )}

            {/* ── Day notes ── */}
            {(dayNotes.length > 0 || canEditDays) && (
              <>
                <div className="mb-2 mt-4 flex items-center justify-between gap-2">
                  <h3 className={DETAIL_SECTION_TITLE}>{t('mobileTrip.notes')}</h3>
                  {canEditDays && dayNotes.length > 0 && (
                    <MIconBtn
                      variant="neutral"
                      size={34}
                      onClick={() => shell.openSheet('note', { dayId: day.id })}
                      ariaLabel={t('dayplan.addNote')}
                    >
                      <Plus size={16} strokeWidth={2} aria-hidden />
                    </MIconBtn>
                  )}
                </div>
                {canEditDays && dayNotes.length === 0 && (
                  <button type="button" onClick={() => shell.openSheet('note', { dayId: day.id })} className={ADD_DAY_ITEM}>
                    <Plus size={16} strokeWidth={2} className="shrink-0 text-m-muted" aria-hidden />
                    {t('dayplan.addNote')}
                  </button>
                )}
                {dayNotes.length > 0 && (
                  <div className="flex flex-col gap-[6px]">
                    {dayNotes.map(note => {
                      const NoteIcon = getNoteIcon(note.icon)
                      // The time column is a free detail line; only a leading
                      // HH:MM renders as an actual time (desktop semantics).
                      const { time: noteTime, detail } = splitNoteTime(note.time)
                      return (
                        <button
                          key={note.id}
                          type="button"
                          disabled={!canEditDays}
                          onClick={() => shell.openSheet('note', { dayId: day.id, note })}
                          className="flex min-h-11 w-full items-center gap-2.5 rounded-[14px] bg-m-ic px-3 py-2 text-start"
                        >
                          <NoteIcon size={15} strokeWidth={1.8} className="flex-none text-m-muted" />
                          <span className="min-w-0 flex-1">
                            <span className="line-clamp-2 block text-control font-semibold">{note.text}</span>
                            {detail && (
                              <span className="block truncate text-caption text-m-muted">{detail}</span>
                            )}
                          </span>
                          {noteTime && (
                            <span className={`${ITINERARY_TIME_CHIP} tabular-nums`}>
                              {displayTime(noteTime, locale, timeFormat)}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                )}
              </>
            )}

            {/* ── Accommodation ── */}
            {(dayAccommodations.length > 0 || canEditDays) && (
              <h3 className={`mb-2 mt-4 ${DETAIL_SECTION_TITLE}`}>{t('day.accommodation')}</h3>
            )}
            {dayAccommodations.length > 0 && (
              <div className="flex flex-col gap-2">
                {dayAccommodations.map(acc => {
                  const badge = stayBadge(acc)
                  const times = stayDayTimes(acc, day.id)
                  // The desk time carries the arrival or departure colour itself (#2393),
                  // so the head keeps its room for the name and drops the badge.
                  const badgeAtTime = times.checkIn || times.checkOut
                  const linked = planner.reservations.find(r => String(r.accommodation_id ?? '') === String(acc.id))
                  return (
                    <div key={acc.id} className="rounded-[14px] bg-m-ic px-3 py-[11px]">
                      <div className="flex items-center gap-[10px]">
                        <button
                          type="button"
                          onClick={() => {
                            if (canEditDays) editAccommodation(acc.id)
                            else if (acc.place_id) openAccommodationPlace(acc.place_id)
                          }}
                          className="flex min-w-0 flex-1 items-center gap-[10px] text-start"
                        >
                        {acc.place_image ? (
                          <div
                            className="h-10 w-10 flex-none rounded-[12px] bg-cover bg-center"
                            style={{ backgroundImage: `url('${acc.place_image}')` }}
                          />
                        ) : (
                          <div className="flex h-10 w-10 flex-none items-center justify-center rounded-[12px] bg-[color:var(--m-ic)]">
                            <Hotel size={17} strokeWidth={1.8} className="text-m-muted" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div dir="auto" className="truncate text-[0.875rem] font-semibold">{acc.place_name}</div>
                          {acc.place_address && (
                            <div dir="auto" className="truncate font-geist text-[0.65625rem] text-m-muted">{acc.place_address}</div>
                          )}
                        </div>
                        </button>
                        {!badgeAtTime && (
                          <span className={`flex-none rounded-full border px-[7px] py-[2px] text-[0.5625rem] font-bold uppercase tracking-[.05em] ${badge.cls}`}>
                            {badge.label}
                          </span>
                        )}
                        {canEditDays && acc.place_id != null && (
                          <button
                            type="button"
                            onClick={() => openAccommodationPlace(acc.place_id as number)}
                            aria-label={t('mobileTrip.viewDetails')}
                            className="flex flex-none p-[3px] text-m-faint"
                          >
                            <MapPin size={13} strokeWidth={1.8} />
                          </button>
                        )}
                      </div>
                      {(badgeAtTime || acc.confirmation) && (
                        <div className="mt-[10px] flex gap-[6px]">
                          {times.checkIn && acc.check_in && (
                            <StatBox
                              value={`${displayTime(acc.check_in, locale, timeFormat)}${acc.check_in_end ? ` – ${displayTime(acc.check_in_end, locale, timeFormat)}` : ''}`}
                              label={t('day.checkIn')}
                              labelTone="confirmed"
                            />
                          )}
                          {times.checkOut && acc.check_out && (
                            <StatBox value={displayTime(acc.check_out, locale, timeFormat)} label={t('day.checkOut')} labelTone="danger" />
                          )}
                          {acc.confirmation && (
                            <StatBox value={acc.confirmation} label={t('day.confirmation')} blurred={blurCodes} />
                          )}
                        </div>
                      )}
                      {linked && (
                        // The day's booking list filters hotels out, so this strip is
                        // the only place the stay's booking shows up — it may as well open it.
                        <button
                          type="button"
                          onClick={() => openReservation(linked)}
                          className="mt-2 flex w-full items-center gap-2 text-start"
                        >
                          <span
                            className="h-2 w-2 flex-none rounded-full"
                            style={{ background: linked.status === 'confirmed' ? 'var(--m-st-confirmed)' : 'var(--m-st-pending)' }}
                          />
                          <span className="min-w-0 flex-1 truncate font-geist text-[0.6875rem] text-m-muted">
                            {linked.status === 'confirmed' ? t('reservations.confirmed') : t('reservations.pending')}
                            {/* The strip is a button already, so the code gets the plain blur, not a toggle. */}
                            {linked.confirmation_number ? <> · <BlurredCode interactive={false}>{`#${linked.confirmation_number}`}</BlurredCode></> : ''}
                          </span>
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
            {canEditDays && (
              <button
                type="button"
                onClick={addAccommodation}
                className={`${ADD_DAY_ITEM} ${dayAccommodations.length > 0 ? 'mt-2' : ''}`}
              >
                <Plus size={16} strokeWidth={2} className="shrink-0" aria-hidden />
                {t('day.addAccommodation')}
              </button>
            )}
          </FormSheetBody>
          {(routable || routeTargets.length > 0 || canAddRoadtripPlace || moreActions.length > 0) && (
            <div className="m-inspector-actions flex flex-none items-center gap-2 border-t border-m-rowbr px-[18px] pb-3 pt-2.5">
              {routeTargets.length > 0 && (
                <button
                  type="button"
                  onClick={openMaps}
                  className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-m-act px-3 py-1.5 text-body font-semibold text-m-actfg"
                >
                  <Navigation size={16} strokeWidth={2} className="shrink-0" aria-hidden />
                  <span className="min-w-0 break-words">{t('mobileTrip.maps')}</span>
                </button>
              )}
              {canAddRoadtripPlace && (
                <MIconBtn variant="neutral" size={44} ariaLabel={t('dayplan.addPlaceHere')} onClick={() => {
                  shell.closeSheet()
                  planner.openNewPlaceForDay(day.id)
                }}>
                  <Plus size={18} strokeWidth={2} aria-hidden />
                </MIconBtn>
              )}
              {routable && (
                <ActionCircle onClick={toggleRoute} label={t('dayplan.route')} pressed={routeActive} className="!size-11">
                  <RouteIcon size={16} strokeWidth={2} aria-hidden />
                </ActionCircle>
              )}
              {moreActions.length > 0 && (
                <MIconBtn
                  variant="neutral"
                  size={44}
                  className="ms-auto"
                  ariaLabel={t('mobileNav.more')}
                  ariaHaspopup="dialog"
                  onClick={() => setDetailMenu({ dayId: day.id, kind: 'more' })}
                >
                  <MoreHorizontal size={18} strokeWidth={2} aria-hidden />
                </MIconBtn>
              )}
            </div>
          )}
        </>
      )}
    </MSheet>
    <MContextMenu open={menuOpen && detailMenu?.kind === 'more'} title={t('mobileNav.more')} actions={moreActions} onClose={() => setDetailMenu(null)} />
    <MRouteAppsSheet open={menuOpen && detailMenu?.kind === 'maps'} onClose={() => setDetailMenu(null)} targets={routeTargets} t={t} />
    </>
  )
}
