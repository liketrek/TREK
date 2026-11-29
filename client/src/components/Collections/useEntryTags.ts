import type { PlacesLibraryEntry, Tag } from '@trek/shared';
import { useEffect, useMemo, useState } from 'react';

import { subscribePlaceTags, usePlaceTagsStore } from '../../store/placeTagsStore';
import type { TranslationFn } from '../../types';
import { getApiErrorMessage } from '../../utils/apiError';
import { useToast } from '../shared/Toast';

/** The reader's tags, read once and kept current from other tabs and devices. */
export function usePersonalTags(): Tag[] {
  const tags = usePlaceTagsStore((s) => s.tags);
  const loaded = usePlaceTagsStore((s) => s.loaded);
  const load = usePlaceTagsStore((s) => s.load);
  useEffect(() => subscribePlaceTags(), []);
  useEffect(() => {
    if (loaded) return;
    load().catch(() => {
      // Offline: no tags to offer, which is what a filter without tags looks like.
      return undefined;
    });
  }, [loaded, load]);
  return tags;
}

/** Tags whose name holds the trimmed, case-folded query; all of them for an empty one. */
export function matchTags(tags: readonly Tag[], query: string): Tag[] {
  const q = query.trim().toLowerCase();
  return q ? tags.filter((tag) => String(tag.name).toLowerCase().includes(q)) : [...tags];
}

/**
 * The reader's own tags on one place of All places (PLC-21), for the desktop and
 * the phone sheet: which it carries, putting one on or taking it off, a new tag
 * typed into the search, and renaming or deleting a tag everywhere. Private: no
 * one else sees them, and none goes into a trip unless picked when copying.
 */
export function useEntryTags({
  entry,
  onChanged,
  t,
}: {
  entry: PlacesLibraryEntry | null;
  onChanged: () => void;
  t: TranslationFn;
}) {
  const toast = useToast();
  const all = usePersonalTags();
  const setForEntry = usePlaceTagsStore((s) => s.setForEntry);
  const create = usePlaceTagsStore((s) => s.create);
  const update = usePlaceTagsStore((s) => s.update);
  const remove = usePlaceTagsStore((s) => s.remove);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);

  const assigned = useMemo(() => entry?.tags ?? [], [entry]);
  const assignedIds = useMemo(() => assigned.map((tag) => tag.id), [assigned]);
  const matches = useMemo(() => matchTags(all, query), [all, query]);
  const trimmed = query.trim();
  const canCreate = trimmed !== '' && !all.some((tag) => String(tag.name).toLowerCase() === trimmed.toLowerCase());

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

  const toggle = (tagId: number) =>
    run(async () => {
      if (!entry) return;
      const next = assignedIds.includes(tagId) ? assignedIds.filter((id) => id !== tagId) : [...assignedIds, tagId];
      await setForEntry(entry.key, next);
    });

  /** The typed name as a new tag, put straight on the place. */
  const createAndAdd = () =>
    run(async () => {
      if (!entry || !trimmed) return;
      const tag = await create(trimmed);
      setQuery('');
      if (!assignedIds.includes(tag.id)) await setForEntry(entry.key, [...assignedIds, tag.id]);
    });

  const rename = (tagId: number, name: string) => {
    const next = name.trim();
    // An emptied name keeps the old one; nothing changed, so nothing reloads.
    if (!next) return Promise.resolve();
    return run(() => update(tagId, { name: next }));
  };
  const destroy = (tagId: number) => run(() => remove(tagId));

  return {
    all,
    assigned,
    assignedIds,
    query,
    setQuery,
    matches,
    canCreate,
    toggle,
    createAndAdd,
    rename,
    destroy,
    busy,
  };
}
