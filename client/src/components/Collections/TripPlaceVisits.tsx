import { CalendarCheck } from 'lucide-react';
import React, { useMemo } from 'react';
import type { TranslationFn } from '../../types';
import { BOX } from '../Planner/bookings/bookingParts';
import { visitDate } from './libraryDates';
import { tripPlaceEntry, usePlaceVisits } from './usePlaceVisits';

/**
 * A trip place's visits in the planner: how often and when last the reader was
 * there, from this and every other trip it was planned in on a day that has
 * passed. Not shown before the first visit.
 */
export default function TripPlaceVisits({
  trip,
  place,
  language,
  t,
}: {
  trip: { id: number; title: string; start_date?: string | null; end_date?: string | null };
  place: { id: number; name: string; address?: string | null; lat?: number | null; lng?: number | null };
  language: string;
  t: TranslationFn;
}): React.ReactElement | null {
  const entry = useMemo(() => tripPlaceEntry(trip, place), [trip, place]);
  const v = usePlaceVisits({ entry });
  const last = visitDate(v.lastVisit, null, language);
  if (v.count === 0 || !last) return null;
  return (
    <div className={`${BOX} flex flex-none items-center gap-2.5 px-3 py-2`}>
      <CalendarCheck size={15} className="flex-none text-success" />
      <span className="min-w-0 flex-1 truncate text-body text-content-secondary">
        {t('visits.summary', { count: v.count, date: last })}
      </span>
    </div>
  );
}
