import type {
  JourneyEntriesFromPhotosCreateRequest,
  JourneyEntriesFromPhotosCreateResponse,
  JourneyEntriesFromPhotosPreviewRequest,
  JourneyEntriesFromPhotosPreviewResponse,
} from '@trek/shared';
import apiClient from './client';

const base = (journeyId: number) => `/journeys/${journeyId}/entries/from-photos`;

/** #1920: the gallery photos on no entry as proposed entries, and the drafts made of the groups kept. */
export const journeyEntriesFromPhotosApi = {
  preview: (
    journeyId: number,
    body: JourneyEntriesFromPhotosPreviewRequest,
    signal?: AbortSignal
  ): Promise<JourneyEntriesFromPhotosPreviewResponse> =>
    apiClient.post(`${base(journeyId)}/preview`, body, { signal }).then((r) => r.data),
  create: (
    journeyId: number,
    body: JourneyEntriesFromPhotosCreateRequest
  ): Promise<JourneyEntriesFromPhotosCreateResponse> => apiClient.post(base(journeyId), body).then((r) => r.data),
};
