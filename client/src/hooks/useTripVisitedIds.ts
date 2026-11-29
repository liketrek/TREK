import { useEffect, useMemo } from 'react';

import { tripVisitedEntry, usePlaceVisitsStore, watchPlaceVisits } from '../store/placeVisitsStore';

/**
 * The places of a trip the reader confirmed a visit at (PLC-23), there or at the
 * same place elsewhere, for the "visited" choice of the place list and the map.
 * Read when the trip opens and again whenever a visit changes; offline it stays
 * empty, so the choice simply is not offered.
 */
export function useTripVisitedIds(tripId: number | null | undefined): ReadonlySet<number> {
  const entry = usePlaceVisitsStore((s) => tripVisitedEntry(s, tripId));
  const load = usePlaceVisitsStore((s) => s.loadTripVisited);

  useEffect(() => watchPlaceVisits(), []);
  useEffect(() => {
    if (tripId == null) return;
    load(tripId).catch(() => {
      // Offline or without access: no visited places to offer.
      return undefined;
    });
  }, [tripId, load]);

  const ids = entry?.placeIds;
  return useMemo(() => new Set(ids ?? []), [ids]);
}
