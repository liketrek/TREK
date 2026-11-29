import type {
  PlacesLibraryBulkTagsRequest,
  PlacesLibraryBulkTagsResponse,
  PlacesLibraryEntry,
  Tag,
} from '@trek/shared';

import { placeTagsApi } from '../api/placeTags';
import { requireOnline } from './onlineOnly';

/**
 * PLC-21, online only on purpose like All places itself: the tags sit on
 * entries the server resolves from the trips and lists the user reaches at
 * the moment of asking, so there is no cache to answer from. Only the
 * user's personal tags come back (a trip's own tags never do).
 */
export const placeTagsRepo = {
  async list(): Promise<Tag[]> {
    requireOnline();
    const { tags } = await placeTagsApi.list();
    return tags.filter((tag) => tag.trip_id == null);
  },

  async create(name: string, color?: string): Promise<Tag> {
    requireOnline();
    return (await placeTagsApi.create(color ? { name, color } : { name })).tag;
  },

  async update(id: number, changes: { name?: string; color?: string }): Promise<Tag> {
    requireOnline();
    return (await placeTagsApi.update(id, changes)).tag;
  },

  async remove(id: number): Promise<void> {
    requireOnline();
    await placeTagsApi.remove(id);
  },

  /** The entry after the change, null once it is out of reach. */
  async setForEntry(key: string, tagIds: number[]): Promise<PlacesLibraryEntry | null> {
    requireOnline();
    return (await placeTagsApi.setForEntry({ key, tag_ids: tagIds })).entry;
  },

  async bulk(body: PlacesLibraryBulkTagsRequest): Promise<PlacesLibraryBulkTagsResponse['entries']> {
    requireOnline();
    return (await placeTagsApi.bulk(body)).entries;
  },
};
