import { MapPin, Navigation } from 'lucide-react'
import { useState } from 'react'
import MReservationList from './MReservationList'
import { RES_ICONS } from '../../../../components/Planner/DayPlanSidebar.constants'
import { formatTime, formatPriceText } from '../../../../utils/formatters'
import { useTranslation } from '../../../../i18n'
import type { Reservation } from '../../../../types'
import { CardActions, CardDeleteSheet, CardFiles, CardNotes, CardTitleButton, CardTypeMarker, CardWhenAndCode, RESERVATION_CARD_SURFACE } from './MReservationCardParts'
import { reservationHeaderTint } from './reservationHeaderTint'
import { Field, ReservationPluginSlots, RESERVATION_FIELD_LABEL, RESERVATION_FIELD_SURFACE, TravelerAvatars } from './tabChrome'
import { STATUS_COLOR, type MTabScreenProps } from './tabModel'
import { cardWhen, parseTransportMeta, timeRange } from './transportsModel'
import { BOOKING_TYPE_COLOR, hotelStayTimes } from '../../../../components/Planner/bookings/bookingsModel'
import { useReservationCard } from '../../../../components/Planner/bookings/useReservationCard'
import { orderedEndpoints, seatCells } from '../../../../utils/flightLegs'
import { filesFor } from '../../../../utils/reservationFiles'
import { getNavigationTargets, openNavigationTarget } from '../../../../components/Planner/placeNavigation'
import MRouteAppsSheet from '../plan/MRouteAppsSheet'

export default function MBookingsTab({ planner, shell }: MTabScreenProps) {
  const allBookings = planner.reservations.filter(r => !planner.TRANSPORT_TYPES.has(r.type))
  const canEdit = planner.can('reservation_edit', planner.trip)

  return (
    <MReservationList
      planner={planner}
      reservations={allBookings}
      kind="bookings"
      renderRow={res => (
        <BookingCard
          key={res.id}
          res={res}
          planner={planner}
          canEdit={canEdit}
          compact={shell.bookingsCompact}
          onView={() => shell.openSheet('transport', { reservationId: res.id })}
        />
      )}
    />
  )
}

function BookingCard({ res, planner, canEdit, compact, onView }: {
  res: Reservation
  planner: MTabScreenProps['planner']
  canEdit: boolean
  /** A tap on the card: the booking's detail sheet, as a transport opens, and as on the desktop. */
  onView: () => void
  compact: boolean
}) {
  const { t, days } = planner
  const { locale } = useTranslation()
  const timeFormat = planner.settings.time_format || '24h'
  const card = useReservationCard(res, planner)

  const meta = parseTransportMeta(res)
  const TypeIcon = RES_ICONS[res.type as keyof typeof RES_ICONS] || RES_ICONS.other
  const typeColor = BOOKING_TYPE_COLOR[res.type] || '#6b7280'
  const confirmed = res.status === 'confirmed'
  const dotColor = confirmed ? STATUS_COLOR.confirmed : STATUS_COLOR.pending

  const isHotel = res.type === 'hotel'
  const startDay = isHotel && res.accommodation_start_day_id
    ? days.find(d => d.id === res.accommodation_start_day_id)
    : res.day_id != null ? days.find(d => d.id === res.day_id) : undefined
  const endDay = isHotel && res.accommodation_end_day_id
    ? days.find(d => d.id === res.accommodation_end_day_id)
    : res.end_day_id != null ? days.find(d => d.id === res.end_day_id) : undefined

  const eps = orderedEndpoints(res)
  const hasEndpoints = eps.some(e => e.role === 'from') && eps.some(e => e.role === 'to')

  const metaCells: { label: string; value: string }[] = []
  if (!hasEndpoints && meta.departure_airport) metaCells.push({ label: t('reservations.meta.from'), value: meta.departure_airport })
  if (!hasEndpoints && meta.arrival_airport) metaCells.push({ label: t('reservations.meta.to'), value: meta.arrival_airport })
  if (meta.platform) metaCells.push({ label: t('reservations.meta.platform'), value: meta.platform })
  metaCells.push(...seatCells(res, t('reservations.meta.seat'), meta.class ? ` · ${meta.class}` : ''))
  if (meta.price != null && meta.price !== '') {
    metaCells.push({ label: t('reservations.price'), value: formatPriceText(meta.price, meta.priceCurrency, planner.trip?.currency, locale) })
  }
  const stay = hotelStayTimes(res, meta)
  // A hotel's times are its check-in and check-out; they come first, so a price
  // or a seat cannot push them off the card.
  const stayCells: { label: string; value: string }[] = []
  if (stay.checkIn) {
    stayCells.push({
      label: t('reservations.meta.checkIn'),
      value: timeRange(stay.checkIn, stay.checkInEnd, locale, timeFormat),
    })
  }
  if (stay.checkOut) stayCells.push({ label: t('reservations.meta.checkOut'), value: formatTime(stay.checkOut, locale, timeFormat) })
  metaCells.unshift(...stayCells)

  const files = filesFor(res, planner.files || [])

  const openEdit = () => {
    if (!canEdit) return
    planner.setEditingReservation(res)
    planner.setShowReservationModal(true)
  }

  const { dayValue, dayDate, dayRange, timeValue } = cardWhen(res, startDay, endDay, t, locale, timeFormat)

  return (
    <div className={RESERVATION_CARD_SURFACE}>
      {/* Header */}
      <div className="flex items-center gap-[7px] border-b border-[color:var(--m-rowbr)] px-3 py-[10px]" style={{ background: reservationHeaderTint(dotColor) }}>
        <CardTypeMarker icon={TypeIcon} color={typeColor} />
        <CardTitleButton res={res} onOpen={onView} t={t} />
        {canEdit && <CardActions title={res.title} onEdit={openEdit} onDelete={card.askDelete} t={t} />}
      </div>

      {/* Body — split around the booking code so the reveal can be its own
          control instead of a click handler buried inside the card button. */}
      {!compact && (
        <div className="px-3 pb-3 pt-[9px]">
          <CardWhenAndCode
            dayValue={dayValue}
            dayDate={dayDate}
            dayRange={dayRange}
            timeValue={timeValue}
            code={res.confirmation_number}
            card={card}
            onOpen={onView}
            t={t}
          />

          <button type="button" onClick={onView} className="block w-full text-start">
            {metaCells.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {metaCells.slice(0, 3).map((c, i) => (
                  <Field key={i} label={c.label} className="flex-[1_1_6.5rem]">{c.value}</Field>
                ))}
              </div>
            )}

            <TravelerAvatars travelers={res.travelers || []} label={t('reservations.travelers.label')} inset />
          </button>

          <CardLocation location={res.location} />

          {res.notes?.trim() && (
            <button type="button" onClick={onView} className="block w-full text-start">
              <CardNotes notes={res.notes} label={t('reservations.notes')} />
            </button>
          )}

          <CardFiles files={files} card={card} t={t} />
        </div>
      )}
      {!compact && <ReservationPluginSlots tripId={planner.tripId} reservationId={res.id} />}

      <CardDeleteSheet title={res.title} card={card} t={t} />
    </div>
  )
}

/**
 * Where the booking is (the hotel, the rental desk): a tap opens directions to
 * it, as the address of a place does, in the traveller's map app or with the
 * same choice of apps.
 */
function CardLocation({ location }: { location: string | null | undefined }) {
  const { t } = useTranslation()
  const [menuOpen, setMenuOpen] = useState(false)
  const text = location?.trim()
  if (!text) return null
  const targets = getNavigationTargets({ name: text, address: text, lat: null, lng: null, google_place_id: null, google_ftid: null })
  const openDirections = () => {
    if (targets.length === 1) openNavigationTarget(targets[0])
    else if (targets.length > 1) setMenuOpen(true)
  }
  return (
    <div className="mt-2">
      <div className={RESERVATION_FIELD_LABEL}>{t('reservations.locationAddress')}</div>
      <button
        type="button"
        onClick={openDirections}
        disabled={targets.length === 0}
        aria-label={`${t('inspector.navigation')}: ${text}`}
        aria-haspopup={targets.length > 1 ? 'dialog' : undefined}
        aria-expanded={targets.length > 1 ? menuOpen : undefined}
        className={`${RESERVATION_FIELD_SURFACE} flex w-full items-center gap-[6px] px-[10px] py-1.5 text-start`}
      >
        <MapPin size={12} strokeWidth={2} className="flex-none text-m-muted" />
        <span dir="auto" className="min-w-0 flex-1 truncate font-semibold text-m-ink">{text}</span>
        {targets.length > 0 && <Navigation size={12} strokeWidth={2} aria-hidden="true" className="flex-none text-m-muted" />}
      </button>
      {menuOpen && (
        <MRouteAppsSheet open targets={targets} openTarget={openNavigationTarget}
          onClose={() => setMenuOpen(false)} title={t('inspector.openWith')} t={t} />
      )}
    </div>
  )
}
