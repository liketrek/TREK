import { useState } from 'react';

import { usePlaceLanguage } from '../../hooks/usePlaceLanguage';
import { type MapMatch, searchMapSpots } from '../../repo/mapMatchRepo';

/**
 * A small map search that only looks for a position (#2837). It backs the
 * "find the position" row in the place editors that have no search of their own:
 * nothing is written until the reader picks a hit, and the pick hands back only
 * coordinates and an address, so a typed name or a custom note stays as it was.
 * Desktop and phone render their own markup over it.
 */
export function useLocationSearch(onPick: (spot: MapMatch) => void) {
  const placeLang = usePlaceLanguage();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MapMatch[]>([]);
  const [searching, setSearching] = useState(false);
  // An empty answer has to say so; a list that just stays closed reads as a broken button.
  const [noResults, setNoResults] = useState(false);

  const search = async () => {
    if (!query.trim() || searching) return;
    setSearching(true);
    setNoResults(false);
    try {
      const spots = await searchMapSpots(query, placeLang);
      setResults(spots);
      setNoResults(spots.length === 0);
    } catch {
      setResults([]);
      setNoResults(true);
    } finally {
      setSearching(false);
    }
  };

  const reset = () => {
    setQuery('');
    setResults([]);
    setNoResults(false);
  };

  const pick = (spot: MapMatch) => {
    onPick(spot);
    reset();
  };

  return { query, setQuery, results, searching, noResults, search, pick, reset };
}
