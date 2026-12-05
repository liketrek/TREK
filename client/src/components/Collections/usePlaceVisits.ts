import type { PlaceVisitsForPlaceResponse, PlacesLibraryEntry, PlacesLibraryKind } from '@trek/shared';
import { useEffect, useState } from 'react';

import { placeVisitsRepo } from '../../repo/placeVisitsRepo';

/** The open entry's own origin the visits are read through: its first trip place or saved place. */
function originKey(entry: PlacesLibraryEntry | null): string | null {
  const o = entry?.origins[0];
  if (!o) return null;
  return o.kind === 'trip' ? `trip:${o.place_id}` : `list:${o.collection_place_id}`;
}

/**
 * A trip place as the one-origin entry the visits are read through, so the
 * planner shows the same history as All places.
 */
export function tripPlaceEntry(
  trip: { id: number; title: string; start_date?: string | null; end_date?: string | null },
  place: { id: number; name: string; address?: string | null; lat?: number | null; lng?: number | null }
): PlacesLibraryEntry {
  return {
    key: `trip:${place.id}`,
    name: place.name,
    address: place.address ?? null,
    lat: place.lat ?? null,
    lng: place.lng ?? null,
    category: null,
    image_url: null,
    updated_at: null,
    origins: [
      {
        kind: 'trip',
        trip_id: trip.id,
        trip_title: trip.title,
        trip_start: trip.start_date ?? null,
        trip_end: trip.end_date ?? null,
        place_id: place.id,
        can_edit: true,
        read_only: false,
      },
    ],
  };
}

const NONE: PlaceVisitsForPlaceResponse = { visits: [], visit_count: 0, last_visit: null };

/**
 * A place's visits (PLC-10), for the sheets of All places and the planner. A
 * visit is nothing anyone enters: a place planned on a day of a trip that has
 * passed counts as visited, so this only reads what the trips say. Online only;
 * offline, or without visits, there is simply nothing to show.
 */
export function usePlaceVisits({ entry }: { entry: PlacesLibraryEntry | null }) {
  const [data, setData] = useState<{ key: string; res: PlaceVisitsForPlaceResponse } | null>(null);
  const key = originKey(entry);

  useEffect(() => {
    if (!key) return;
    const [kind, id] = key.split(':');
    const ctrl = new AbortController();
    placeVisitsRepo
      .forPlace(kind as PlacesLibraryKind, Number(id), ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted) setData({ key, res });
      })
      // No history to show is what a failed read looks like too.
      .catch(() => {
        if (!ctrl.signal.aborted) setData({ key, res: NONE });
      });
    return () => ctrl.abort();
  }, [key]);

  const current = data && data.key === key ? data.res : null;
  return {
    visits: current?.visits ?? [],
    count: current?.visit_count ?? 0,
    lastVisit: current?.last_visit ?? null,
    loading: key !== null && current === null,
  };
}
