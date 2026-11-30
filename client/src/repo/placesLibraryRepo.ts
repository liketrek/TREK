import type {
  PlacesLibraryDetailResponse,
  PlacesLibraryKind,
  PlacesLibraryPageResponse,
  PlacesLibraryQueryInput,
  PlacesLibraryRateResponse,
  PlacesLibraryTag,
} from '@trek/shared';
import { mapsApi, placesApi } from '../api/client';
import { collectionsApi } from '../api/collections';
import { placesLibraryApi } from '../api/placesLibrary';
import { fileRepo } from './fileRepo';
import { requireOnline } from './onlineOnly';
import { tripTagRepo } from './tripTagRepo';

/**
 * PLC-21: where an origin's tags live: a saved place's in its list (the list's labels),
 * a trip place's in its trip (the trip's tags).
 */
export type OriginTagRef =
  | { kind: 'list'; collection_id: number; collection_place_id: number }
  | { kind: 'trip'; trip_id: number; place_id: number };

/** What the edit form of All places changes of a place's copy. */
export type PlaceDetailsPatch = {
  name: string;
  category_id: number | null;
  address: string | null;
  description: string | null;
  lat?: number | null;
  lng?: number | null;
};

/**
 * PLC-07/PLC-08, online only on purpose, like the collections themselves:
 * "All places" reads across every list and trip the user can open, and which
 * those are is decided by the server at the moment it is asked, so there is no
 * cache it could answer from.
 */
export const placesLibraryRepo = {
  async list(query: PlacesLibraryQueryInput = {}, signal?: AbortSignal): Promise<PlacesLibraryPageResponse> {
    requireOnline();
    return await placesLibraryApi.list(query, signal);
  },

  async detail(kind: PlacesLibraryKind, id: number, signal?: AbortSignal): Promise<PlacesLibraryDetailResponse> {
    requireOnline();
    return await placesLibraryApi.detail(kind, id, signal);
  },

  /**
   * A cover photo from the maps provider for a place without its own image, the one
   * the lists show too: looked up by the place's position. Null when there is none.
   */
  async coverPhoto(place: { name: string; lat: number | null; lng: number | null }): Promise<string | null> {
    if (place.lat == null || place.lng == null) return null;
    requireOnline();
    const res = await mapsApi.placePhoto(`${place.lat},${place.lng}`, place.lat, place.lng, place.name);
    return res?.photoUrl ?? null;
  },

  /**
   * PLC-17: the notes one origin keeps of the place, written where they live: a
   * saved place's notes in its list, a trip place's in its trip. Who may write
   * them is the list's or the trip's own rule, checked by the server.
   */
  async saveNotes(
    origin: { kind: 'trip'; trip_id: number; place_id: number } | { kind: 'list'; collection_place_id: number },
    notes: string | null
  ): Promise<void> {
    requireOnline();
    if (origin.kind === 'list') await collectionsApi.updatePlace(origin.collection_place_id, { notes });
    else await placesApi.update(origin.trip_id, origin.place_id, { notes });
  },

  /**
   * A place of All places edited where one of its copies lives: a saved place's
   * details in its list, a trip place's in its trip. The server makes the same change
   * on every other copy the reader may edit (the copies stay in step).
   */
  async saveDetails(
    origin: { kind: 'trip'; trip_id: number; place_id: number } | { kind: 'list'; collection_place_id: number },
    patch: PlaceDetailsPatch
  ): Promise<void> {
    requireOnline();
    if (origin.kind === 'list') await collectionsApi.updatePlace(origin.collection_place_id, patch);
    else await placesApi.update(origin.trip_id, origin.place_id, patch);
  },

  /**
   * The reader's vote on a place of All places, cast where that copy lives: in its
   * list or in its trip. Null takes the vote back.
   */
  async rate(
    origin: { kind: 'trip'; trip_id: number; place_id: number } | { kind: 'list'; collection_place_id: number },
    rating: number | null
  ): Promise<void> {
    requireOnline();
    if (origin.kind === 'list') await collectionsApi.ratePlace(origin.collection_place_id, rating);
    else await placesApi.rate(origin.trip_id, origin.place_id, rating);
  },

  /**
   * The reader's one vote on a place of All places, by its entry key: set (1 to 5) or
   * taken back (null) on every copy of it they may vote on, in each list they belong to
   * and each trip they are on. Answers the entry's votes as one afterwards.
   */
  async rateEntry(key: string, rating: number | null): Promise<PlacesLibraryRateResponse> {
    requireOnline();
    return await placesLibraryApi.rate(key, rating);
  },

  /**
   * A picture or file added to a place of All places, where that copy keeps such
   * things: a trip keeps it as a file of the trip on the place, a list as the
   * place's picture in the list (a picture only).
   */
  async uploadMedia(
    origin: { kind: 'trip'; trip_id: number; place_id: number } | { kind: 'list'; collection_place_id: number },
    file: File
  ): Promise<void> {
    requireOnline();
    const fd = new FormData();
    if (origin.kind === 'list') {
      fd.append('image', file);
      await collectionsApi.uploadPlaceImage(origin.collection_place_id, fd);
      return;
    }
    fd.append('file', file);
    fd.append('place_id', String(origin.place_id));
    await fileRepo.upload(origin.trip_id, fd);
  },

  /** A picture of the place set as its picture in one of its copies (a list's or a trip's). */
  async setImage(
    origin: { kind: 'trip'; trip_id: number; place_id: number } | { kind: 'list'; collection_place_id: number },
    imageUrl: string
  ): Promise<void> {
    requireOnline();
    if (origin.kind === 'list') await collectionsApi.updatePlace(origin.collection_place_id, { image_url: imageUrl });
    else await placesApi.update(origin.trip_id, origin.place_id, { image_url: imageUrl });
  },

  /**
   * PLC-21: the tags one origin carries from now on, all of them (an empty list takes every
   * one off), written where they live: a saved place's list tags as its `label_ids`, a trip
   * place's trip tags as its `tags`. The list's or the trip's own rule decides who may.
   */
  async setOriginTags(origin: OriginTagRef, tagIds: number[]): Promise<void> {
    requireOnline();
    if (origin.kind === 'list') await collectionsApi.updatePlace(origin.collection_place_id, { label_ids: tagIds });
    else await placesApi.update(origin.trip_id, origin.place_id, { tags: tagIds });
  },

  /**
   * PLC-21: a new tag of the origin's list (a label of it) or trip, for putting on the place
   * with `setOriginTags`. A trip answers its tag of that name when it has one already; a list
   * refuses a name it has (409), so pick one of `available_tags` first.
   */
  async createOriginTag(origin: OriginTagRef, tag: { name: string; color?: string }): Promise<PlacesLibraryTag> {
    requireOnline();
    if (origin.kind === 'list') {
      const label = await collectionsApi.createLabel(origin.collection_id, tag.name, tag.color);
      return { id: label.id, name: label.name, color: label.color ?? null };
    }
    const created = await tripTagRepo.create(origin.trip_id, tag);
    return { id: created.id, name: created.name, color: created.color };
  },
};
