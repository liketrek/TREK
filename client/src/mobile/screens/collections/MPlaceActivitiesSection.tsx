import type { PlaceActivity, PlacesLibraryEntry } from '@trek/shared';
import { ChevronRight, Link2, Plus, Route, Ticket, X } from 'lucide-react';
import { useNavigate } from 'react-router';
import { activityLine } from '../../../components/Collections/placeExtrasText';
import { activityHref, usePlaceActivities } from '../../../components/Collections/usePlaceActivities';
import type { TranslationFn } from '../../../types';
import MPlaceCard, { M_ICO, M_ROW } from './MPlaceCard';

function ActivityIcon({ type }: { type: PlaceActivity['type'] }) {
  return type === 'booking' ? <Ticket size={15} /> : <Route size={15} />;
}

/** The tours and bookings of a place on the phone (PLC-18); the logic is the desktop view's. */
export function MPlaceActivitiesView({
  state: a,
  language,
  t,
}: {
  state: ReturnType<typeof usePlaceActivities>;
  language: string;
  t: TranslationFn;
}) {
  const navigate = useNavigate();
  if (a.activities.length === 0 && !a.canLink) return null;
  return (
    <MPlaceCard
      icon={<Ticket size={14} />}
      title={t('placeActivities.title')}
      count={a.activities.length}
      action={
        a.canLink && (
          <button
            type="button"
            onClick={() => (a.picking ? a.closePicker() : void a.openPicker())}
            disabled={a.busy}
            aria-label={a.picking ? t('common.close') : t('placeActivities.link')}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-m-ic text-m-ink disabled:opacity-50"
          >
            {a.picking ? <X size={14} /> : <Plus size={14} />}
          </button>
        )
      }
    >
      {a.activities.map((act) => (
        <div key={`${act.key}:${act.source.kind}`} className={M_ROW}>
          <span className={M_ICO}>
            <ActivityIcon type={act.type} />
          </span>
          <button type="button" onClick={() => void navigate(activityHref(act))} className="min-w-0 flex-1 text-start">
            <span className="block truncate text-body font-bold text-m-ink">{act.title}</span>
            <span className="block truncate text-caption text-m-muted">{activityLine(act, language, t)}</span>
          </button>
          {act.can_unlink ? (
            <button
              type="button"
              onClick={() => void a.unlink(act)}
              disabled={a.busy}
              aria-label={t('placeActivities.unlink')}
              className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-m-ic text-m-muted"
            >
              <X size={14} />
            </button>
          ) : (
            <ChevronRight size={16} className="flex-none text-m-faint rtl:-scale-x-100" />
          )}
        </div>
      ))}
      {a.activities.length === 0 && !a.picking && (
        <button
          type="button"
          onClick={() => void a.openPicker()}
          disabled={!a.canLink || a.busy}
          className="flex w-full items-center gap-[10px] rounded-[14px] border border-m-rowbr bg-m-inner px-[14px] py-3 text-start text-body text-m-muted"
        >
          <Link2 size={15} /> {t('placeActivities.none')}
        </button>
      )}
      {a.picking && (
        <div className="rounded-[14px] border border-m-inbr bg-m-inner p-2">
          <div className="-mx-2 mb-1 flex items-center gap-2 border-b border-m-rowbr px-3 pb-2 pt-1 text-body font-bold text-m-ink">
            <Link2 size={13} /> <span className="flex-1">{t('placeActivities.pickTitle')}</span>
          </div>
          {a.picking.every((g) => g.candidates.length === 0) && (
            <p className="m-0 p-2 text-caption text-m-muted">{t('placeActivities.nothingToLink')}</p>
          )}
          {a.picking.map((g) =>
            g.candidates.map((c) => (
              <button
                key={`${g.source.origin.kind}:${c.key}`}
                type="button"
                disabled={a.busy}
                onClick={() => void a.link(g.source, c)}
                className="flex w-full items-center gap-[10px] rounded-xl p-2 text-start disabled:opacity-50"
              >
                <span className={M_ICO}>
                  <ActivityIcon type={c.type} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-semibold text-m-ink">{c.title}</span>
                  <span className="block truncate text-caption text-m-muted">{activityLine(c, language, t)}</span>
                </span>
                <Plus size={15} className="flex-none text-m-muted" />
              </button>
            ))
          )}
        </div>
      )}
    </MPlaceCard>
  );
}

export default function MPlaceActivitiesSection({
  entry,
  language,
  t,
}: {
  entry: PlacesLibraryEntry;
  language: string;
  t: TranslationFn;
}) {
  const a = usePlaceActivities({ entry, t });
  return <MPlaceActivitiesView state={a} language={language} t={t} />;
}
