import { X } from 'lucide-react';
import React, { createElement, useId } from 'react';
import type { TranslationFn } from '../../types';
import { OriginNotesView } from './OriginNotesSection';
import { PlaceActivitiesView } from './PlaceActivitiesSection';
import { PlaceHistoryView } from './PlaceHistorySection';
import { PlaceMediaView } from './PlaceMediaSection';
import { PLACE_TAB_EMPTY, PLACE_TAB_ICON, PLACE_TAB_LABEL, PLACE_TABS, type PlaceSheetState } from './usePlaceSheet';
import { VisitsView } from './VisitsSection';

/**
 * The tabs of the one place view on the desktop: the overview (where the place
 * is kept, its tags, its visits), then its notes, tours and bookings, pictures
 * and files, and its changes, each tab counting what it holds. The overview's
 * first part comes from the caller, the rest is the same wherever it opens.
 */
export default function PlaceSheetTabs({
  sheet,
  overview,
  language,
  onClose,
  t,
}: {
  sheet: PlaceSheetState;
  overview: React.ReactNode;
  language: string;
  /** The dialog's close, at the top end of the tabs wherever the place opened from. */
  onClose: () => void;
  t: TranslationFn;
}): React.ReactElement {
  const id = useId();
  const { tab } = sheet;
  return (
    <div className="place-main">
      <div className="place-tabbar">
        <div className="place-tabs" role="tablist" aria-label={t('placeSheet.tabs')}>
          {PLACE_TABS.map((key) => (
            <button
              key={key}
              id={`${id}-${key}`}
              type="button"
              role="tab"
              aria-selected={tab === key}
              aria-controls={`${id}-panel`}
              onClick={() => sheet.setTab(key)}
              className="place-tab"
            >
              {t(PLACE_TAB_LABEL[key])}
              {sheet.counts[key] > 0 && <span className="place-tab-count">{sheet.counts[key]}</span>}
            </button>
          ))}
        </div>
        <button type="button" onClick={onClose} aria-label={t('common.close')} className="place-icon-btn place-close">
          <X size={16} />
        </button>
      </div>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${tab}`} className="place-panel">
        {sheet.empty[tab] ? (
          <div className="place-empty">
            <span className="place-empty-ico">{createElement(PLACE_TAB_ICON[tab], { size: 22 })}</span>
            {t(PLACE_TAB_EMPTY[tab])}
          </div>
        ) : (
          <>
            {tab === 'overview' && (
              <>
                {overview}
                <VisitsView state={sheet.visits} language={language} t={t} />
              </>
            )}
            {tab === 'notes' && <OriginNotesView state={sheet.notes} t={t} />}
            {tab === 'activities' && <PlaceActivitiesView state={sheet.activities} language={language} t={t} />}
            {tab === 'media' && sheet.entry && <PlaceMediaView state={sheet.media} label={sheet.entry.name} t={t} />}
            {tab === 'history' && <PlaceHistoryView state={sheet.history} language={language} folded={false} t={t} />}
          </>
        )}
      </div>
    </div>
  );
}
