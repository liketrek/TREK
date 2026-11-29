import type { PlacesLibraryBulkTagsRequest, PlacesLibraryEntry, Tag } from '@trek/shared';
import { create } from 'zustand';

import { addListener, removeListener } from '../api/websocket';
import { placeTagsRepo } from '../repo/placeTagsRepo';

/**
 * PLC-21: the signed-in user's personal tags, as the tag picker and the tag
 * filter of All places offer them, by name. Online only, like the repo. The
 * assignments themselves are not kept here: an entry carries its own tags,
 * and a change answers the entries as they are now, for the caller to put
 * where it shows them. A `tags:changed` push (another tab or device changed
 * the tags) reads the list again.
 */
interface PlaceTagsState {
  tags: Tag[];
  loaded: boolean;
  /** Reads the tags again. Online only; throws when offline or refused. */
  load: () => Promise<Tag[]>;
  /** The user's tag of that name (case ignored), made now when there is none yet. */
  create: (name: string, color?: string) => Promise<Tag>;
  update: (id: number, changes: { name?: string; color?: string }) => Promise<Tag>;
  /** Deletes the tag; it comes off every place that carried it. */
  remove: (id: number) => Promise<void>;
  /** The entry carries exactly these tags from now on; answers the entry, null once out of reach. */
  setForEntry: (key: string, tagIds: number[]) => Promise<PlacesLibraryEntry | null>;
  /** Puts tags on several entries and takes others off; answers the entries. */
  bulk: (body: PlacesLibraryBulkTagsRequest) => Promise<PlacesLibraryEntry[]>;
}

const byName = (a: Tag, b: Tag) => String(a.name).localeCompare(String(b.name)) || a.id - b.id;

/** The list with `tag` in it, once, in name order. */
function withTag(tags: Tag[], tag: Tag): Tag[] {
  return [...tags.filter((other) => other.id !== tag.id), tag].sort(byName);
}

export const usePlaceTagsStore = create<PlaceTagsState>((set) => ({
  tags: [],
  loaded: false,

  async load() {
    const tags = [...(await placeTagsRepo.list())].sort(byName);
    set({ tags, loaded: true });
    return tags;
  },

  async create(name, color) {
    const tag = await placeTagsRepo.create(name, color);
    set((state) => ({ tags: withTag(state.tags, tag) }));
    return tag;
  },

  async update(id, changes) {
    const tag = await placeTagsRepo.update(id, changes);
    set((state) => ({ tags: withTag(state.tags, tag) }));
    return tag;
  },

  async remove(id) {
    await placeTagsRepo.remove(id);
    set((state) => ({ tags: state.tags.filter((tag) => tag.id !== id) }));
  },

  async setForEntry(key, tagIds) {
    return await placeTagsRepo.setForEntry(key, tagIds);
  },

  async bulk(body) {
    return await placeTagsRepo.bulk(body);
  },
}));

/**
 * Reads the tags again on a `tags:changed` push while the store has been
 * loaded once. Returns the unsubscribe.
 */
export function subscribePlaceTags(): () => void {
  const onEvent = (event: Record<string, unknown>) => {
    if (event?.type !== 'tags:changed') return;
    const store = usePlaceTagsStore.getState();
    if (!store.loaded) return;
    void store.load().catch(() => {
      // Offline or refused: the last list stays until the next read.
      return undefined;
    });
  };
  addListener(onEvent);
  return () => removeListener(onEvent);
}
