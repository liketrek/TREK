import { useEffect, useState } from 'react'
import { Car, ChevronLeft, Fuel, Route, Settings2, Zap } from 'lucide-react'
import MSheet from '../../../components/MSheet'
import MToggle from '../../../components/MToggle'
import MMenuRow from '../../../components/MMenuRow'
import type { MTripSheetsProps } from '../MTripShell'
import { useTranslation } from '../../../../i18n'
import { useSettingsStore } from '../../../../store/settingsStore'
import { useRoadtripSettings } from '../../../../hooks/useRoadtripSettings'
import { useVehicleRange } from '../../../../components/Roadtrip/useVehicleRange'
import { useHotelBookends } from '../../../../components/Roadtrip/useHotelBookends'
import { blockMask } from '../../../../components/Roadtrip/RangeStrip'
import { dayWindow } from '../../../../components/Roadtrip/dayWindow'
import { formatDurationShort, parseAvoid } from '../../../../components/Roadtrip/roadtripModel'
import { valhallaAvailable } from '../../../../components/Map/valhallaRoute'
import { convertDistance, formatDistance, getDistanceUnitLabel } from '../../../../utils/units'
import { TileHeader } from '../sheets/MTripSheetUi'
import { useIsWide } from '../../../../hooks/sizeClass'
import MRtLimitsEditor from './MRtLimitsEditor'
import type { DistanceUnit } from '../../../../types'

/**
 * How many kilometres one block of the bar stands for.
 *
 * The same fifty as `RangeStrip`, whose `blockMask` cuts the bar here too. The mask comes
 * from that module so the two pictures cannot drift apart; the figure the note quotes is
 * the one thing it does not hand out, so it is stated once here.
 */
const BLOCK_KM = 50
const SUMMARY_ICON = 'grid size-8 shrink-0 place-items-center rounded-lg bg-m-ic text-m-muted'

/** One value of the driving limits, with the row rule above every row but the first. */
function LimitLine({ label, value, first }: {
  label: string
  value: string | null
  first: boolean
}) {
  return (
    <div className={`flex items-center justify-between gap-3 py-2 ${first ? '' : 'border-t border-[color:var(--m-rowbr)]'}`}>
      <span className="min-w-0 flex-1 text-caption text-m-muted">{label}</span>
      <span className="flex-none text-caption font-semibold tabular-nums text-m-ink">{value}</span>
    </div>
  )
}

/**
 * Driving figures sheet ('rtinfo'): the vehicle's range as the tank it leaves the factory
 * with, the limits every stage warning is measured against, and the controls for both.
 */
export default function MRtInfoSheet({ planner, shell }: MTripSheetsProps) {
  const { t } = useTranslation()
  const open = shell.sheet?.id === 'rtinfo'
  const tripId = planner.tripId
  const [editing, setEditing] = useState(false)
  useEffect(() => { if (!open) setEditing(false) }, [open])

  const unitSetting = useSettingsStore(s => s.settings.distance_unit)
  const unit: DistanceUnit = unitSetting === 'imperial' ? 'imperial' : 'metric'

  // The same range the stage plans with: the vehicle's own figures when they add up,
  // the typed one otherwise. Reading it through the shared hook is what keeps the sheet
  // from becoming a second opinion about the tank.
  const { vehicleKind, rangeKm } = useVehicleRange(tripId)
  const legMinutes = useRoadtripSettings(s => s.roadtrip_leg_minutes, tripId)
  const dayMinutes = useRoadtripSettings(s => s.roadtrip_day_minutes, tripId)
  const dayStart = useRoadtripSettings(s => s.roadtrip_day_start, tripId)
  const dayEnd = useRoadtripSettings(s => s.roadtrip_day_end, tripId)
  const fillPercent = useRoadtripSettings(s => s.roadtrip_fill_percent, tripId)
  const degradation = useRoadtripSettings(s => s.roadtrip_battery_degradation, tripId)
  const avoidRaw = useRoadtripSettings(s => s.roadtrip_avoid, tripId)
  const bookends = useHotelBookends(planner.saveRoadtripLimit, tripId)
  const large = useIsWide()

  const electric = vehicleKind === 'electric'
  const VehicleIcon = electric ? Zap : vehicleKind === 'combustion' ? Fuel : Car

  // Capped where the arithmetic caps it, so no picture can claim a battery is gone. The
  // range above the bar already has this taken off it, which is exactly why it gets said.
  const wear = electric ? Math.min(90, Math.max(0, degradation ?? 0)) : 0
  const fill = fillPercent && fillPercent > 0 && fillPercent < 100 ? fillPercent : 100

  // Split rather than formatted whole, so the unit can sit smaller beside the figure. The
  // rounding is formatDistance's own, because the stage header uses that and the two must
  // not disagree by a tenth.
  const shown = rangeKm ? Math.round(convertDistance(rangeKm, unit) * 10) / 10 : null
  const mask = blockMask(rangeKm)

  const notes = [
    shown !== null && fill < 100
      ? t('roadtrip.limit.afterFill', { percent: fill, distance: formatDistance((rangeKm ?? 0) * fill / 100, unit) })
      : null,
    mask ? t('roadtrip.limit.blockNote', { distance: formatDistance(BLOCK_KM, unit) }) : null,
    wear > 0 ? t('roadtrip.limit.wearNote', { percent: wear }) : null,
  ].filter((note): note is string => note !== null)

  const unitLabel = getDistanceUnitLabel(unit)
  const perLabel = t(electric ? 'roadtrip.limit.perCharge' : 'roadtrip.limit.perFill')
  const barLabel = shown === null
    ? t('roadtrip.limit.rangeEmpty')
    : `${shown} ${unitLabel} ${perLabel}`

  // Both times on one line, in the separator the desktop badge already uses. A dash
  // between two clock readings is the one place a phone line breaks in the wrong spot.
  const windowText = dayWindow(dayStart, dayEnd) ? `${dayStart} → ${dayEnd}` : null

  // No second routing engine, no avoidance: the stored classes would be a promise the
  // router cannot keep, so the row says the same "off" it would say with none set.
  const avoiding = parseAvoid(avoidRaw)
  const avoidText = valhallaAvailable() && avoiding.length > 0
    ? t('roadtrip.avoid.badge', { count: avoiding.length })
    : null

  const lines: { key: string; label: string; value: string | null }[] = [
    {
      key: 'leg',
      label: t('roadtrip.limit.legLabel'),
      value: legMinutes ? formatDurationShort(legMinutes * 60) : null,
    },
    {
      key: 'day',
      label: t('roadtrip.limit.dayLabel'),
      value: dayMinutes ? formatDurationShort(dayMinutes * 60) : null,
    },
    { key: 'window', label: t('roadtrip.window.title'), value: windowText },
    {
      key: 'fill',
      label: t('roadtrip.limit.fillLabel'),
      value: fill < 100 ? `${fill} %` : null,
      // "off" is the wrong word for a tank: not saying how far you fill it means you fill
      // it right up, which is what the arithmetic then does.
    },
    { key: 'avoid', label: t('roadtrip.avoid.section'), value: avoidText },
  ]

  const configured = lines.filter(line => line.value != null)
  const editor = (
    <MRtLimitsEditor
      tripId={tripId}
      readOnly={!planner.saveRoadtripLimit}
      onSave={(key, value) => void planner.saveRoadtripLimit?.(key, value)}
      onResetDayBoundaries={planner.resetDayBoundaries}
    />
  )

  return (
    <MSheet
      open={open}
      covered={!open}
      onClose={editing ? () => setEditing(false) : shell.closeSheet}
      variant="bottom"
      className="m-roadtrip-sheet"
      ariaLabel={editing ? t('roadtrip.limit.title') : t('mobileTrip.rtInfoTitle')}
    >
      <div className="flex-none px-[18px] pt-4">
        <TileHeader
          icon={editing ? (
            <button type="button" className="grid size-full place-items-center" aria-label={t('common.back')} onClick={() => setEditing(false)}>
              <ChevronLeft size={19} className="rtl:rotate-180" />
            </button>
          ) : <VehicleIcon size={19} strokeWidth={1.8} />}
          title={editing ? t('roadtrip.limit.title') : t('mobileTrip.rtInfoTitle')}
          onClose={shell.closeSheet}
          closeLabel={t('common.close')}
        />
      </div>

      <div className="m-scroll-fade mt-1 min-h-0 flex-1 overflow-y-auto px-[18px] pb-[18px] pt-2.5">
        {editing ? editor : (
          <>
            <div className="divide-y divide-m-rowbr overflow-hidden rounded-[14px] bg-m-ic">
              <section className="px-3">
                <div className="flex min-h-12 items-center gap-3 py-2">
                  <span className={SUMMARY_ICON} aria-hidden><VehicleIcon size={17} strokeWidth={2} /></span>
                  <span className="min-w-0 flex-1 text-body font-semibold">{t('roadtrip.limit.sectionVehicle')}</span>
                  {shown === null ? (
                    <span className="text-end text-caption text-m-muted">{t('roadtrip.limit.rangeEmpty')}</span>
                  ) : (
                    <span className="flex flex-wrap justify-end gap-x-1 text-caption tabular-nums text-m-muted">
                      <span>{shown}</span>
                      <span>{unitLabel}</span>
                      <span>{perLabel}</span>
                    </span>
                  )}
                </div>
                {shown !== null && (
                  <div className="pb-3 ps-11">
                    <div className="h-1.5 overflow-hidden rounded-full bg-[color:var(--m-trackoff)]" role="img" aria-label={barLabel}>
                      <div
                        className="flex h-full w-full"
                        style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
                        aria-hidden="true"
                      >
                        <div className="h-full bg-m-act" style={{ width: `${fill}%` }} />
                      </div>
                    </div>
                    {notes.length > 0 && (
                      <ul className="mt-2 space-y-0.5 text-caption text-m-muted">
                        {notes.map(note => <li key={note}>{note}</li>)}
                      </ul>
                    )}
                  </div>
                )}
              </section>

              {!large && (
                <section>
                  <MMenuRow icon={Settings2} label={t('roadtrip.limit.title')} onClick={() => setEditing(true)} />
                  {configured.length > 0 && (
                    <div className="border-t border-m-rowbr pe-3 ps-14">
                      {configured.map((line, index) => (
                        <LimitLine key={line.key} label={line.label} value={line.value} first={index === 0} />
                      ))}
                    </div>
                  )}
                </section>
              )}

              <section className="px-3">
                <div className="flex min-h-12 items-center gap-3 py-2">
                  <span className={SUMMARY_ICON} aria-hidden>
                    <Route size={17} strokeWidth={2} />
                  </span>
                  <span className="min-w-0 flex-1 text-body font-semibold leading-snug">{t('roadtrip.line.hotelBookendsShort')}</span>
                  <MToggle
                    checked={bookends.on}
                    onChange={() => bookends.toggle?.()}
                    ariaLabel={t('roadtrip.line.hotelBookends')}
                    disabled={!bookends.toggle}
                  />
                </div>
                {bookends.on && <p className="pb-2 ps-11 text-caption text-m-muted">{t('roadtrip.line.hotelBookendsHint')}</p>}
              </section>
            </div>
            {large && <div className="mt-4">{editor}</div>}
          </>
        )}
      </div>
    </MSheet>
  )
}
