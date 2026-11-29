import type { PlacesLibraryEntry } from '@trek/shared';
import { ArrowRight, Bookmark, History, Luggage } from 'lucide-react';
import React, { useState } from 'react';
import type { TranslationFn } from '../../types';
import { Avatar } from '../Planner/TravelerPicker';
import PlaceCard from './PlaceCard';
import { historyEditor, historyLine, historyWhen } from './placeExtrasText';
import { usePlaceHistory } from './usePlaceHistory';

/** How many changes show before "show all" opens the rest. */
const FOLDED = 3;

/**
 * The change history of a place of All places in the desktop sheet (PLC-14):
 * which detail changed from what to what, who changed it and when, with the trip
 * or list it happened in. The newest few first, the rest on request; not there
 * at all before the first change.
 */
export function PlaceHistoryView({
  state: h,
  language,
  folded = true,
  t,
}: {
  state: ReturnType<typeof usePlaceHistory>;
  language: string;
  /** In its own tab the whole history shows at once; folded, the newest few. */
  folded?: boolean;
  t: TranslationFn;
}): React.ReactElement | null {
  const [open, setOpen] = useState(!folded);
  if (h.entries.length === 0) return null;
  const shown = open ? h.entries : h.entries.slice(0, FOLDED);
  return (
    <PlaceCard icon={History} title={t('placeHistory.title')} count={h.entries.length}>
      <ol className="place-timeline">
        {shown.map((e) => {
          const line = historyLine(e, t);
          return (
            <li key={e.id} className="place-tl-item">
              <span className="place-tl-dot" aria-hidden="true" />
              <div className="place-tl-head">
                <strong>{line.field}</strong>
                <time className="place-tl-when">{historyWhen(e, language)}</time>
              </div>
              {(line.from || line.to) && (
                <div className="place-tl-diff">
                  {line.from && <span className="place-tl-from">{line.from}</span>}
                  {line.from && line.to && <ArrowRight size={12} className="place-tl-arrow" aria-hidden="true" />}
                  {line.to && <span className="place-tl-to">{line.to}</span>}
                </div>
              )}
              <div className="place-tl-meta">
                {e.editor && !e.automatic ? (
                  <Avatar userId={e.editor.id} username={e.editor.username} avatarUrl={e.editor.avatar_url} size={18} />
                ) : null}
                <span>{historyEditor(e, t)}</span>
                <span className="place-tl-src">
                  {e.origin.kind === 'trip' ? <Luggage size={11} /> : <Bookmark size={11} />}
                  {e.origin.kind === 'trip' ? e.origin.trip_title : e.origin.collection_name}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
      {(open ? h.hasMore : h.entries.length > FOLDED || h.hasMore) && (
        <button
          type="button"
          className="col-detail-action self-start"
          disabled={h.loadingMore}
          onClick={() => {
            if (!open) setOpen(true);
            else void h.more();
          }}
        >
          {!open ? t('placeHistory.showAll') : t('placeHistory.more')}
        </button>
      )}
    </PlaceCard>
  );
}

export default function PlaceHistorySection({
  entry,
  language,
  t,
}: {
  entry: PlacesLibraryEntry;
  language: string;
  t: TranslationFn;
}): React.ReactElement | null {
  const h = usePlaceHistory(entry);
  return <PlaceHistoryView state={h} language={language} t={t} />;
}
