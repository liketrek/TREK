import type { PlacesLibraryEntry } from '@trek/shared';
import { ArrowRight, Bookmark, History, Luggage } from 'lucide-react';
import React, { useState } from 'react';
import type { TranslationFn } from '../../types';
import { historyLine, historyMeta } from './placeExtrasText';
import { usePlaceHistory } from './usePlaceHistory';

/** How many changes show before "show all" opens the rest. */
const FOLDED = 3;

/**
 * The change history of a place of All places in the desktop sheet (PLC-14):
 * which detail changed from what to what, who changed it and when, with the trip
 * or list it happened in. The newest few first, the rest on request; not there
 * at all before the first change.
 */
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
  const [open, setOpen] = useState(false);
  if (h.entries.length === 0) return null;
  const shown = open ? h.entries : h.entries.slice(0, FOLDED);
  return (
    <section className="col-detail-field">
      <div className="col-detail-label">
        <History size={12} /> {t('placeHistory.title')}
      </div>
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {shown.map((e) => {
          const line = historyLine(e, t);
          return (
            <li key={e.id} className="flex flex-col gap-0.5 border-s-2 border-edge-faint ps-3">
              <span className="text-body text-content">
                <strong className="font-semibold">{line.field}</strong>
                {(line.from || line.to) && (
                  <span className="text-content-muted">
                    {': '}
                    {line.from && <span className="line-through decoration-content-faint">{line.from}</span>}
                    {line.from && line.to && <ArrowRight size={11} className="mx-1 inline align-[-1px]" />}
                    {line.to && <span className="text-content">{line.to}</span>}
                  </span>
                )}
              </span>
              <span className="flex items-center gap-1 text-caption text-content-faint">
                {e.origin.kind === 'trip' ? <Luggage size={11} /> : <Bookmark size={11} />}
                {historyMeta(e, t, language)}
              </span>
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
    </section>
  );
}
