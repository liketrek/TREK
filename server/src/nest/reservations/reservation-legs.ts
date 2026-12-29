import { RESERVATION_METADATA } from '../../db/json-columns';
import { decodeJson } from '../../utils/json-column';
import type { EndpointInput } from './reservations.service';
import { LEG_RESERVATION_TYPES, storedAirlineCode, type TransportLegInput } from '@trek/shared';

type MetaRecord = Record<string, unknown>;

/**
 * The stored metadata a legs-only update starts from, without the flat keys
 * that only mirrored the stored first leg's own detail. Those are set again
 * from the new legs; kept, a first leg's seat taken away stayed in the flat
 * seat, and the planner, which reads that as the first leg's, brought it back.
 * A flat value the first leg never had (an older booking) is the booking's own
 * and stays.
 */
export function withoutLegMirrors(stored: MetaRecord, type: string): MetaRecord {
  const mirrored = type === 'flight' ? ['airline', 'flight_number', 'seat'] : ['train_number', 'platform', 'seat'];
  const leg: unknown = Array.isArray(stored.legs) ? stored.legs[0] : null;
  const firstLeg = leg && typeof leg === 'object' ? (leg as MetaRecord) : null;
  const isMirror = (key: string) => !!firstLeg && mirrored.includes(key) && firstLeg[key] === stored[key];
  return Object.fromEntries(
    // An import's airline code goes with the airline it was stored for.
    Object.entries(stored).filter(([key]) => !isMirror(key === 'airline_code' ? 'airline' : key)),
  );
}

/**
 * `reservations.metadata` as stored: a JSON string, or (from an old
 * double-encoding bug the client readers still heal around) a JSON string of a
 * JSON string. Reading it must never throw: a booking with unparseable metadata
 * still has to accept a legs update.
 */
export function parseStoredMetadata(raw: unknown): MetaRecord {
  return typeof raw === 'string' ? decodeJson(RESERVATION_METADATA, raw) : {};
}

interface LegPlan {
  legs: TransportLegInput[];
  type: string;
  /** Resolved geometry the legs run over (one more entry than legs). */
  endpoints: EndpointInput[];
  baseMetadata: MetaRecord;
  /** Stored legs of the same booking, for the day-planner positions. */
  previousLegs: unknown[];
  /** Stored metadata of the same booking, for the airline codes of an import. */
  previousMetadata: MetaRecord;
  startDayId?: number;
  endDayId?: number;
  reservationTime?: string;
  reservationEndTime?: string;
  // A day row carries an optional date, so the caller cannot promise one. Every
  // read below treats a dateless day as "no date known" rather than stamping undefined.
  lookupDay: (id: number) => Promise<{ date?: string | null } | undefined>;
}

interface LegOutcome {
  metadata: MetaRecord;
  endpoints: EndpointInput[];
  /** True when a blank endpoint time/date was filled in from the legs. */
  endpointsChanged: boolean;
  day_id?: number;
  end_day_id?: number;
  reservation_time?: string;
  reservation_end_time?: string;
}

/**
 * Validate the legs against the endpoints and fold them into the metadata.
 * Returns the values the write should use, or the first error as text.
 */
export async function applyLegs(plan: LegPlan): Promise<LegOutcome | { error: string }> {
  const { legs, lookupDay } = plan;
  const last = legs.length - 1;

  // Only these two carry per-segment detail: the transport form writes metadata.legs
  // for a flight or a train and for nothing else.
  if (!(LEG_RESERVATION_TYPES as readonly string[]).includes(plan.type))
    return { error: 'legs are only supported for flight and train bookings.' };
  // Readers treat legs.length > 1 as the multi-segment marker and the form drops
  // a single-leg list on the next save, so a 1-entry list would be inert.
  if (legs.length < 2)
    return {
      error:
        'legs describes a booking with at least one stopover, so it needs at least 2 entries. Omit legs for a direct booking.',
    };
  if (plan.endpoints.length !== legs.length + 1)
    return {
      error: `legs must contain exactly one entry fewer than endpoints (got ${legs.length} legs for ${plan.endpoints.length} endpoints).`,
    };

  for (let i = 0; i < legs.length; i++) {
    for (const field of ['dep_day_id', 'arr_day_id'] as const) {
      const dayId = legs[i][field];
      if (dayId != null && !(await lookupDay(dayId)))
        return { error: `legs[${i}].${field} does not belong to this trip.` };
    }
  }

  const firstDepDay = legs[0].dep_day_id ?? null;
  const lastArrDay = legs[last].arr_day_id ?? null;
  if (plan.startDayId != null && firstDepDay != null && plan.startDayId !== firstDepDay)
    return { error: `start_day_id (${plan.startDayId}) does not match legs[0].dep_day_id (${firstDepDay}).` };
  if (plan.endDayId != null && lastArrDay != null && plan.endDayId !== lastArrDay)
    return { error: `end_day_id (${plan.endDayId}) does not match legs[${last}].arr_day_id (${lastArrDay}).` };

  const endpoints = plan.endpoints.map((e) => ({ ...e }));
  let endpointsChanged = false;
  const syncEndpoint = async (
    index: number,
    time: string | null | undefined,
    dayId: number | null | undefined,
    label: string,
  ): Promise<string | null> => {
    const ep = endpoints[index];
    if (dayId != null && !ep.local_date) {
      const day = await lookupDay(dayId);
      if (day?.date) {
        ep.local_date = day.date;
        endpointsChanged = true;
      }
    }
    if (!time) return null;
    if (!ep.local_time) {
      ep.local_time = time;
      endpointsChanged = true;
      return null;
    }
    if (ep.local_time !== time)
      return `${label} (${time}) does not match endpoints[${index}].local_time (${ep.local_time}). A stop's endpoint carries the onward departure time; only the final endpoint carries an arrival time.`;
    return null;
  };

  const merged: MetaRecord[] = [];
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    const depEp = endpoints[i];
    const arrEp = endpoints[i + 1];
    // Codes only: a train endpoint is a free-text station label, and comparing
    // those would reject perfectly good input over a spelling difference.
    if (leg.from && depEp.code && leg.from.toUpperCase() !== depEp.code.toUpperCase())
      return { error: `legs[${i}].from (${leg.from}) does not match endpoints[${i}] (${depEp.code}).` };
    if (leg.to && arrEp.code && leg.to.toUpperCase() !== arrEp.code.toUpperCase())
      return { error: `legs[${i}].to (${leg.to}) does not match endpoints[${i + 1}] (${arrEp.code}).` };

    const depConflict = await syncEndpoint(i, leg.dep_time, leg.dep_day_id, `legs[${i}].dep_time`);
    if (depConflict) return { error: depConflict };

    const entry: MetaRecord = {
      from: leg.from ?? depEp.code ?? depEp.name,
      to: leg.to ?? arrEp.code ?? arrEp.name,
    };
    for (const key of [
      'airline',
      'flight_number',
      'train_number',
      'platform',
      'seat',
      'confirmation_number',
    ] as const) {
      const value = leg[key];
      if (value) entry[key] = value;
    }
    const airlineCode = storedAirlineCode(plan.previousMetadata, leg.airline, plan.previousLegs[i]);
    if (airlineCode) entry.airline_code = airlineCode;
    entry.dep_day_id = leg.dep_day_id ?? null;
    entry.dep_time = leg.dep_time ?? null;
    entry.arr_day_id = leg.arr_day_id ?? null;
    entry.arr_time = leg.arr_time ?? null;
    // day_positions belongs to the day planner, not to this input, so carry the
    // stored value at the same index over, exactly as a form re-save does.
    const positions = (plan.previousLegs[i] as MetaRecord | undefined)?.day_positions;
    if (positions) entry.day_positions = positions;
    merged.push(entry);
  }

  const arrConflict = await syncEndpoint(legs.length, legs[last].arr_time, lastArrDay, `legs[${last}].arr_time`);
  if (arrConflict) return { error: arrConflict };

  const metadata: MetaRecord = { ...plan.baseMetadata, legs: merged };
  const first = merged[0];
  const final = merged[last];
  // Mirror the flat keys off the first/last leg the way the form and the
  // importers do, so readers that never learned about legs keep working. Never
  // overwrite what the caller set itself.
  const mirror = (key: string, value: unknown) => {
    if (value != null && metadata[key] == null) metadata[key] = value;
  };
  if (plan.type === 'flight') {
    mirror('departure_airport', first.from);
    mirror('arrival_airport', final.to);
    mirror('airline', first.airline);
    mirror('flight_number', first.flight_number);
    if (metadata.airline === first.airline) mirror('airline_code', first.airline_code);
  } else {
    mirror('train_number', first.train_number);
    mirror('platform', first.platform);
  }
  mirror('seat', first.seat);

  const dayId = plan.startDayId ?? firstDepDay ?? undefined;
  const endDayId = plan.endDayId ?? lastArrDay ?? undefined;
  // Same fallback as the form's buildTime: date the time when the day is known,
  // otherwise keep the bare 'HH:mm' rather than dropping it.
  const stamp = async (day: number | undefined, time: string | null | undefined) => {
    if (!time) return undefined;
    const row = day === undefined ? undefined : await lookupDay(day);
    return row?.date ? `${row.date}T${time}` : time;
  };

  return {
    metadata,
    endpoints,
    endpointsChanged,
    day_id: dayId,
    end_day_id: endDayId,
    reservation_time: plan.reservationTime ?? (await stamp(dayId, legs[0].dep_time)),
    reservation_end_time: plan.reservationEndTime ?? (await stamp(endDayId, legs[last].arr_time)),
  };
}
