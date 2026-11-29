import type {
  CreateTagRequest,
  PlacesLibraryBulkTagsRequest,
  PlacesLibraryBulkTagsResponse,
  PlacesLibraryEntryTagsRequest,
  PlacesLibraryEntryTagsResponse,
  Tag,
  TagListResponse,
  UpdateTagRequest,
} from '@trek/shared';
import apiClient from './client';

const base = '/addons/collections/library/places/tags';

/**
 * PLC-21: the user's personal tags (the ones /tags keeps) and which entries
 * of All places carry them. Everything here is the user's own and private.
 */
export const placeTagsApi = {
  list: (): Promise<TagListResponse> => apiClient.get('/tags').then((r) => r.data),
  create: (body: CreateTagRequest): Promise<{ tag: Tag }> =>
    apiClient.post('/tags', body satisfies CreateTagRequest).then((r) => r.data),
  update: (id: number, body: UpdateTagRequest): Promise<{ tag: Tag }> =>
    apiClient.put(`/tags/${id}`, body satisfies UpdateTagRequest).then((r) => r.data),
  remove: (id: number): Promise<{ success: boolean }> => apiClient.delete(`/tags/${id}`).then((r) => r.data),
  /** The entry carries exactly these tags from now on. */
  setForEntry: (body: PlacesLibraryEntryTagsRequest): Promise<PlacesLibraryEntryTagsResponse> =>
    apiClient.put(base, body satisfies PlacesLibraryEntryTagsRequest).then((r) => r.data),
  /** Puts tags on several entries and takes others off them. */
  bulk: (body: PlacesLibraryBulkTagsRequest): Promise<PlacesLibraryBulkTagsResponse> =>
    apiClient.post(`${base}/bulk`, body satisfies PlacesLibraryBulkTagsRequest).then((r) => r.data),
};
