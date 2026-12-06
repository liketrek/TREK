import type {
  PlaceActivity,
  PlaceActivitySource,
  PlaceLibraryActivitySource,
  PlacesLibraryKind,
  TripPlaceActivityLinkRequest,
} from '@trek/shared';
import { create } from 'zustand';

import { addListener, removeListener } from '../api/websocket';
import { placeActivitiesRepo } from '../repo/placeActivitiesRepo';
import { onSessionAccountChange, trackAccountRequest } from '../sync/authGate';
import { useAuthStore } from './authStore';

/**
 * The bookings and tours a place is about (PLC-18), as the server answered
 * for the signed-in account: per trip place, per saved place and per entry of
 * All places. Keyed by account, because what each person sees follows their
 * own rights. A `placeActivities:changed` push reads again what the store
 * holds for that trip place (and the entries it is an origin of); a
 * `collections:updated` push does the same for the saved places of that list.
 */

export interface PlaceActivitiesEntry {
  activities: PlaceActivity[];
  /** Whether the reader may link more: on this place, or for an entry on any of its origins. */
  canLink: boolean;
  /** For an entry of All places: its origins and whether each takes links. Empty otherwise. */
  sources: PlaceLibraryActivitySource[];
}

/** Which place an entry of the store belongs to. */
export type PlaceActivitiesTarget =
  | { kind: 'trip'; tripId: number; placeId: number }
  | { kind: 'list'; collectionPlaceId: number }
  | { kind: 'entry'; entryKind: PlacesLibraryKind; id: number };

interface PlaceActivitiesState {
  entries: Record<string, PlaceActivitiesEntry>;
  /** Reads the activities of a trip place, a saved place or an entry. Online only; throws when refused or offline. */
  load: (target: PlaceActivitiesTarget) => Promise<PlaceActivitiesEntry>;
  /** Links a booking or tour of the trip to the trip place. */
  linkTrip: (tripId: number, placeId: number, body: TripPlaceActivityLinkRequest) => Promise<void>;
  /** Links a tour kept in the list to the saved place. */
  linkSaved: (collectionPlaceId: number, collectionTourId: number) => Promise<void>;
  /** Takes the link of an activity off the place it was linked to; the booking or tour stays. */
  unlink: (activity: Pick<PlaceActivity, 'source' | 'target'>) => Promise<void>;
}

function targetKey(target: PlaceActivitiesTarget): string {
  const user = useAuthStore.getState().user?.id ?? 'anon';
  if (target.kind === 'trip') return `${user}:trip:${target.tripId}:${target.placeId}`;
  if (target.kind === 'list') return `${user}:list:${target.collectionPlaceId}`;
  return `${user}:entry:${target.entryKind}:${target.id}`;
}

/** The store entry of the place a source names. */
function sourceTarget(source: PlaceActivitySource): PlaceActivitiesTarget {
  return source.kind === 'trip'
    ? { kind: 'trip', tripId: source.trip_id, placeId: source.place_id }
    : { kind: 'list', collectionPlaceId: source.collection_place_id };
}

/** The targets the store holds, read back from their keys, for the signed-in account. */
function heldTargets(entries: Record<string, PlaceActivitiesEntry>): PlaceActivitiesTarget[] {
  const prefix = `${useAuthStore.getState().user?.id ?? 'anon'}:`;
  return Object.keys(entries).flatMap((key): PlaceActivitiesTarget[] => {
    if (!key.startsWith(prefix)) return [];
    const [kind, a, b] = key.slice(prefix.length).split(':');
    if (kind === 'trip') return [{ kind: 'trip', tripId: Number(a), placeId: Number(b) }];
    if (kind === 'list') return [{ kind: 'list', collectionPlaceId: Number(a) }];
    if (kind === 'entry' && (a === 'trip' || a === 'list')) return [{ kind: 'entry', entryKind: a, id: Number(b) }];
    return [];
  });
}

export const usePlaceActivitiesStore = create<PlaceActivitiesState>((set, get) => {
  const put = (
    target: PlaceActivitiesTarget,
    entry: PlaceActivitiesEntry,
    isCurrent: () => boolean
  ): PlaceActivitiesEntry => {
    if (!isCurrent()) return { activities: [], canLink: false, sources: [] };
    set((state) => ({ entries: { ...state.entries, [targetKey(target)]: entry } }));
    return entry;
  };
  /** After a write: the place it changed, and every entry of All places held that has it as an origin. */
  const refreshAround = async (place: PlaceActivitiesTarget) => {
    const entries = get().entries;
    const around = heldTargets(entries).filter(
      (target) =>
        target.kind === 'entry' &&
        (entries[targetKey(target)]?.sources.some((origin) => isPlace(origin.source, place)) ?? false)
    );
    await Promise.all(around.map((target) => get().load(target)));
  };

  return {
    entries: {},

    load: async (target) => {
      const isCurrent = trackAccountRequest();
      if (target.kind === 'trip') {
        const { activities, can_link } = await placeActivitiesRepo.tripPlace(target.tripId, target.placeId);
        return put(target, { activities, canLink: can_link, sources: [] }, isCurrent);
      }
      if (target.kind === 'list') {
        const { activities, can_link } = await placeActivitiesRepo.savedPlace(target.collectionPlaceId);
        return put(target, { activities, canLink: can_link, sources: [] }, isCurrent);
      }
      const { activities, sources } = await placeActivitiesRepo.libraryEntry(target.entryKind, target.id);
      return put(target, { activities, canLink: sources.some((origin) => origin.can_link), sources }, isCurrent);
    },

    linkTrip: async (tripId, placeId, body) => {
      const isCurrent = trackAccountRequest();
      const { activities, can_link } = await placeActivitiesRepo.linkTrip(tripId, placeId, body);
      if (!isCurrent()) return;
      const place = { kind: 'trip', tripId, placeId } as const;
      put(place, { activities, canLink: can_link, sources: [] }, isCurrent);
      await refreshAround(place);
    },

    linkSaved: async (collectionPlaceId, collectionTourId) => {
      const isCurrent = trackAccountRequest();
      const { activities, can_link } = await placeActivitiesRepo.linkSaved(collectionPlaceId, collectionTourId);
      if (!isCurrent()) return;
      const place = { kind: 'list', collectionPlaceId } as const;
      put(place, { activities, canLink: can_link, sources: [] }, isCurrent);
      await refreshAround(place);
    },

    unlink: async (activity) => {
      const isCurrent = trackAccountRequest();
      const { activities, can_link } = await placeActivitiesRepo.unlink(activity);
      if (!isCurrent()) return;
      const place = sourceTarget(activity.source);
      put(place, { activities, canLink: can_link, sources: [] }, isCurrent);
      await refreshAround(place);
    },
  };
});

onSessionAccountChange(() => usePlaceActivitiesStore.setState({ entries: {} }));

/** Whether an origin of an entry is the trip place or saved place `place`. */
function isPlace(source: PlaceActivitySource, place: PlaceActivitiesTarget): boolean {
  if (source.kind === 'trip') return place.kind === 'trip' && place.placeId === source.place_id;
  return place.kind === 'list' && place.collectionPlaceId === source.collection_place_id;
}

/** The store's entry for the signed-in account, if it holds one. */
export function placeActivitiesEntry(
  state: Pick<PlaceActivitiesState, 'entries'>,
  target: PlaceActivitiesTarget
): PlaceActivitiesEntry | undefined {
  return state.entries[targetKey(target)];
}

/** Whether a held target is touched by a push: the trip place `placeId`, or the list `collectionId`. */
function touched(
  target: PlaceActivitiesTarget,
  entry: PlaceActivitiesEntry | undefined,
  push: { placeId?: number; collectionId?: number }
): boolean {
  if (target.kind === 'trip') return target.placeId === push.placeId;
  if (target.kind === 'list') {
    return (
      entry?.activities.some(
        (activity) => activity.source.kind === 'list' && activity.source.collection_id === push.collectionId
      ) ?? false
    );
  }
  return (
    entry?.sources.some(({ source }) =>
      source.kind === 'trip' ? source.place_id === push.placeId : source.collection_id === push.collectionId
    ) ?? false
  );
}

const positiveId = (value: unknown): number | undefined => {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
};

/**
 * Applies `placeActivities:changed` (a trip place's links changed) and
 * `collections:updated` (something in a list changed, its saved places'
 * links among it): reads again every held trip place, saved place and entry
 * the push touches. A saved place the store holds without any activity is
 * read again on every push of any list, since nothing says which list it is on.
 * Returns the function that stops listening.
 */
export function watchPlaceActivities(): () => void {
  const onEvent = (event: Record<string, unknown>) => {
    if (event?.type !== 'placeActivities:changed' && event?.type !== 'collections:updated') return;
    const push: { placeId?: number; collectionId?: number } =
      event.type === 'placeActivities:changed'
        ? { placeId: positiveId(event.placeId) }
        : { collectionId: positiveId(event.collectionId) };
    if (push.placeId === undefined && push.collectionId === undefined) return;
    const store = usePlaceActivitiesStore.getState();
    for (const target of heldTargets(store.entries)) {
      const entry = placeActivitiesEntry(store, target);
      const unknownList = target.kind === 'list' && push.collectionId !== undefined && !entry?.activities.length;
      if (!unknownList && !touched(target, entry, push)) continue;
      void store.load(target).catch(() => {
        // Offline or refused: the store keeps the last answer until the next read.
        return undefined;
      });
    }
  };
  addListener(onEvent);
  return () => removeListener(onEvent);
}
