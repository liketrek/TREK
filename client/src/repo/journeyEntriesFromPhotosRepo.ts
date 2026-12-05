import {
  journeyEntriesFromPhotosCreateResponseSchema,
  journeyEntriesFromPhotosPreviewResponseSchema,
  type JourneyEntriesFromPhotosCreateRequest,
  type JourneyEntriesFromPhotosCreateResponse,
  type JourneyEntriesFromPhotosPreviewRequest,
  type JourneyEntriesFromPhotosPreviewResponse,
} from '@trek/shared';
import { journeyEntriesFromPhotosApi } from '../api/journeyEntriesFromPhotos';
import { requireOnline } from './onlineOnly';

/**
 * #1920, online only like the journey itself: the grouping reads the gallery
 * as the server holds it and names the groups through the geocoder, and the
 * create links photos the server checks again inside its transaction, which
 * an offline replay could not do. Answers are parsed against the shared
 * contract, so a server that answered something else fails here.
 */
export const journeyEntriesFromPhotosRepo = {
  async preview(
    journeyId: number,
    body: JourneyEntriesFromPhotosPreviewRequest,
    signal?: AbortSignal
  ): Promise<JourneyEntriesFromPhotosPreviewResponse> {
    requireOnline();
    return journeyEntriesFromPhotosPreviewResponseSchema.parse(
      await journeyEntriesFromPhotosApi.preview(journeyId, body, signal)
    );
  },

  async create(
    journeyId: number,
    body: JourneyEntriesFromPhotosCreateRequest
  ): Promise<JourneyEntriesFromPhotosCreateResponse> {
    requireOnline();
    return journeyEntriesFromPhotosCreateResponseSchema.parse(
      await journeyEntriesFromPhotosApi.create(journeyId, body)
    );
  },
};
