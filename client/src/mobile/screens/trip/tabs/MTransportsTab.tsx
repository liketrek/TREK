import MReservationList from './MReservationList'
import { RES_ICONS } from '../../../../components/Planner/DayPlanSidebar.constants'
import { formatPriceText } from '../../../../utils/formatters'
import { useTranslation } from '../../../../i18n'
import type { Reservation } from '../../../../types'
import { CardActions, CardDeleteSheet, CardFiles, CardNotes, CardTitleButton, CardTypeMarker, CardWhenAndCode, RESERVATION_CARD_SURFACE } from './MReservationCardParts'
import { reservationHeaderTint } from './reservationHeaderTint'
import { Field, ReservationPluginSlots, RESERVATION_FIELD_LABEL, RESERVATION_FIELD_SURFACE, TravelerAvatars } from './tabChrome'
import { STATUS_COLOR, type MTabScreenProps } from './tabModel'
import { cardWhen, parseTransportMeta } from './transportsModel'
import { TRANSPORT_TYPE_COLOR } from '../../../../components/Planner/bookings/bookingsModel'
import { useReservationCard } from '../../../../components/Planner/bookings/useReservationCard'
import { orderedEndpoints, seatCells } from '../../../../utils/flightLegs'
import { filesFor } from '../../../../utils/reservationFiles'
import MFlightLiveStrip from '../MFlightLiveStrip'

export default function MTransportsTab({ planner, shell }: MTabScreenProps) {
  const allTransports = planner.reservations.filter(r => planner.TRANSPORT_TYPES.has(r.type))
  const canEdit = planner.can('day_edit', planner.trip)

  return (
    <MReservationList
      planner={planner}
      reservations={allTransports}
      kind="transport"
      renderRow={res => (
        <TransportCard
          key={res.id}
          res={res}
          planner={planner}
          shell={shell}
          canEdit={canEdit}
          compact={shell.transportsCompact}
        />
      )}
    />
  )
}

function TransportCard({ res, planner, shell, canEdit, compact }: {
  res: Reservation
  planner: MTabScreenProps['planner']
  shell: MTabScreenProps['shell']
  canEdit: boolean
  compact: boolean
}) {
  const { t, days } = planner
  const { locale } = useTranslation()
  const timeFormat = planner.settings.time_format || '24h'
  const card = useReservationCard(res, planner)

  const meta = parseTransportMeta(res)
  const TypeIcon = RES_ICONS[res.type as keyof typeof RES_ICONS] || RES_ICONS.other
  const typeColor = TRANSPORT_TYPE_COLOR[res.type] || '#6b7280'
  const isTransit = res.type === 'transit'
  const confirmed = res.status === 'confirmed'
  const dotColor = isTransit ? STATUS_COLOR.info : confirmed ? STATUS_COLOR.confirmed : STATUS_COLOR.pending

  const startDay = res.day_id != null ? days.find(d => d.id === res.day_id) : undefined
  const endDay = res.end_day_id != null ? days.find(d => d.id === res.end_day_id) : undefined
  const eps = orderedEndpoints(res)
  const hasEndpoints = eps.some(e => e.role === 'from') && eps.some(e => e.role === 'to')

  const metaCells: { label: string; value: string }[] = []
  if (meta.airline) metaCells.push({ label: t('reservations.meta.airline'), value: meta.airline })
  if (meta.flight_number) metaCells.push({ label: t('reservations.meta.flightNumber'), value: meta.flight_number })
  if (!hasEndpoints && meta.departure_airport) metaCells.push({ label: t('reservations.meta.from'), value: meta.departure_airport })
  if (!hasEndpoints && meta.arrival_airport) metaCells.push({ label: t('reservations.meta.to'), value: meta.arrival_airport })
  if (meta.train_number) metaCells.push({ label: t('reservations.meta.trainNumber'), value: meta.train_number })
  if (meta.platform) metaCells.push({ label: t('reservations.meta.platform'), value: meta.platform })
  metaCells.push(...seatCells(res, t('reservations.meta.seat'), meta.class ? ` · ${meta.class}` : ''))
  if (meta.price != null && meta.price !== '') {
    metaCells.push({ label: t('reservations.price'), value: formatPriceText(meta.price, meta.priceCurrency, planner.trip?.currency, locale) })
  }

  const files = filesFor(res, planner.files || [])

  const openDetail = () => shell.openSheet('transport', { reservationId: res.id })
  const toggleStatus = async () => {
    try {
      await planner.tripActions.toggleReservationStatus(planner.tripId, res.id)
    } catch {
      planner.toast.error(t('reservations.toast.updateError'))
    }
  }
  const editTransport = () => {
    planner.setEditingTransport(res)
    planner.setTransportModalDayId(res.day_id ?? null)
    planner.setShowTransportModal(true)
  }

  const { dayValue, dayDate, dayRange, timeValue } = cardWhen(res, startDay, endDay, t, locale, timeFormat)

  return (
    <div className={RESERVATION_CARD_SURFACE}>
      {/* Header */}
      <div className="flex items-center gap-[7px] border-b border-[color:var(--m-rowbr)] px-3 py-[10px]" style={{ background: reservationHeaderTint(dotColor) }}>
        <CardTypeMarker icon={TypeIcon} color={typeColor} />
        <CardTitleButton res={res} onOpen={openDetail} t={t} />
        {canEdit && (
          <CardActions
            title={res.title}
            onEdit={editTransport}
            onDelete={card.askDelete}
            statusAction={{
              label: `${t('reservations.bookingStatus')}: ${t(confirmed ? 'reservations.pending' : 'reservations.confirmed')}`,
              onClick: () => { void toggleStatus() },
            }}
            t={t}
          />
        )}
      </div>

      {/* A flight TREK follows live: its moment in one line, on the compact card too. */}
      {res.type === 'flight' && (
        <MFlightLiveStrip tripId={planner.tripId} reservationId={res.id} onOpen={openDetail} className={compact ? 'mx-3 my-2 w-[calc(100%-24px)]' : 'mx-3 mt-[9px] w-[calc(100%-24px)]'} />
      )}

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
            onOpen={openDetail}
            t={t}
          />

          <button type="button" onClick={openDetail} className="block w-full text-start">
            {eps.length >= 2 && (
              <div className="mt-2">
                <div className={RESERVATION_FIELD_LABEL}>{t('reservations.routeLabel')}</div>
                <div className={`${RESERVATION_FIELD_SURFACE} flex flex-wrap items-center justify-center gap-2 px-[10px] py-1.5 font-semibold text-m-ink`}>
                  {eps.map((ep, i) => (
                    <span key={i} className="inline-flex min-w-0 items-center gap-2">
                      {/* The vehicle heads for the next stop, so it turns round with the reading direction. */}
                      {i > 0 && <TypeIcon size={12} strokeWidth={2.2} className="flex-none rtl:-scale-x-100" style={{ color: typeColor }} />}
                      <span dir="auto" className="truncate">{ep.name}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {metaCells.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {metaCells.slice(0, 3).map((c, i) => (
                  <Field key={i} label={c.label} className="flex-[1_1_6.5rem]">{c.value}</Field>
                ))}
              </div>
            )}

            <TravelerAvatars travelers={res.travelers || []} label={t('reservations.travelers.label')} inset />

            <CardNotes notes={res.notes} label={t('reservations.notes')} />
          </button>

          <CardFiles files={files} card={card} t={t} />
        </div>
      )}
      {!compact && <ReservationPluginSlots tripId={planner.tripId} reservationId={res.id} />}

      <CardDeleteSheet title={res.title} card={card} t={t} />
    </div>
  )
}
