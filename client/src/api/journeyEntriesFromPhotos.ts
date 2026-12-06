import {
  JOURNEY_FROM_PHOTOS_GEOCODE_BUDGET_MS,
  type JourneyEntriesFromPhotosCreateRequest,
  type JourneyEntriesFromPhotosCreateResponse,
  type JourneyEntriesFromPhotosPreviewRequest,
  type JourneyEntriesFromPhotosPreviewResponse,
} from '@trek/shared';
import apiClient from './client';

const base = (journeyId: number) => `/journeys/${journeyId}/entries/from-photos`;
// Allow time for reading the gallery, grouping the photos and delivering the result.
const PREVIEW_TIMEOUT_MS = JOURNEY_FROM_PHOTOS_GEOCODE_BUDGET_MS + 10_000;

/** #1920: the gallery photos on no entry as proposed entries, and the drafts made of the groups kept. */
export const journeyEntriesFromPhotosApi = {
  preview: (
    journeyId: number,
    body: JourneyEntriesFromPhotosPreviewRequest,
    signal?: AbortSignal
  ): Promise<JourneyEntriesFromPhotosPreviewResponse> =>
    apiClient.post(`${base(journeyId)}/preview`, body, { signal, timeout: PREVIEW_TIMEOUT_MS }).then((r) => r.data),
  create: (
    journeyId: number,
    body: JourneyEntriesFromPhotosCreateRequest
  ): Promise<JourneyEntriesFromPhotosCreateResponse> => apiClient.post(base(journeyId), body).then((r) => r.data),
};
