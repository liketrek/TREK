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
 * Place sections stay in reach while the detail cards scroll. Wrapping keeps
 * the options visible without a sideways gesture on narrow screens.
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
        className="sticky top-0 z-[2] -mx-1 flex flex-wrap gap-1 bg-m-sheetop px-1 py-2.5"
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
                  ? 'inline-flex min-h-10 max-w-full items-center gap-1 rounded-xl bg-m-act px-2.5 py-1 text-start text-caption font-semibold text-m-actfg'
                  : 'inline-flex min-h-10 max-w-full items-center gap-1 rounded-xl bg-m-ic px-2.5 py-1 text-start text-caption font-semibold text-m-muted'
              }
            >
              {t(PLACE_TAB_LABEL[key])}
              {sheet.counts[key] > 0 && (
                <span className="grid h-4 min-w-4 flex-none place-items-center rounded-full bg-m-sheetop px-1 text-caption tabular-nums leading-none text-m-ink">
                  {sheet.counts[key]}
                </span>
              )}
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
