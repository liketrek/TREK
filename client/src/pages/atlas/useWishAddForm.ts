import { getIntlLanguage } from '@trek/shared';
import { useState } from 'react';
import type { AtlasGlobeState } from './useAtlasGlobe';
import { useGlobePlaceSearch } from './useGlobePlaceSearch';

/**
 * The add-a-wish form of the Atlas hub, for the desktop card and the phone
 * sheet alike: the place search, the year and month picked, the month names in
 * the reader's language, and taking what was typed as a plain name.
 */
export function useWishAddForm(s: AtlasGlobeState) {
  const b = s.bucketState;
  const lang = getIntlLanguage(s.language);
  const [query, setQuery] = useState('');
  const { placeHits, placesLoading } = useGlobePlaceSearch(query, s.placeLang);
  const months = Array.from({ length: 12 }, (_, i) => new Date(2000, i).toLocaleString(lang, { month: 'short' }));

  const takeName = () => {
    const name = query.trim();
    if (!name) return;
    b.setBucketForm({ ...b.bucketForm, name, lat: '', lng: '', address: undefined });
    setQuery('');
  };

  return {
    b,
    query,
    setQuery,
    placeHits,
    placesLoading,
    picked: !!b.bucketForm.name,
    thisYear: new Date().getFullYear(),
    year: b.bucketPoiYear,
    month: b.bucketPoiMonth,
    months,
    takeName,
  };
}
