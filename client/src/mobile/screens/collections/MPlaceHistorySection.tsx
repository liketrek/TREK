import type { PlacesLibraryEntry } from '@trek/shared';
import { ArrowRight, Bookmark, History, Luggage } from 'lucide-react';
import { useState } from 'react';
import { historyEditor, historyLine, historyWhen } from '../../../components/Collections/placeExtrasText';
import { usePlaceHistory } from '../../../components/Collections/usePlaceHistory';
import { Avatar } from '../../../components/Planner/TravelerPicker';
import type { TranslationFn } from '../../../types';
import MPlaceCard from './MPlaceCard';

/** How many changes show before "show all" opens the rest. */
const FOLDED = 3;

/** The change history of a place on the phone (PLC-14); the logic is the desktop view's. */
export function MPlaceHistoryView({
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
}) {
  const [open, setOpen] = useState(!folded);
  if (h.entries.length === 0) return null;
  const shown = open ? h.entries : h.entries.slice(0, FOLDED);
  return (
    <MPlaceCard icon={<History size={14} />} title={t('placeHistory.title')} count={h.entries.length}>
      <ol className="relative m-0 flex list-none flex-col gap-[14px] p-0 ps-1 before:absolute before:bottom-2 before:start-2 before:top-2 before:w-[1.5px] before:rounded before:bg-m-rowbr">
        {shown.map((e, i) => {
          const line = historyLine(e, t);
          return (
            <li key={e.id} className="relative flex flex-col gap-[6px] ps-[22px]">
              <span
                aria-hidden="true"
                className={
                  i === 0
                    ? 'absolute start-0 top-1 h-[10px] w-[10px] rounded-full border-2 border-m-act bg-m-act'
                    : 'absolute start-0 top-1 h-[10px] w-[10px] rounded-full border-2 border-m-faint bg-m-sheet'
                }
              />
              <div className="flex items-baseline gap-[10px] text-body text-m-ink">
                <strong className="font-semibold">{line.field}</strong>
                <time className="ms-auto whitespace-nowrap text-caption text-m-faint">{historyWhen(e, language)}</time>
              </div>
              {(line.from || line.to) && (
                <div className="flex flex-wrap items-center gap-[6px]">
                  {line.from && (
                    <span className="rounded-lg border border-m-rowbr bg-m-inner px-[9px] py-1 text-caption text-m-faint line-through [overflow-wrap:anywhere]">
                      {line.from}
                    </span>
                  )}
                  {line.from && line.to && (
                    <ArrowRight size={12} className="flex-none text-m-faint rtl:-scale-x-100" aria-hidden="true" />
                  )}
                  {line.to && (
                    <span className="rounded-lg border border-m-rowbr bg-m-ic px-[9px] py-1 text-caption text-m-ink [overflow-wrap:anywhere]">
                      {line.to}
                    </span>
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-[6px] text-caption text-m-faint">
                {e.editor && !e.automatic ? (
                  <Avatar userId={e.editor.id} username={e.editor.username} avatarUrl={e.editor.avatar_url} size={18} />
                ) : null}
                <span>{historyEditor(e, t)}</span>
                <span className="inline-flex items-center gap-1 rounded-full border border-m-rowbr bg-m-inner px-2 py-[2px]">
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
          disabled={h.loadingMore}
          onClick={() => (open ? void h.more() : setOpen(true))}
          className="self-start text-caption font-semibold text-m-muted"
        >
          {open ? t('placeHistory.more') : t('placeHistory.showAll')}
        </button>
      )}
    </MPlaceCard>
  );
}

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
  return <MPlaceHistoryView state={h} language={language} t={t} />;
}
