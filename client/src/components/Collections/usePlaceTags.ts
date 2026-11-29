import type { PlacesLibraryDetailResponse } from '@trek/shared';
import { useMemo, useState } from 'react';

import { placesLibraryRepo, type OriginTagRef } from '../../repo/placesLibraryRepo';
import type { TranslationFn } from '../../types';
import { getApiErrorMessage } from '../../utils/apiError';
import { useToast } from '../shared/Toast';
import { originPairs } from './libraryPairs';
import { originName } from './originName';

export interface PlaceTag {
  id: number;
  name: string;
  color: string | null;
}

/** The tags one list or one trip gives the place, and the ones it could give. */
export interface TagGroup {
  key: string;
  kind: 'list' | 'trip';
  source: string;
  ref: OriginTagRef;
  assigned: PlaceTag[];
  available: PlaceTag[];
  canEdit: boolean;
}

const asTag = (x: { id: number; name: string; color?: string | null }): PlaceTag => ({
  id: x.id,
  name: x.name,
  color: x.color ?? null,
});

/** Every list and trip of the place with its tags: the lists first, then the trips. */
export function tagGroups(data: PlacesLibraryDetailResponse | null): TagGroup[] {
  const { trips, lists } = originPairs(data);
  return [
    ...lists.map(({ origin, detail }) => ({
      key: `list:${origin.collection_place_id}`,
      kind: 'list' as const,
      source: originName(origin),
      ref: {
        kind: 'list' as const,
        collection_id: origin.collection_id,
        collection_place_id: origin.collection_place_id,
      },
      assigned: detail.labels.map(asTag),
      available: detail.available_tags.map(asTag),
      canEdit: detail.can_edit_tags,
    })),
    ...trips.map(({ origin, detail }) => ({
      key: `trip:${origin.place_id}`,
      kind: 'trip' as const,
      source: originName(origin),
      ref: { kind: 'trip' as const, trip_id: origin.trip_id, place_id: origin.place_id },
      assigned: detail.tags.map(asTag),
      available: detail.available_tags.map(asTag),
      canEdit: detail.can_edit_tags,
    })),
  ];
}

/** Tags whose name holds the trimmed, case-folded query; all of them for an empty one. */
export function matchTags(tags: readonly PlaceTag[], query: string): PlaceTag[] {
  const q = query.trim().toLowerCase();
  return q ? tags.filter((tag) => tag.name.toLowerCase().includes(q)) : [...tags];
}

/**
 * The tags of a place, for the one place view on the desktop and the phone: each
 * list and each trip gives the place its own, which everyone in that list or trip
 * sees. Putting one on or taking it off, and making a new one from the search,
 * happen in the list or trip the group belongs to; one picker is open at a time.
 */
export function usePlaceTags({
  data,
  onChanged,
  t,
}: {
  data: PlacesLibraryDetailResponse | null;
  onChanged: () => void;
  t: TranslationFn;
}) {
  const toast = useToast();
  const groups = useMemo(() => tagGroups(data), [data]);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);

  const total = useMemo(() => {
    const names = new Set<string>();
    for (const g of groups) for (const tag of g.assigned) names.add(tag.name.toLowerCase());
    return names.size;
  }, [groups]);

  const open = groups.find((g) => g.key === openKey) ?? null;
  const matches = open ? matchTags(open.available, query) : [];
  const trimmed = query.trim();
  const canCreate =
    !!open && trimmed !== '' && !open.available.some((tag) => tag.name.toLowerCase() === trimmed.toLowerCase());

  const run = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      onChanged();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('common.error')));
    } finally {
      setBusy(false);
    }
  };

  const toggle = (group: TagGroup, tagId: number) =>
    run(() => {
      const ids = group.assigned.map((tag) => tag.id);
      const next = ids.includes(tagId) ? ids.filter((id) => id !== tagId) : [...ids, tagId];
      return placesLibraryRepo.setOriginTags(group.ref, next);
    });

  /** The typed name as a new tag of the open group's list or trip, put straight on the place. */
  const createAndAdd = () =>
    run(async () => {
      if (!open || !trimmed) return;
      const tag = await placesLibraryRepo.createOriginTag(open.ref, { name: trimmed });
      setQuery('');
      await placesLibraryRepo.setOriginTags(open.ref, [...open.assigned.map((x) => x.id), tag.id]);
    });

  const openPicker = (key: string | null) => {
    setOpenKey(key);
    setQuery('');
  };

  return { groups, total, openKey, openPicker, query, setQuery, matches, canCreate, toggle, createAndAdd, busy };
}

export type PlaceTagsState = ReturnType<typeof usePlaceTags>;
