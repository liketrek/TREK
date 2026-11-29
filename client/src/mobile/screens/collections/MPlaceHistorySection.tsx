import type { PlacesLibraryEntry } from '@trek/shared';
import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { historyLine, historyMeta } from '../../../components/Collections/placeExtrasText';
import { usePlaceHistory } from '../../../components/Collections/usePlaceHistory';
import type { TranslationFn } from '../../../types';
import { Eyebrow } from './MCollSheetKit';

/** How many changes show before "show all" opens the rest. */
const FOLDED = 3;

/** The change history of a place on the phone (PLC-14); the logic is the desktop sheet's. */
export default function MPlaceHistorySection({
  entry,
  language,
  t,
}: {
  entry: PlacesLibraryEntry;
  language: string;
  t: TranslationFn;
}) {
  const h = usePlaceHistory(entry);
  const [open, setOpen] = useState(false);
  if (h.entries.length === 0) return null;
  const shown = open ? h.entries : h.entries.slice(0, FOLDED);
  return (
    <>
      <Eyebrow className="mb-[6px] mt-4">{t('placeHistory.title').toUpperCase()}</Eyebrow>
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {shown.map((e) => {
          const line = historyLine(e, t);
          return (
            <li key={e.id} className="border-s-2 border-m-rowbr ps-3">
              <span className="block text-body text-m-ink">
                <strong className="font-semibold">{line.field}</strong>
                {(line.from || line.to) && (
                  <span className="text-m-muted">
                    {': '}
                    {line.from && <span className="line-through">{line.from}</span>}
                    {line.from && line.to && <ArrowRight size={11} className="mx-1 inline align-[-1px]" />}
                    {line.to && <span className="text-m-ink">{line.to}</span>}
                  </span>
                )}
              </span>
              <span className="block text-caption text-m-faint">{historyMeta(e, t, language)}</span>
            </li>
          );
        })}
      </ol>
      {(open ? h.hasMore : h.entries.length > FOLDED || h.hasMore) && (
        <button
          type="button"
          disabled={h.loadingMore}
          onClick={() => (open ? void h.more() : setOpen(true))}
          className="mt-2 text-caption font-semibold text-m-muted"
        >
          {open ? t('placeHistory.more') : t('placeHistory.showAll')}
        </button>
      )}
    </>
  );
}
