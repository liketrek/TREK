import type { MapsPlaceEnrichmentResult } from '@trek/shared';
import { fetchFileBytes, fetchImageAsBlob } from '../api/authUrl';
import { mapsApi } from '../api/client';
import type { TripFile } from '../types';

/** What the sources are asked for one place: where it is, what it is called, in which language. */
interface PlaceEnrichmentQuery {
  placeId?: string;
  lat: number;
  lng: number;
  name: string;
  lang?: string;
  details?: Record<string, unknown>;
}

/** Where the server keeps the pictures given to places, uploaded or copied from a file. */
const OWN_PICTURES = '/uploads/places/';

/**
 * The pictures a place can be given: the sources' photos and the images
 * attached to it. Online only by nature, and nothing here is cached on the
 * device; the session cache for enrichment lives with the planner view.
 */
export const placePictureRepo = {
  /** The sources' pictures and description for a place, as the maps route answers them. */
  enrichment(query: PlaceEnrichmentQuery, signal?: AbortSignal): Promise<MapsPlaceEnrichmentResult> {
    return mapsApi.placeEnrichment(query, signal);
  },

  /** An attached image as an object URL the view can show; empty when it could not be read. */
  attachedImage(url: string): Promise<string> {
    return fetchImageAsBlob(url);
  },

  /**
   * The ids of the attached images a place's picture was copied from. The place keeps a
   * copy, so that deleting the file leaves its picture alone, and nothing but the bytes
   * says where that copy came from. Only files of the same size are read.
   */
  async sourcesOf(pictureUrl: string, attached: readonly TripFile[], signal?: AbortSignal): Promise<number[]> {
    if (!pictureUrl.startsWith(OWN_PICTURES) || attached.length === 0) return [];
    const picture = await fetchFileBytes(pictureUrl, signal);
    if (!picture) return [];
    const same = await Promise.all(
      attached
        .filter((file) => file.file_size === picture.length)
        .map(async (file) => {
          const bytes = await fetchFileBytes(file.url, signal);
          return bytes?.length === picture.length && bytes.every((byte, i) => byte === picture[i]) ? [file.id] : [];
        })
    );
    return same.flat();
  },
};
