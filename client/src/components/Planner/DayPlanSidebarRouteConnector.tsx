import { Hotel } from 'lucide-react'
import type { RouteSegment } from '../../types'
import { fs } from '../shared/DialogShell'
import { routeModeIcon } from './routeModes'
import { RIM } from '../Map/dayLineStyle'
import { useLegFocus } from '../Map/useLegFocus'
import { tintOf } from './planParts'

/**
 * The leg's figures as one quiet pill: mode, time, distance and a router note, side by side.
 * While the map draws the leg in a colour of its own, the pill wears it too.
 */
function LegPill({ seg, profile, focused, color }: { seg: RouteSegment; profile: string; focused: boolean; color: string | null }) {
  // The leg's own mode (#1281) wins over the day-wide fallback for icon + text.
  const effProfile = seg.mode ?? profile
  const driving = effProfile !== 'walking'
  const Icon = routeModeIcon(effProfile)
  const tint = color && { backgroundColor: tintOf(color, 14), ...(focused ? { boxShadow: `0 0 0 1.5px ${color}` } : {}) }
  return (
    <span
      data-focused={focused || undefined}
      className={`inline-flex flex-none items-center gap-1.5 whitespace-nowrap rounded-full bg-surface-secondary py-[2px] pe-2 font-geist font-semibold tabular-nums ${color ? 'ps-[2px]' : 'ps-2'} ${focused ? 'text-content' : 'text-content-muted'} ${focused && !color ? 'ring-1 ring-accent' : ''}`}
      style={{ ...fs(10), ...tint }}
    >
      <span
        data-testid={color ? 'leg-color' : undefined}
        className={`grid flex-none place-items-center ${color ? 'h-4 w-4 rounded-full' : ''}`}
        style={color ? { backgroundColor: color } : undefined}
      >
        <Icon color={color ? RIM : undefined} size={color ? 10 : 11} strokeWidth={color ? 2.4 : 2} />
      </span>
      <span>{seg.durationText ?? (driving ? seg.drivingText : seg.walkingText)}</span>
      <span className="text-content-faint">{seg.distanceText}</span>
      {seg.noteText && <span className="text-content-secondary">{seg.noteText}</span>}
    </span>
  )
}

const LINE = 'h-px min-w-3 flex-1 bg-edge-faint'

/** Slim travel-time connector shown between two consecutive located stops in a day. */
export function RouteConnector({ seg, profile, dayId }: { seg: RouteSegment; profile: string; dayId: number }) {
  const { ref, focused, color, hover } = useLegFocus<HTMLDivElement>(seg, dayId)
  return (
    <div className="flex items-center gap-2 px-3 py-[3px]" ref={ref} {...hover}>
      <span className={LINE} />
      <LegPill seg={seg} profile={profile} focused={focused} color={color} />
      <span className={LINE} />
    </div>
  )
}

/**
 * The hotel's bookend legs for a day: a two-line connector naming the day's
 * accommodation with the drive to/from it. Rendered above the first place (the
 * morning departure from the hotel) and below the last place (the evening return),
 * when the "optimize from accommodation" setting is on and the day has a hotel.
 */
export function HotelRouteConnector({
  seg,
  profile,
  name,
  placement,
  dayId,
}: {
  seg: RouteSegment
  profile: string
  name: string
  placement: 'top' | 'bottom'
  dayId: number
}) {
  const { ref, focused, color, hover } = useLegFocus<HTMLDivElement>(seg, dayId)
  const hotelRow = (
    <div className="flex min-w-0 items-center justify-center gap-1.5 px-3">
      <Hotel size={12} strokeWidth={2} className="flex-none text-content-muted" />
      <span className="truncate font-semibold text-content-muted" style={{ ...fs(11), lineHeight: 1.2 }}>
        {name}
      </span>
    </div>
  )
  const travelRow = (
    <div className="flex items-center gap-2 px-3 py-[3px]">
      <span className={LINE} />
      <LegPill seg={seg} profile={profile} focused={focused} color={color} />
      <span className={LINE} />
    </div>
  )
  return (
    <div className={`flex flex-col gap-[3px] ${placement === 'top' ? 'pb-1.5 pt-0.5' : 'pb-0.5 pt-1.5'}`} ref={ref} {...hover}>
      {placement === 'top' ? (
        <>
          {hotelRow}
          {travelRow}
        </>
      ) : (
        <>
          {travelRow}
          {hotelRow}
        </>
      )}
    </div>
  )
}
