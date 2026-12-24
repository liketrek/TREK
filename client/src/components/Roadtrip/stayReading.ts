import { formatClock, parseClock, type ScheduleEntry } from './roadtripModel'
import type { RoadtripDay, RoadtripStop } from '@trek/shared/roadtrip'
import type { StayDraft } from './RoadtripStayModal'
import type { RoadtripStayControl } from './VisitControls'
import type { Assignment } from '../../types'

/**
 * How long the drive stands at one visit: its own stay (#3092), else the one its place
 * carries. A place planned twice can be stopped at once and only driven past the other
 * time, and a visit nobody gave a length keeps reading the place, as every visit did
 * before the stay moved onto it.
 */
export function stayOf(a: Pick<Assignment, 'stay_minutes' | 'place'>): number | null {
  if (typeof a.stay_minutes === 'number') return a.stay_minutes
  return typeof a.place?.duration_minutes === 'number' ? a.place.duration_minutes : null
}

/**
 * How long a visit is planned for, read without the drive's schedule, for a plan on
 * paper. A visit with an end is stood at until then whatever stay it carries, the way
 * `readStay` reads a stop with a time to leave, so its length is the window from its
 * start, past midnight included. Without a start only the schedule knows when it is
 * reached, and there is no length to give. Any other visit takes its stay.
 */
export function plannedStayOf(
  a: Pick<Assignment, 'stay_minutes' | 'place' | 'assignment_time' | 'assignment_end_time'>,
): number | null {
  const leave = parseClock(a.assignment_end_time ?? a.place?.end_time)
  if (leave === null) return stayOf(a)
  const start = parseClock(a.assignment_time ?? a.place?.place_time)
  return start === null ? null : (leave - start + 1440) % 1440
}

/**
 * How long a stop is stood at, the way a stay badge shows it.
 *
 * For most stops that is the stay of the visit (`stayOf`). A stop with a time set to leave
 * it is stood at from whenever the drive gets there until that time, so its stay is what
 * the schedule made of it and `until` says when it ends. The number is read here and
 * never written back: the end time decides it, and a stored copy would be wrong the
 * moment the arrival moved.
 */
export interface StayReading {
  minutes: number | null
  /** The time the stop is left at as it was set, or null for a stop that takes its stay. */
  until: string | null
  /**
   * The daily travel hours close before `until` comes. The stop is where that day ends and
   * the drive goes on the next morning, so it is left neither at that time nor at the one
   * the row shows, and no length measured against either would be true.
   */
  dayEndsFirst?: boolean
}

export function readStay(
  stop: Pick<RoadtripStop, 'dwellMinutes' | 'leaveAt'>,
  entry: { arrival?: string | null; departure?: string | null } | null | undefined,
): StayReading {
  const leave = parseClock(stop.leaveAt)
  if (leave === null) return { minutes: stop.dwellMinutes, until: null }
  const until = formatClock(leave)
  const arrival = parseClock(entry?.arrival)
  const departure = parseClock(entry?.departure)
  if (arrival === null || departure === null) return { minutes: null, until }
  // A schedule leaves such a stop at the time, or on arrival when it got there too late
  // for it. Any other departure is the window shutting first.
  if (departure !== leave && departure !== arrival) return { minutes: null, until, dayEndsFirst: true }
  return {
    // Round the clock once: reached before midnight and left the morning after, the
    // departure reads as the smaller of the two.
    minutes: (departure - arrival + 1440) % 1440,
    until,
  }
}

/** How late the drive gets to a stop for the time it is set to be left at, or null. */
export function missedLeaveOf(day: Pick<RoadtripDay, 'schedule'>, index: number): number | null {
  return day.schedule.warnings.find(w => w.index === index && w.code === 'missedLeave')?.minutes ?? null
}

/**
 * The length a stay badge prints, or null for none.
 *
 * No stay on an ordinary stop is nothing to show. On a stop left at a set time a zero is
 * an answer: it is left the moment the drive gets there.
 */
export function shownStay(stay: StayReading): number | null {
  return stay.until ? stay.minutes : stay.minutes || null
}

/** One visit on the routed days, with the entry of the card that draws it. */
export interface LocatedStop {
  day: RoadtripDay
  index: number
  stop: RoadtripStop
  entry: ScheduleEntry | undefined
}

/**
 * Finds a visit across the routed days.
 *
 * A stop reached after a night drive is drawn on the card of the day it is reached on,
 * not the one it is stored on, so `preferDayId` is only where the search starts.
 */
export function locateStop(
  days: readonly RoadtripDay[],
  assignmentId: number,
  preferDayId?: number | null,
): LocatedStop | null {
  const preferred = days.find(d => d.dayId === preferDayId)
  for (const day of preferred ? [preferred, ...days.filter(d => d !== preferred)] : days) {
    const index = day.stops.findIndex(s => s.assignmentId === assignmentId && !s.automaticNight)
    if (index >= 0) return { day, index, stop: day.stops[index], entry: day.schedule.entries[index] }
  }
  return null
}

/**
 * What the stay dialog opens on for one stop of a card.
 *
 * `missedBy` is the card's own finding, carried rather than worked out again from the two
 * clocks: which day a leave time falls on is the schedule's call, and a second reading of
 * it here is a second answer.
 */
export function stayDraftOf(stop: RoadtripStop, entry: ScheduleEntry | undefined, missedBy: number | null = null): StayDraft {
  return {
    placeId: stop.placeId,
    name: stop.name,
    minutes: stop.dwellMinutes,
    arrival: entry?.arrival ?? null,
    departure: entry?.departure ?? null,
    leaveAt: stop.leaveAt ?? null,
    missedBy,
    assignmentId: stop.assignmentId,
    dayId: stop.ownerDayId,
  }
}

/**
 * The place inspector's Stay tile.
 *
 * With the visit on the drive it reads the same as the rail does. A place selected
 * without one it can be pinned to (planned twice, say) falls back to the stay it carries.
 */
export function inspectorStay(
  days: readonly RoadtripDay[],
  stop: RoadtripStop | undefined,
  place: { id: number; name: string; duration_minutes?: number | null },
  onEdit?: (draft: StayDraft) => void,
): RoadtripStayControl {
  const located = stop ? locateStop(days, stop.assignmentId, stop.ownerDayId) : null
  const draft: StayDraft = located
    ? stayDraftOf(located.stop, located.entry, missedLeaveOf(located.day, located.index))
    : { placeId: place.id, name: place.name, minutes: place.duration_minutes ?? null, arrival: null }
  const reading = located
    ? readStay(located.stop, located.entry)
    : { minutes: stop ? stop.dwellMinutes : place.duration_minutes ?? null, until: null }
  return { ...reading, onEdit: onEdit ? () => onEdit(draft) : undefined }
}
