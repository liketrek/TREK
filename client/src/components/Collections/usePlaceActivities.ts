import type {
  PlaceActivity,
  PlaceActivityCandidate,
  PlaceLibraryActivitiesResponse,
  PlacesLibraryEntry,
  PlacesLibraryKind,
} from '@trek/shared';
import { useCallback, useEffect, useState } from 'react';

import { placeActivitiesRepo } from '../../repo/placeActivitiesRepo';
import type { TranslationFn } from '../../types';
import { getApiErrorMessage } from '../../utils/apiError';
import { placesPath } from '../../utils/placesRoutes';
import { useToast } from '../shared/Toast';

type Source = PlaceLibraryActivitiesResponse['sources'][number];

/** The open entry's first origin, which the activities route reads through like the detail route. */
function originKey(entry: PlacesLibraryEntry | null): string | null {
  const o = entry?.origins[0];
  if (!o) return null;
  return o.kind === 'trip' ? `trip:${o.place_id}` : `list:${o.collection_place_id}`;
}

/** Where an activity opens: its booking or tour in the trip, or the list the tour is kept in. */
export function activityHref(activity: Pick<PlaceActivity, 'target'>): string {
  const t = activity.target;
  if (t.kind === 'reservation') return `/trips/${t.trip_id}?booking=${t.reservation_id}`;
  if (t.kind === 'tour') return `/trips/${t.trip_id}?tour=${t.tour_id}`;
  return placesPath(t.collection_id);
}

/** A source's candidates with the source they would be linked to. */
export interface SourceCandidates {
  source: Source;
  candidates: PlaceActivityCandidate[];
}

/**
 * The tours and bookings of a place of All places (PLC-18), for the desktop and
 * the phone sheet: what is linked to it in each trip and list the reader can open
 * (said ones and the ones that already point at the place), opening one where it
 * lives, linking another of the same trip or list, and taking a link off again.
 * Who may link follows the trip's or the list's own rights.
 */
export function usePlaceActivities({ entry, t }: { entry: PlacesLibraryEntry | null; t: TranslationFn }) {
  const toast = useToast();
  const key = originKey(entry);
  const [data, setData] = useState<{ key: string; res: PlaceLibraryActivitiesResponse } | null>(null);
  const [seq, setSeq] = useState(0);
  const [picking, setPicking] = useState<SourceCandidates[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!key) return;
    const [kind, id] = key.split(':');
    const ctrl = new AbortController();
    placeActivitiesRepo
      .libraryEntry(kind as PlacesLibraryKind, Number(id), ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted) setData({ key, res });
      })
      // Nothing to show is what a failed read looks like too.
      .catch(() => {
        if (!ctrl.signal.aborted) setData({ key, res: { activities: [], sources: [] } });
      });
    return () => ctrl.abort();
  }, [key, seq]);

  const current = data && data.key === key ? data.res : null;
  const linkable = (current?.sources ?? []).filter((s) => s.can_link);
  const reload = useCallback(() => setSeq((n) => n + 1), []);

  const run = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      reload();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('common.error')));
    } finally {
      setBusy(false);
    }
  };

  /** Reads what could be linked, for every trip and list the reader may link in. */
  const openPicker = () =>
    run(async () => {
      const lists = await Promise.all(
        linkable.map(async (s) => {
          const res =
            s.source.kind === 'trip'
              ? await placeActivitiesRepo.tripCandidates(s.source.trip_id, s.source.place_id)
              : await placeActivitiesRepo.savedCandidates(s.source.collection_place_id);
          return { source: s, candidates: res.candidates };
        })
      );
      setPicking(lists);
    });

  const link = (source: Source, candidate: PlaceActivityCandidate) =>
    run(async () => {
      const target = candidate.target;
      if (source.source.kind === 'trip') {
        // A trip place takes the trip's bookings and tours; a list's tour never reaches it.
        if (target.kind === 'reservation') {
          await placeActivitiesRepo.linkTrip(source.source.trip_id, source.source.place_id, {
            reservation_id: target.reservation_id,
          });
        } else if (target.kind === 'tour') {
          await placeActivitiesRepo.linkTrip(source.source.trip_id, source.source.place_id, {
            tour_id: target.tour_id,
          });
        }
      } else if (target.kind === 'collection_tour') {
        await placeActivitiesRepo.linkSaved(source.source.collection_place_id, target.collection_tour_id);
      }
      setPicking(null);
    });

  const unlink = (activity: PlaceActivity) => run(() => placeActivitiesRepo.unlink(activity));

  return {
    activities: current?.activities ?? [],
    canLink: linkable.length > 0,
    picking,
    closePicker: () => setPicking(null),
    openPicker,
    link,
    unlink,
    busy,
  };
}
