import type { PlacesLibraryDetailResponse } from '@trek/shared';
import { History, Images, LayoutGrid, NotebookPen, Ticket, type LucideIcon } from 'lucide-react';
import { useCallback, useState } from 'react';

import type { TranslationFn } from '../../types';
import { useOriginNotes } from './useOriginNotes';
import { usePlaceActivities } from './usePlaceActivities';
import { usePlaceHistory } from './usePlaceHistory';
import { usePlaceMedia } from './usePlaceMedia';
import { usePlaceVisits } from './usePlaceVisits';

export type PlaceTab = 'overview' | 'notes' | 'activities' | 'media' | 'history';

export const PLACE_TABS: readonly PlaceTab[] = ['overview', 'notes', 'activities', 'media', 'history'];

/** The key of the word a tab carries, and of what it says when empty (read by lint:i18n-keys as key builders). */
const tabLabelKey = (tab: PlaceTab): string => `placeSheet.tab.${tab}`;
const tabEmptyKey = (tab: PlaceTab): string => `placeSheet.empty.${tab}`;

/** The word each tab carries. */
export const PLACE_TAB_LABEL = Object.fromEntries(PLACE_TABS.map((tab) => [tab, tabLabelKey(tab)])) as Record<
  PlaceTab,
  string
>;

/** The symbol each tab shows when it is empty, on the desktop and the phone alike. */
export const PLACE_TAB_ICON: Record<PlaceTab, LucideIcon> = {
  overview: LayoutGrid,
  notes: NotebookPen,
  activities: Ticket,
  media: Images,
  history: History,
};

/** What an empty tab says instead of its part; the overview is never empty. */
export const PLACE_TAB_EMPTY = Object.fromEntries(
  PLACE_TABS.map((tab) => [tab, tab === 'overview' ? '' : tabEmptyKey(tab)])
) as Record<PlaceTab, string>;

/**
 * Everything the one place view shows beside the place itself, for the desktop
 * dialog and the phone sheet, whether it opened from All places or from a list:
 * the visits, the notes of every trip and list, the linked tours and bookings,
 * the pictures and files, the change history, and which tab is open. Each part
 * is read once here, so a tab can show how much it holds before it is opened.
 */
export function usePlaceSheet({
  data,
  onChanged,
  t,
}: {
  data: PlacesLibraryDetailResponse | null;
  /** Something of the place was saved: read it again. */
  onChanged: () => void;
  t: TranslationFn;
}) {
  const entry = data?.entry ?? null;
  const visits = usePlaceVisits({ entry });
  const notes = useOriginNotes({ data, onSaved: onChanged, t });
  const activities = usePlaceActivities({ entry, t });
  // Each reading of the place, after a save here or a remote change, refreshes these two as well.
  const history = usePlaceHistory(entry, data);
  const media = usePlaceMedia(entry, t, onChanged, data);
  // The tab is picked for one place: another place starts on its overview.
  const key = entry?.key ?? null;
  const [picked, setPicked] = useState<{ key: string | null; tab: PlaceTab }>({ key, tab: 'overview' });
  const tab = picked.key === key ? picked.tab : 'overview';
  const setTab = useCallback((next: PlaceTab) => setPicked({ key, tab: next }), [key]);

  const counts: Record<PlaceTab, number> = {
    overview: 0,
    notes: notes.notes.length,
    activities: activities.activities.length,
    media: media.photos.length + media.files.length,
    history: history.entries.length,
  };
  /** A tab with nothing in it and nothing to add shows a quiet empty state instead. */
  const empty: Record<PlaceTab, boolean> = {
    overview: false,
    notes: counts.notes === 0 && notes.targets.length === 0,
    activities: counts.activities === 0 && !activities.canLink,
    media: counts.media === 0 && media.targets.length === 0,
    history: counts.history === 0,
  };

  return { entry, tab, setTab, counts, empty, visits, notes, activities, history, media };
}

export type PlaceSheetState = ReturnType<typeof usePlaceSheet>;
