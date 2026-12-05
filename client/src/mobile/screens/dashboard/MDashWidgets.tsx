import type React from 'react'
import { useNavigate } from 'react-router'
import {
  ArrowRight, ArrowRightLeft, Banknote, Bookmark, Calendar, ChevronRight,
  Clock, Hotel, LogIn, LogOut, MapPin, Plane, Plus, RefreshCw, Ticket, Utensils, X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useTranslation } from '../../../i18n'
import { useSettingsStore } from '../../../store/settingsStore'
import { useAddonStore } from '../../../store/addonStore'
import { entityGradient } from '../../../utils/gradients'
import { useCurrencyConverter } from '../../../components/Dashboard/useCurrencyConverter'
import { useCollectionLists } from '../../../components/Dashboard/useCollectionLists'
import { shortZone, useDashboardTimezones, zoneOptionLabel } from '../../../components/Dashboard/useDashboardTimezones'
import { typeInfo } from '../../../components/Planner/bookings/bookingsModel'
import { formatTime, splitReservationDateTime } from '../../../utils/formatters'
import { compareCodeUnits, normalizeAppearance, MOBILE_DASH_TOKENS, type MobileDashToken } from '@trek/shared'
import { MOMENT_LABEL, upcomingKey, type UpcomingReservation } from '../../../pages/dashboard/dashboardModel'
import { PLACES_ROOT, placesPath } from '../../../utils/placesRoutes'
import MIconBtn from '../../components/MIconBtn'
import MCurrencyPicker from '../trip/sheets/MCurrencyPicker'
import { FIELD_CLS, SELECT_FIELD_CLS } from '../trip/sheets/PlSheetChrome'

const RES_ICON: Record<string, LucideIcon> = {
  flight: Plane, hotel: Hotel, restaurant: Utensils, checkin: LogIn, checkout: LogOut,
}

/**
 * Inline dashboard widget panels (currency, collections, timezones, upcoming
 * reservations) for the mobile dashboard. The blocks are rendered individually
 * by MDashboard so they can be interleaved with the trip list in a user-chosen
 * order; this module owns the widget bodies plus the order/visibility helpers.
 * Visibility follows the per-device appearance widget config; collections is
 * additionally gated by the admin addon.
 */

/** Reconcile a stored mobile-dashboard order: keep known tokens in order, drop
 *  unknown/duplicate ones, and append any missing tokens in their built-in spot. */
export function resolveMobileDashOrder(stored: string[] | undefined): MobileDashToken[] {
  const valid = new Set<string>(MOBILE_DASH_TOKENS)
  const seen = new Set<string>()
  const out: MobileDashToken[] = []
  for (const tok of stored ?? []) {
    if (valid.has(tok) && !seen.has(tok)) { seen.add(tok); out.push(tok as MobileDashToken) }
  }
  for (const tok of MOBILE_DASH_TOKENS) if (!seen.has(tok)) out.push(tok)
  return out
}

/** The resolved mobile-dashboard block order from the appearance blob. */
export function useMobileDashOrder(): MobileDashToken[] {
  const appearance = useSettingsStore(s => s.settings.appearance)
  return resolveMobileDashOrder(normalizeAppearance(appearance).dashboard.mobileOrder)
}

/** Which blocks are currently visible — trips always; widgets per flag (+ addon). */
export function useMobileDashVisibility(): Record<MobileDashToken, boolean> {
  const appearance = useSettingsStore(s => s.settings.appearance)
  const isAddonEnabled = useAddonStore(s => s.isEnabled)
  const w = normalizeAppearance(appearance).dashboard.mobile
  return {
    trips: true,
    currency: w.currency,
    collections: isAddonEnabled('collections') && w.collections,
    timezones: w.timezones,
    upcomingReservations: w.upcomingReservations,
  }
}

/** Render a single mobile dashboard widget block by token (null for 'trips'). */
export function MobileDashWidget({ id, upcoming }: { id: MobileDashToken; upcoming: UpcomingReservation[] }): React.ReactElement | null {
  switch (id) {
    case 'currency': return <MCurrencyWidget />
    case 'collections': return <MCollectionsWidget />
    case 'timezones': return <MTimezonesWidget />
    case 'upcomingReservations': return <MUpcomingWidget items={upcoming} />
    default: return null
  }
}

const GROUP = 'divide-y divide-m-rowbr rounded-[14px] bg-m-ic px-3'
const ROW = 'flex min-h-[54px] w-full items-center gap-2.5 py-2'
const CAPTION = 'text-caption leading-snug text-m-muted'
const BADGE = 'rounded-full bg-m-sheetop px-2 py-1 text-caption font-medium tabular-nums text-m-ink'
const CURRENCY_FIELD = `${SELECT_FIELD_CLS} !w-auto shrink-0 gap-1.5`

function WidgetPanel({ icon: Icon, title, action, children }: {
  icon: LucideIcon
  title: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="mt-3 rounded-[20px] border border-m-rowbr bg-m-sheetop px-3.5 pb-3.5 pt-3">
      <div className="mb-2.5 flex min-h-11 items-center gap-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-m-ic text-m-muted">
          <Icon size={17} strokeWidth={2} aria-hidden />
        </span>
        <h3 className="min-w-0 flex-1 text-body font-semibold leading-tight">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  )
}

function MCurrencyWidget() {
  const { t, locale } = useTranslation()
  const { from, to, setFrom, setTo, amount, setAmount, currencies, rate, converted, swap, fetchRates, pairPending, ratePending } = useCurrencyConverter()
  const ratePendingLabel = pairPending || ratePending
  const currencyNames = new Intl.DisplayNames(locale, { type: 'currency', fallback: 'none' })
  const options = [...new Set([from, to, ...currencies])].sort(compareCodeUnits).map(value => {
    const name = /^[A-Z]{3}$/.test(value) ? currencyNames.of(value) : undefined
    return { value, label: name && name !== value ? `${value} · ${name}` : value }
  })
  const toAmount = converted == null ? '—' : new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false,
  }).format(converted)

  return (
    <WidgetPanel
      icon={Banknote}
      title={t('dashboard.currency')}
      action={
        <div className="flex shrink-0 items-center gap-1.5">
          <MIconBtn variant="neutral" size={40} ariaLabel={t('dashboard.aria.swapCurrencies')} onClick={swap}>
            <ArrowRightLeft size={16} aria-hidden />
          </MIconBtn>
          <MIconBtn variant="neutral" size={40} ariaLabel={t('dashboard.aria.refreshRates')} onClick={fetchRates}>
            <RefreshCw size={16} aria-hidden />
          </MIconBtn>
        </div>
      }
    >
      <div className={GROUP}>
        <div className={ROW}>
          <span className={`min-w-0 basis-1/5 shrink-0 break-words ${CAPTION}`}>{t('dashboard.fx.from')}</span>
          <input value={amount} onChange={e => setAmount(e.target.value)} inputMode="decimal" dir="ltr"
            aria-label={t('dashboard.fx.from')}
            className="min-w-0 flex-1 rounded-lg border-0 bg-m-sheetop px-2.5 py-1.5 text-subtitle font-semibold tabular-nums text-m-ink outline-none focus-visible:ring-1 focus-visible:ring-m-act" />
          <MCurrencyPicker value={from} options={options} onChange={setFrom} title={t('dashboard.currency')}
            label={`${t('dashboard.fx.from')}: ${from}`} className={CURRENCY_FIELD} />
        </div>
        <div className={ROW}>
          <span className={`min-w-0 basis-1/5 shrink-0 break-words ${CAPTION}`}>{t('dashboard.fx.to')}</span>
          <output dir="ltr" title={toAmount} className="min-w-0 flex-1 truncate px-2.5 text-subtitle font-semibold tabular-nums">
            {toAmount}
          </output>
          <MCurrencyPicker value={to} options={options} onChange={setTo} title={t('dashboard.currency')}
            label={`${t('dashboard.fx.to')}: ${to}`} className={CURRENCY_FIELD} />
        </div>
      </div>
      <p className={`mt-2 ${CAPTION}`}>
        {rate != null ? <bdi>{`1 ${from} = ${rate.toFixed(4)} ${to}`}</bdi>
          : t(ratePendingLabel ? 'common.loading' : 'dashboard.fx.unavailable')}
      </p>
    </WidgetPanel>
  )
}

function MCollectionsWidget() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { lists, loading } = useCollectionLists()

  return (
    <WidgetPanel icon={Bookmark} title={t('collections.widget.title')} action={
      <MIconBtn variant="neutral" size={40} ariaLabel={t('collections.widget.title')} onClick={() => navigate(PLACES_ROOT)}>
        <ArrowRight size={16} className="rtl:rotate-180" aria-hidden />
      </MIconBtn>
    }>
      {lists.length === 0 ? (
        <p className={`${GROUP} py-3 ${CAPTION}`}>{t(loading ? 'common.loading' : 'collections.widget.empty')}</p>
      ) : (
        <div className="space-y-2">
          {lists.slice(0, 4).map(list => (
            <button type="button" key={list.id} onClick={() => navigate(placesPath(list.id))}
              className="flex min-h-[50px] w-full items-center gap-2 rounded-[14px] px-3 py-2 text-start"
              style={{ background: list.color || entityGradient(list.id), color: 'white' }}>
              <span dir="auto" className="min-w-0 flex-1 truncate text-body font-bold">{list.name}</span>
              <span aria-label={t('collections.widget.savedCount', { count: list.place_count ?? 0 })}
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[color:color-mix(in_srgb,currentColor_25%,transparent)] px-2 py-1 text-caption font-semibold tabular-nums">
                <MapPin size={13} aria-hidden />
                {list.place_count ?? 0}
              </span>
            </button>
          ))}
        </div>
      )}
    </WidgetPanel>
  )
}

function MTimezonesWidget() {
  const { t, locale } = useTranslation()
  const { zones, adding, setAdding, allZones, addZone, removeZone, timeIn, offsetLabel } = useDashboardTimezones(locale)

  return (
    <WidgetPanel icon={Clock} title={t('dashboard.timezone')} action={
      <MIconBtn variant="neutral" size={40} ariaLabel={t(adding ? 'common.close' : 'dashboard.aria.addTimezone')}
        ariaExpanded={adding} onClick={() => setAdding(a => !a)}>
        {adding ? <X size={17} aria-hidden /> : <Plus size={17} aria-hidden />}
      </MIconBtn>
    }>
      {adding && (
        <select value="" onChange={e => addZone(e.target.value)} aria-label={t('dashboard.aria.addTimezone')}
          className={`${FIELD_CLS} mb-2`}>
          <option value="" disabled>{t('dashboard.tz.searchPlaceholder')}</option>
          {allZones.filter(z => !zones.includes(z)).map(z => (
            <option key={z} value={z}>{zoneOptionLabel(z)}</option>
          ))}
        </select>
      )}
      <div className={GROUP}>
        {zones.map(tz => (
          <div key={tz} className={ROW}>
            <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-m-sheetop text-caption font-semibold text-m-muted" aria-hidden>
              {shortZone(tz)[0]?.toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <div dir="auto" className="truncate text-control font-semibold">{shortZone(tz)}</div>
              <div dir="auto" className={CAPTION}>{offsetLabel(tz)}</div>
            </div>
            <bdi className="shrink-0 text-subtitle font-semibold tabular-nums">{timeIn(tz)}</bdi>
            {adding && (
              <MIconBtn variant="glass" size={40} ariaLabel={t('dashboard.aria.removeTimezone', { city: shortZone(tz) })}
                onClick={() => removeZone(tz)}>
                <X size={16} aria-hidden />
              </MIconBtn>
            )}
          </div>
        ))}
        {zones.length === 0 && <p className={`py-3 ${CAPTION}`}>{t('dashboard.tz.empty')}</p>}
      </div>
    </WidgetPanel>
  )
}

function MUpcomingWidget({ items }: { items: UpcomingReservation[] }) {
  const { t, locale } = useTranslation()
  const navigate = useNavigate()
  const timeFormat = useSettingsStore(s => s.settings.time_format)

  const openReservation = (tripId: number) => {
    sessionStorage.setItem(`trip-tab-${tripId}`, 'buchungen')
    navigate(`/trips/${tripId}`)
  }

  return (
    <WidgetPanel icon={Calendar} title={t('dashboard.upcoming.title')}>
      <div className={GROUP}>
        {items.length === 0 && <p className={`py-3 ${CAPTION}`}>{t('dashboard.upcoming.empty')}</p>}
        {items.map(r => {
          const parsed = splitReservationDateTime(r.reservation_time)
          const datePart = parsed.date || r.day_date
          const date = datePart ? new Date(datePart + 'T00:00:00Z') : null
          const day = date && !Number.isNaN(date.getTime())
            ? date.toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' })
            : null
          const time = parsed.time ? formatTime(parsed.time, locale, timeFormat) : null
          const subtitle = MOMENT_LABEL[r.type] ? t(MOMENT_LABEL[r.type]) : (r.location || r.place_name || r.trip_title)
          const Icon = RES_ICON[r.type] || Ticket
          const { color } = typeInfo(r.type)
          return (
            <button key={upcomingKey(r)} type="button" onClick={() => openReservation(r.trip_id)} className={`${ROW} text-start`}>
              <span className="relative grid size-8 shrink-0 place-items-center rounded-[10px]"
                style={{ backgroundColor: `color-mix(in srgb, ${color} 20%, var(--m-sheetop))`,
                  color: `color-mix(in srgb, ${color} 60%, var(--m-ink))` }}>
                <Icon size={16} aria-hidden />
                {r.status === 'pending' && (
                  <span role="img" aria-label={t('reservations.pending')} className="absolute -end-1 -top-1 size-2.5 rounded-full border border-m-sheetop bg-[color:var(--m-st-pending)]" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span dir="auto" className="block truncate text-control font-semibold">{r.title}</span>
                {subtitle && <span dir="auto" className={`block truncate ${CAPTION}`}>{subtitle}</span>}
              </span>
              {(day || time) && (
                <span className="flex shrink-0 flex-col items-end gap-0.5">
                  {time && <span className={BADGE}>{time}</span>}
                  {day && <span className={CAPTION}>{day}</span>}
                </span>
              )}
              <ChevronRight size={15} className="shrink-0 text-m-muted rtl:rotate-180" aria-hidden />
            </button>
          )
        })}
      </div>
    </WidgetPanel>
  )
}
