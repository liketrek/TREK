import type { PlaceActivity, PlacesLibraryEntry } from '@trek/shared';
import { ChevronRight, Plus, Route, Ticket, X } from 'lucide-react';
import { useNavigate } from 'react-router';
import { activityLine } from '../../../components/Collections/placeExtrasText';
import { activityHref, usePlaceActivities } from '../../../components/Collections/usePlaceActivities';
import type { TranslationFn } from '../../../types';
import { Eyebrow } from './MCollSheetKit';

const CARD = 'flex w-full items-center gap-[10px] rounded-2xl border border-m-rowbr bg-m-sheet p-3 text-start';
const ICO = 'flex h-[34px] w-[34px] flex-none items-center justify-center rounded-[10px] bg-m-ic text-m-muted';

function ActivityIcon({ type }: { type: PlaceActivity['type'] }) {
  return type === 'booking' ? <Ticket size={15} /> : <Route size={15} />;
}

/** The tours and bookings of a place on the phone (PLC-18); the logic is the desktop sheet's. */
export default function MPlaceActivitiesSection({
  entry,
  language,
  t,
}: {
  entry: PlacesLibraryEntry;
  language: string;
  t: TranslationFn;
}) {
  const navigate = useNavigate();
  const a = usePlaceActivities({ entry, t });
  if (a.activities.length === 0 && !a.canLink) return null;
  return (
    <>
      <div className="mb-[6px] mt-4 flex items-center gap-2">
        <Eyebrow>{t('placeActivities.title').toUpperCase()}</Eyebrow>
        {a.canLink && (
          <button
            type="button"
            onClick={() => (a.picking ? a.closePicker() : void a.openPicker())}
            disabled={a.busy}
            aria-label={a.picking ? t('common.close') : t('placeActivities.link')}
            className="ms-auto flex h-7 w-7 items-center justify-center rounded-full bg-m-ic text-m-ink disabled:opacity-50"
          >
            {a.picking ? <X size={14} /> : <Plus size={14} />}
          </button>
        )}
      </div>
      <div className="flex flex-col gap-2">
        {a.activities.map((act) => (
          <div key={`${act.key}:${act.source.kind}`} className={CARD}>
            <span className={ICO}>
              <ActivityIcon type={act.type} />
            </span>
            <button type="button" onClick={() => navigate(activityHref(act))} className="min-w-0 flex-1 text-start">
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
          <p className="m-0 text-caption text-m-muted">{t('placeActivities.none')}</p>
        )}
        {a.picking && (
          <div className="rounded-2xl border border-m-rowbr bg-m-sheetop p-2">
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
                  <span className={ICO}>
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
      </div>
    </>
  );
}
