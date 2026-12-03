import type { RoadtripDay, RoadtripStop } from '@trek/shared/roadtrip';
import { locatedBookingWaypoint } from '../../../../components/Map/dayRoutePlan';
import type { RoadtripRow } from '../../../../components/Roadtrip/roadtripRowModel';
import type { RailLegRouter, RoadtripRoutesView } from '../../../../components/Roadtrip/useRoadtripRoutes';
import type { Place, Reservation } from '../../../../types';
import { getDisplayTimeForDay, parseTimeToMinutes } from '../../../../utils/dayMerge';

interface StageBookingGroup {
  bookings: Reservation[];
  linked: boolean;
}

function stopAt(row: RoadtripRow | undefined): RoadtripStop | undefined {
  if (row?.kind === 'stop') return row.stop;
  if (row?.kind === 'ride') return row.arrival.stop;
}

/**
 * Keep the drive in route order and seat timed bookings between the times shown on it.
 * The linked stop stays the anchor when it fits that window, and for untimed bookings.
 * A booking shown away from its own stop has no connector to the drive.
 */
export function seatStageBookings(
  stage: RoadtripDay,
  rows: readonly RoadtripRow[],
  atStop: ReadonlyMap<number, Reservation[]>
): Map<number, StageBookingGroup> {
  const groups = new Map<number, StageBookingGroup>();
  if (!atStop.size) return groups;

  const clockOf = (booking: Reservation) => parseTimeToMinutes(getDisplayTimeForDay(booking, stage.dayId));
  const rowByAssignment = new Map<number, number>();
  const clocks: { index: number; time: number }[] = [];
  rows.forEach((row, index) => {
    if (row.kind === 'stop') rowByAssignment.set(row.stop.assignmentId, index);
    if (row.kind !== 'stop' && row.kind !== 'ride') return;
    const stop = row.kind === 'ride' ? row.departure : row;
    const time = parseTimeToMinutes(stop.stop.carrier?.at ?? stop.time);
    if (time != null) clocks.push({ index, time: time + (stop.entry?.dayOffset ?? 0) * 1440 });
  });

  for (const [stopIndex, bookings] of atStop) {
    const stop = stage.stops[stopIndex];
    if (!stop) continue;
    const anchor = rowByAssignment.get(stop.assignmentId);
    if (anchor == null) continue;
    for (const booking of bookings) {
      const time = clockOf(booking);
      let seat: number = anchor;
      if (time != null) {
        const lower = clocks.reduce((last, clock) => (clock.time <= time ? clock.index : last), -1);
        const upper = clocks.find((clock) => clock.index > lower && clock.time > time)?.index ?? rows.length;
        if (anchor < lower || anchor >= upper) seat = lower;
      }
      const group = groups.get(seat) ?? { bookings: [], linked: true };
      group.bookings.push(booking);
      group.linked &&= seat === anchor;
      groups.set(seat, group);
    }
  }
  for (const { bookings } of groups.values()) {
    bookings.sort((a, b) => (clockOf(a) ?? Infinity) - (clockOf(b) ?? Infinity) || a.id - b.id);
  }
  return groups;
}

/** Supplement the stored stops with approaches to bookings shown at another location. */
export function stageBookingApproaches(
  stage: RoadtripDay,
  rows: readonly RoadtripRow[],
  groups: ReadonlyMap<number, StageBookingGroup>,
  places: readonly Place[],
  router: NonNullable<RoadtripRoutesView['legRouter']>
): Map<number, RailLegRouter> {
  const approaches = new Map<number, RailLegRouter>();
  for (const [index, group] of groups) {
    let from = stopAt(rows[index]);
    for (const booking of group.bookings) {
      if (!from) break;
      const placeId = booking.place_id;
      if (placeId == null) continue;
      const point = locatedBookingWaypoint(booking, stage.dayId, places);
      if (!point || (point.lat === from.lat && point.lng === from.lng)) continue;
      const to: RoadtripStop = {
        ...point,
        assignmentId: -booking.id,
        ownerDayId: stage.dayId,
        ownerIndex: from.ownerIndex,
        placeId,
        name: booking.title,
        time: null,
        dwellMinutes: null,
        legMode: null,
        incomingLegMode: null,
        stopType: null,
      };
      approaches.set(booking.id, router(from, to, stage.dayId));
      from = to;
    }
  }
  return approaches;
}
