import type {
  CollabLinkCreateRequest,
  CollabLinkResponse,
  CollabLinksResponse,
  CollabLinkUpdateRequest,
} from '@trek/shared';
import { collabApi } from '../api/client';
import { addListener, removeListener } from '../api/websocket';

export type LinkFields = Pick<CollabLinkCreateRequest, 'title' | 'url'>;
type LinkUpdate = Omit<CollabLinkUpdateRequest, 'pinned'> & { pinned?: boolean };

export const collabLinkRepo = {
  subscribe(listener: Parameters<typeof addListener>[0]) {
    addListener(listener);
    return () => removeListener(listener);
  },
  list: (tripId: number): Promise<CollabLinksResponse> => collabApi.getLinks(tripId),
  create: (tripId: number, data: LinkFields): Promise<CollabLinkResponse> => collabApi.createLink(tripId, data),
  update: (tripId: number, id: number, data: LinkUpdate): Promise<CollabLinkResponse> =>
    collabApi.updateLink(tripId, id, data),
  remove: (tripId: number, id: number): Promise<unknown> => collabApi.deleteLink(tripId, id),
};
