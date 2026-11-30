import type { PlacesLibraryDetailResponse, PlacesLibraryInfo } from '@trek/shared';
import { useMemo, useState } from 'react';

import { placesLibraryRepo, type PlaceDetailsPatch } from '../../repo/placesLibraryRepo';
import type { TranslationFn } from '../../types';
import { getApiErrorMessage } from '../../utils/apiError';
import { useToast } from '../shared/Toast';
import { originPairs } from './libraryPairs';
import { originName } from './originName';

/** A trip or list of the place whose copy the reader may change. */
export interface EditTarget {
  key: string;
  kind: 'trip' | 'list';
  source: string;
  ref: { kind: 'trip'; trip_id: number; place_id: number } | { kind: 'list'; collection_place_id: number };
  info: PlacesLibraryInfo;
}

/** Every copy of the place the reader may edit: its lists first, then its trips; an edit starts from the first. */
export function editTargets(data: PlacesLibraryDetailResponse | null): EditTarget[] {
  const { trips, lists } = originPairs(data);
  return [
    // A list says whether the reader may change its places; a trip says it is read only.
    ...lists
      .filter((p) => p.origin.can_edit)
      .map((p) => ({
        key: `list:${p.origin.collection_place_id}`,
        kind: 'list' as const,
        source: originName(p.origin),
        ref: { kind: 'list' as const, collection_place_id: p.origin.collection_place_id },
        info: p.detail.info,
      })),
    ...trips
      .filter((p) => !p.origin.read_only)
      .map((p) => ({
        key: `trip:${p.origin.place_id}`,
        kind: 'trip' as const,
        source: originName(p.origin),
        ref: { kind: 'trip' as const, trip_id: p.origin.trip_id, place_id: p.origin.place_id },
        info: p.detail.info,
      })),
  ];
}

interface Draft {
  name: string;
  categoryId: number | null;
  address: string;
  lat: string;
  lng: string;
  description: string;
}

function draftOf(info: PlacesLibraryInfo): Draft {
  return {
    name: info.name,
    categoryId: info.category?.id ?? null,
    address: info.address ?? '',
    lat: info.lat == null ? '' : String(info.lat),
    lng: info.lng == null ? '' : String(info.lng),
    description: info.description ?? '',
  };
}

/** The form as the server takes it; a half-typed position keeps the old one. */
export function patchOf(draft: Draft): PlaceDetailsPatch {
  const lat = draft.lat.trim() === '' ? null : Number(draft.lat);
  const lng = draft.lng.trim() === '' ? null : Number(draft.lng);
  const position = lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng);
  const cleared = lat == null && lng == null;
  return {
    name: draft.name.trim(),
    category_id: draft.categoryId,
    address: draft.address.trim() || null,
    description: draft.description.trim() || null,
    ...(position ? { lat, lng } : cleared ? { lat: null, lng: null } : {}),
  };
}

/**
 * Editing a place of All places, for the desktop dialog and the phone sheet. A
 * place there is the copies its lists and trips keep; the form starts from the
 * first one the reader may edit and saves there, and the server makes the same
 * change on every other copy they may edit (the copies stay in step). Read-only
 * trips are not offered. Saving reads the place again.
 */
export function usePlaceEdit({
  data,
  onSaved,
  t,
}: {
  data: PlacesLibraryDetailResponse | null;
  onSaved: () => void;
  t: TranslationFn;
}) {
  const toast = useToast();
  const targets = useMemo(() => editTargets(data), [data]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  // A form left open belongs to the place it was opened on: another place in the same
  // dialog or sheet starts closed, so the old draft can never be saved onto it.
  const placeKey = data?.entry.key ?? null;
  const [formKey, setFormKey] = useState(placeKey);
  if (formKey !== placeKey) {
    setFormKey(placeKey);
    setEditing(false);
    setDraft(null);
  }

  const target: EditTarget | null = targets.length > 0 ? targets[0] : null;

  const start = () => {
    if (!target) return;
    setDraft(draftOf(target.info));
    setEditing(true);
  };
  const cancel = () => {
    setEditing(false);
    setDraft(null);
  };
  const set = <K extends keyof Draft>(field: K, value: Draft[K]) => setDraft((d) => (d ? { ...d, [field]: value } : d));

  const save = async () => {
    if (!target || !draft || saving) return;
    if (!draft.name.trim()) {
      toast.error(t('places.nameRequired'));
      return;
    }
    setSaving(true);
    try {
      await placesLibraryRepo.saveDetails(target.ref, patchOf(draft));
      setEditing(false);
      setDraft(null);
      onSaved();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('common.error')));
    } finally {
      setSaving(false);
    }
  };

  return { canEdit: targets.length > 0, target, editing, draft, set, start, cancel, save, saving };
}

export type PlaceEditState = ReturnType<typeof usePlaceEdit>;
