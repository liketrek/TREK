import { createElement, useId, type ReactNode } from 'react';
import {
  PLACE_TAB_EMPTY,
  PLACE_TAB_ICON,
  PLACE_TAB_LABEL,
  PLACE_TABS,
  type PlaceSheetState,
} from '../../../components/Collections/usePlaceSheet';
import type { TranslationFn } from '../../../types';
import { MOriginNotesView } from './MOriginNotesSection';
import { MPlaceActivitiesView } from './MPlaceActivitiesSection';
import { MPlaceHistoryView } from './MPlaceHistorySection';
import { MPlaceMediaView } from './MPlaceMediaSection';
import { MVisitsView } from './MVisitsSection';

/**
 * The tabs of the one place view on the phone, the desktop's twin: a row of
 * pills that stays at the top while the cards scroll, each counting what it holds.
 */
export default function MPlaceSheetTabs({
  sheet,
  overview,
  language,
  t,
}: {
  sheet: PlaceSheetState;
  overview: ReactNode;
  language: string;
  t: TranslationFn;
}) {
  const id = useId();
  const { tab } = sheet;
  return (
    <>
      <div
        role="tablist"
        aria-label={t('placeSheet.tabs')}
        className="sticky top-0 z-[2] -mx-4 flex gap-[6px] overflow-x-auto bg-m-sheetop px-4 py-[10px] [scrollbar-width:none]"
      >
        {PLACE_TABS.map((key) => {
          const on = tab === key;
          return (
            <button
              key={key}
              id={`${id}-${key}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={`${id}-panel`}
              onClick={() => sheet.setTab(key)}
              className={
                on
                  ? 'inline-flex flex-none items-center gap-[6px] rounded-full bg-m-act px-[13px] py-[7px] text-caption font-bold text-m-actfg'
                  : 'inline-flex flex-none items-center gap-[6px] rounded-full border border-m-rowbr bg-m-ic px-[13px] py-[7px] text-caption font-semibold text-m-muted'
              }
            >
              {t(PLACE_TAB_LABEL[key])}
              {sheet.counts[key] > 0 && <span className="opacity-70">{sheet.counts[key]}</span>}
            </button>
          );
        })}
      </div>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${tab}`} className="flex flex-col gap-3 pt-1">
        {sheet.empty[tab] ? (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center text-body text-m-muted">
            <span className="flex h-11 w-11 items-center justify-center rounded-[14px] border border-m-rowbr bg-m-ic">
              {createElement(PLACE_TAB_ICON[tab], { size: 22 })}
            </span>
            {t(PLACE_TAB_EMPTY[tab])}
          </div>
        ) : (
          <>
            {tab === 'overview' && (
              <>
                {overview}
                <MVisitsView state={sheet.visits} language={language} t={t} />
              </>
            )}
            {tab === 'notes' && <MOriginNotesView state={sheet.notes} t={t} />}
            {tab === 'activities' && <MPlaceActivitiesView state={sheet.activities} language={language} t={t} />}
            {tab === 'media' && sheet.entry && <MPlaceMediaView state={sheet.media} label={sheet.entry.name} t={t} />}
            {tab === 'history' && <MPlaceHistoryView state={sheet.history} language={language} folded={false} t={t} />}
          </>
        )}
      </div>
    </>
  );
}
