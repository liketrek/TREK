import type { PlaceActivity, PlacesLibraryEntry } from '@trek/shared';
import { Link2, Plus, Route, Ticket, X } from 'lucide-react';
import React from 'react';
import { useNavigate } from 'react-router';
import type { TranslationFn } from '../../types';
import { Tooltip } from '../shared/Tooltip';
import { activityLine } from './placeExtrasText';
import { activityHref, usePlaceActivities } from './usePlaceActivities';

const ICON_BTN =
  'grid h-7 w-7 flex-none place-items-center rounded-lg text-content-muted hover:bg-surface-secondary hover:text-content disabled:opacity-50';

function ActivityIcon({ type }: { type: PlaceActivity['type'] }) {
  return type === 'booking' ? <Ticket size={16} /> : <Route size={16} />;
}

/**
 * The tours and bookings of a place of All places in the desktop sheet (PLC-18):
 * each one opens where it lives, a said link can be taken off again, and "+ Link"
 * offers the bookings and tours of the trips and lists the reader may link in.
 * Not there at all while there is nothing linked and nothing to link.
 */
export default function PlaceActivitiesSection({
  entry,
  language,
  t,
}: {
  entry: PlacesLibraryEntry;
  language: string;
  t: TranslationFn;
}): React.ReactElement | null {
  const navigate = useNavigate();
  const a = usePlaceActivities({ entry, t });
  if (a.activities.length === 0 && !a.canLink) return null;
  return (
    <section className="col-detail-field">
      <div className="flex items-center gap-2">
        <span className="col-detail-label">
          <Ticket size={12} /> {t('placeActivities.title')}
        </span>
        {a.canLink && !a.picking && (
          <button
            type="button"
            onClick={() => void a.openPicker()}
            disabled={a.busy}
            className="col-detail-action ms-auto"
          >
            <Plus size={13} /> {t('placeActivities.link')}
          </button>
        )}
      </div>
      {a.activities.map((act) => (
        <div key={`${act.key}:${act.source.kind}`} className="col-origin">
          <span className="col-origin-head">
            <span className="col-origin-ico">
              <ActivityIcon type={act.type} />
            </span>
            <button type="button" onClick={() => navigate(activityHref(act))} className="col-origin-title text-start">
              <span className="nm">{act.title}</span>
              <span className="sub">{activityLine(act, language, t)}</span>
            </button>
            {act.can_unlink ? (
              <Tooltip label={t('placeActivities.unlink')}>
                <button
                  type="button"
                  onClick={() => void a.unlink(act)}
                  disabled={a.busy}
                  aria-label={t('placeActivities.unlink')}
                  className={ICON_BTN}
                >
                  <X size={15} />
                </button>
              </Tooltip>
            ) : (
              <span className="col-origin-tag">{t('placeActivities.atThisPlace')}</span>
            )}
          </span>
        </div>
      ))}
      {a.activities.length === 0 && !a.picking && <p className="col-origin-sub m-0">{t('placeActivities.none')}</p>}
      {a.picking && (
        <div className="col-origin cursor-default">
          <span className="flex items-center gap-2 text-caption font-semibold text-content-muted">
            <Link2 size={13} /> <span className="flex-1">{t('placeActivities.pickTitle')}</span>
            <button type="button" onClick={a.closePicker} aria-label={t('common.close')} className={ICON_BTN}>
              <X size={14} />
            </button>
          </span>
          {a.picking.every((g) => g.candidates.length === 0) && (
            <span className="col-origin-sub">{t('placeActivities.nothingToLink')}</span>
          )}
          {a.picking.map((g) =>
            g.candidates.map((c) => (
              <button
                key={`${g.source.origin.kind}:${c.key}`}
                type="button"
                disabled={a.busy}
                onClick={() => void a.link(g.source, c)}
                className="flex items-center gap-2.5 rounded-lg px-1 py-1.5 text-start hover:bg-surface-secondary disabled:opacity-50"
              >
                <span className="grid h-7 w-7 flex-none place-items-center rounded-lg bg-surface-secondary text-content-muted">
                  <ActivityIcon type={c.type} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-semibold text-content">{c.title}</span>
                  <span className="block truncate text-caption text-content-faint">{activityLine(c, language, t)}</span>
                </span>
                <Plus size={15} className="flex-none text-content-muted" />
              </button>
            ))
          )}
        </div>
      )}
    </section>
  );
}
