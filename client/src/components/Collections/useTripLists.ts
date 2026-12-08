import type { Place, TripCollectionLayerPlace } from '@trek/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useCollectionStore } from '../../store/collectionStore';
import { tripCollectionsEntry, useTripCollectionsStore, watchTripCollections } from '../../store/tripCollectionsStore';
import { useTripStore } from '../../store/tripStore';
import type { TranslationFn } from '../../types';
import { getApiErrorMessage } from '../../utils/apiError';
import { SAVED_PLACE_POI_CATEGORY, type Poi } from '../Map/poiCategories';
import { useToast } from '../shared/Toast';

const SAVED_PREFIX = 'saved:';
const NO_POIS: Poi[] = [];
const LAYER_SETTLE_MS = 250;

/** What the server matches a saved place against a trip place by. */
function placeMatchKey(p: Place): string {
  return [p.id, p.name, p.lat, p.lng, p.google_place_id, p.google_ftid, p.osm_id].join('|');
}

/** The lists shown on a trip's map, remembered per trip on this device; the layer starts off. */
function shownKey(tripId: number): string {
  return `trek:tripListsShown:${tripId}`;
}

function readShown(tripId: number): number[] {
  try {
    const raw = window.localStorage.getItem(shownKey(tripId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((n): n is number => Number.isSafeInteger(n)) : [];
  } catch {
    // Storage blocked or broken: nothing shown, which is the start anyway.
    return [];
  }
}

function writeShown(tripId: number, ids: number[]): void {
  try {
    window.localStorage.setItem(shownKey(tripId), JSON.stringify(ids));
  } catch {
    // Storage blocked: the choice lasts until the page closes.
  }
}

/** A saved place as a pin of the map's POI layer, in its list's colour and symbol. */
export function savedPlacePoi(
  place: TripCollectionLayerPlace,
  look: { color?: string | null; icon?: string | null }
): Poi {
  return {
    osm_id: `${SAVED_PREFIX}${place.id}`,
    name: place.name,
    lat: place.lat,
    lng: place.lng,
    category: SAVED_PLACE_POI_CATEGORY,
    poi_type: SAVED_PLACE_POI_CATEGORY,
    address: null,
    website: null,
    phone: null,
    opening_hours: null,
    cuisine: null,
    source: 'list',
    ...(look.color ? { color: look.color } : {}),
    ...(look.icon ? { icon: look.icon } : {}),
  };
}

/** The saved place a pin stands for, or null for any other POI. */
export function savedPlaceIdOf(poi: Pick<Poi, 'osm_id'>): number | null {
  if (!poi.osm_id.startsWith(SAVED_PREFIX)) return null;
  const id = Number(poi.osm_id.slice(SAVED_PREFIX.length));
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * The lists a trip draws on (PLC-15) and their places on its map (PLC-16), for
 * the desktop stage and the phone's map: which lists are linked, linking and
 * unlinking one, which of them the map shows (off at first, remembered per trip
 * on this device), their places not yet in the trip as pins, and taking one of
 * them into the trip. Who may see a list is the list's own sharing; the server
 * leaves out every list the reader cannot open.
 */
export function useTripLists({ tripId, canEdit, t }: { tripId: number; canEdit: boolean; t: TranslationFn }) {
  const toast = useToast();
  const entry = useTripCollectionsStore((s) => tripCollectionsEntry(s, tripId));
  const load = useTripCollectionsStore((s) => s.load);
  const loadLayer = useTripCollectionsStore((s) => s.loadLayer);
  const linkList = useTripCollectionsStore((s) => s.link);
  const unlinkList = useTripCollectionsStore((s) => s.unlink);
  const lists = useCollectionStore((s) => s.collections);
  const loadLists = useCollectionStore((s) => s.loadAll);
  const copyToTrip = useCollectionStore((s) => s.copyToTrip);
  const refreshPlaces = useTripStore((s) => s.refreshPlaces);
  const [shown, setShown] = useState<number[]>(() => readShown(tripId));
  const [pending, setPending] = useState<{ id: number; name: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => watchTripCollections(), []);
  useEffect(() => {
    load(tripId).catch(() => {
      // Offline or without the addon: no lists to offer.
      return undefined;
    });
  }, [tripId, load]);

  const links = useMemo(() => entry?.links ?? [], [entry]);
  // Only what is still linked counts as shown, so an unlinked list leaves the map too.
  const visible = useMemo(() => shown.filter((id) => links.some((l) => l.collection_id === id)), [shown, links]);
  const layer = entry?.layer ?? null;

  // The server decides which saved places the trip has already, so the layer is read
  // again on mount and whenever a trip place comes, goes or moves.
  const tripPlaces = useTripStore((s) => s.places);
  const placesKey = useMemo(() => tripPlaces.map(placeMatchKey).join(';'), [tripPlaces]);
  const showsLayer = visible.length > 0;
  useEffect(() => {
    if (!showsLayer) return;
    const timer = setTimeout(() => {
      const held = !!tripCollectionsEntry(useTripCollectionsStore.getState(), tripId)?.layer;
      loadLayer(tripId).catch((err: unknown) => {
        // A layer already on the map stays as it was, offline or refused, until the next read.
        if (!held) toast.error(getApiErrorMessage(err, t('common.error')));
      });
    }, LAYER_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [showsLayer, placesKey, tripId, loadLayer, toast, t]);

  const lookOf = useMemo(() => new Map(lists.map((c) => [c.id, { color: c.color, icon: c.icon }])), [lists]);
  const pois = useMemo(() => {
    if (!layer || visible.length === 0) return NO_POIS;
    const on = new Set(visible);
    return layer
      .filter((p) => on.has(p.collection_id) && !p.in_trip)
      .map((p) =>
        savedPlacePoi(p, lookOf.get(p.collection_id) ?? links.find((l) => l.collection_id === p.collection_id) ?? {})
      );
  }, [layer, visible, lookOf, links]);

  const toggle = useCallback(
    (collectionId: number) => {
      const next = visible.includes(collectionId)
        ? visible.filter((id) => id !== collectionId)
        : [...visible, collectionId];
      setShown(next);
      writeShown(tripId, next);
    },
    [visible, tripId]
  );

  /** A tap on a pin: a saved place asks to be taken into the trip; any other POI is not ours. */
  const claim = useCallback(
    (poi: Poi): boolean => {
      const id = savedPlaceIdOf(poi);
      if (id === null) return false;
      if (canEdit) setPending({ id, name: poi.name });
      return true;
    },
    [canEdit]
  );

  const run = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('common.error')));
    } finally {
      setBusy(false);
    }
  };

  /** The pending saved place into the trip, its own notes left behind (they stay the reader's). */
  const addPending = () =>
    run(async () => {
      if (!pending) return;
      const res = await copyToTrip(tripId, [pending.id]);
      setPending(null);
      if (res.copied > 0) toast.success(t('tripLists.added', { name: pending.name }));
      else toast.info(t('tripLists.alreadyInTrip', { name: pending.name }));
      await Promise.all([refreshPlaces(tripId), loadLayer(tripId)]);
    });

  const link = (collectionId: number) =>
    run(async () => {
      await linkList(tripId, collectionId);
      // A list linked from here is one the reader wants to see.
      const next = [...visible, collectionId];
      setShown(next);
      writeShown(tripId, next);
    });
  const unlink = (collectionId: number) => run(() => unlinkList(tripId, collectionId));

  const linkable = useMemo(() => lists.filter((c) => !links.some((l) => l.collection_id === c.id)), [lists, links]);

  return {
    links,
    canLink: !!entry?.canLink,
    visible,
    pois,
    toggle,
    claim,
    pending,
    cancelPending: () => setPending(null),
    addPending,
    busy,
    linkable,
    /** Reads the reader's lists the first time the picker opens. */
    loadLinkable: () => {
      if (lists.length === 0)
        loadLists().catch((err: unknown) => toast.error(getApiErrorMessage(err, t('common.error'))));
    },
    link,
    unlink,
    lookOf,
  };
}
