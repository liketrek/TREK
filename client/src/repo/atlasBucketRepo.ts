import apiClient, { mapsApi } from '../api/client';
import { dawarichApi } from '../api/dawarich';

/** Where a point lies on the Atlas: its country and, where there is admin-1 coverage, its region. */
export interface AtlasLocation {
  country_code: string | null;
  region_code: string | null;
  region_name: string | null;
}

export interface BucketPlaceHit {
  name?: string;
  lat?: number;
  lng?: number;
  address?: string;
}

/**
 * The online lookups of the Atlas: the place search (bucket list form and the
 * globe's search), where a place lies, and taking back a wish a Dawarich
 * recording ticked off. Online-only on
 * purpose, like the searches and the Dawarich reads elsewhere in this folder.
 */
export const atlasBucketRepo = {
  async searchPlaces(query: string, lang: string): Promise<BucketPlaceHit[]> {
    const result = await mapsApi.search(query, lang);
    return (result.places ?? []) as BucketPlaceHit[];
  },

  /** The country and region a searched place lies in, for the globe's place search. */
  async locate(lat: number, lng: number): Promise<AtlasLocation> {
    return (await apiClient.get('/addons/atlas/locate', { params: { lat, lng } })).data as AtlasLocation;
  },

  async clearVisit(itemId: number): Promise<void> {
    await dawarichApi.clearBucketVisit(itemId);
  },
};
