import type { PlacesLibraryEntry } from '@trek/shared';
import { CalendarCheck } from 'lucide-react';
import { useMemo } from 'react';
import { visitDate } from '../../../components/Collections/libraryDates';
import { tripPlaceEntry, usePlaceVisits } from '../../../components/Collections/usePlaceVisits';
import { Avatar } from '../../../components/Planner/TravelerPicker';
import type { TranslationFn } from '../../../types';
import { Eyebrow } from './MCollSheetKit';

const CARD = 'flex w-full items-center gap-[10px] rounded-2xl border border-m-rowbr bg-m-sheet p-3';
const ICO = 'flex h-[34px] w-[34px] flex-none items-center justify-center rounded-[10px] bg-m-ic text-m-muted';

/**
 * When the reader was at a place of All places on the phone (PLC-10): every past
 * day of a trip it was planned on. Not there at all without a visit.
 */
export default function MVisitsSection({
  entry,
  language,
  t,
}: {
  entry: PlacesLibraryEntry;
  language: string;
  t: TranslationFn;
}) {
  const v = usePlaceVisits({ entry });
  const last = visitDate(v.lastVisit, null, language);
  if (v.count === 0 || !last) return null;
  return (
    <>
      <div className="mb-[6px] mt-4 flex items-baseline gap-2">
        <Eyebrow>{t('visits.title').toUpperCase()}</Eyebrow>
        <span className="ms-auto truncate text-caption text-m-muted">
          {t('visits.summary', { count: v.count, date: last })}
        </span>
      </div>
      <div className="flex flex-col gap-2">
        {v.visits.map((visit) => (
          <div key={`${visit.trip.id}:${visit.day_id}:${visit.place_id}`} className={CARD}>
            <span className={ICO}>
              <CalendarCheck size={15} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body font-bold text-m-ink">
                {visitDate(visit.visited_on, visit.visited_time, language)}
              </span>
              <span className="block truncate text-caption text-m-muted">{visit.trip.title}</span>
            </span>
            {visit.participants.length > 1 && (
              <span className="flex flex-none">
                {visit.participants.slice(0, 3).map((p, i) => (
                  <span key={p.id} className={i ? '-ms-1.5 flex rounded-full ring-2 ring-m-sheet' : 'flex'}>
                    <Avatar userId={p.id} username={p.username} avatarUrl={p.avatar_url} size={20} />
                  </span>
                ))}
              </span>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

/** A trip place's visits on the phone's place sheet: how often and when last; not shown before the first one. */
export function MTripPlaceVisits({
  trip,
  place,
  language,
  t,
}: {
  trip: { id: number; title: string; start_date?: string | null; end_date?: string | null };
  place: { id: number; name: string; address?: string | null; lat?: number | null; lng?: number | null };
  language: string;
  t: TranslationFn;
}) {
  const entry = useMemo(() => tripPlaceEntry(trip, place), [trip, place]);
  const v = usePlaceVisits({ entry });
  const last = visitDate(v.lastVisit, null, language);
  if (v.count === 0 || !last) return null;
  return (
    <div className="mt-3 flex items-center gap-[10px] rounded-[13px] border border-m-inbr bg-m-inner px-3 py-[9px]">
      <CalendarCheck size={15} className="flex-none text-success" />
      <span className="min-w-0 flex-1 truncate text-body text-m-ink">
        {t('visits.summary', { count: v.count, date: last })}
      </span>
    </div>
  );
}
