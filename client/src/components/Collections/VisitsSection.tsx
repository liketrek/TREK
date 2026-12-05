import type { PlacesLibraryEntry, PlaceVisit } from '@trek/shared';
import { CalendarCheck } from 'lucide-react';
import React from 'react';
import type { TranslationFn } from '../../types';
import { Avatar } from '../Planner/TravelerPicker';
import { Tooltip } from '../shared/Tooltip';
import { visitDate } from './libraryDates';
import PlaceCard from './PlaceCard';
import { usePlaceVisits } from './usePlaceVisits';

/** One visit as a card like the trips and lists above it: the day, the trip and who was there. */
function VisitCard({ visit, language }: { visit: PlaceVisit; language: string }) {
  const names = visit.participants.map((p) => p.username).join(', ');
  return (
    <div className="col-origin cursor-default">
      <span className="col-origin-head">
        <span className="col-origin-ico">
          <CalendarCheck size={16} />
        </span>
        <span className="col-origin-title">
          <span className="nm">{visitDate(visit.visited_on, visit.visited_time, language)}</span>
          <span className="sub">{visit.trip.title}</span>
        </span>
        {visit.participants.length > 1 && (
          <Tooltip label={names}>
            <span className="flex flex-none">
              {visit.participants.slice(0, 4).map((p, i) => (
                <span key={p.id} className={i ? '-ms-1.5 flex rounded-full ring-2 ring-surface-secondary' : 'flex'}>
                  <Avatar userId={p.id} username={p.username} avatarUrl={p.avatar_url} size={20} />
                </span>
              ))}
            </span>
          </Tooltip>
        )}
      </span>
    </div>
  );
}

/**
 * When the reader was at a place of All places (PLC-10): every past day of a
 * trip it was planned on, newest first. Nothing to enter; without visits the
 * section is not there at all.
 */
export function VisitsView({
  state: v,
  language,
  t,
}: {
  state: ReturnType<typeof usePlaceVisits>;
  language: string;
  t: TranslationFn;
}): React.ReactElement | null {
  const last = visitDate(v.lastVisit, null, language);
  if (v.count === 0 || !last) return null;
  return (
    <PlaceCard
      icon={CalendarCheck}
      title={t('visits.title')}
      count={v.count}
      action={<span className="col-origin-sub">{t('visits.summary', { count: v.count, date: last })}</span>}
      rows
    >
      {v.visits.map((visit) => (
        <VisitCard key={`${visit.trip.id}:${visit.day_id}:${visit.place_id}`} visit={visit} language={language} />
      ))}
    </PlaceCard>
  );
}

export default function VisitsSection({
  entry,
  language,
  t,
}: {
  entry: PlacesLibraryEntry;
  language: string;
  t: TranslationFn;
}): React.ReactElement | null {
  const v = usePlaceVisits({ entry });
  return <VisitsView state={v} language={language} t={t} />;
}
