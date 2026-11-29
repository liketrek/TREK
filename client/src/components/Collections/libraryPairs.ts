import type { PlacesLibraryDetail, PlacesLibraryDetailResponse, PlacesLibraryOrigin } from '@trek/shared';

export type TripOrigin = Extract<PlacesLibraryOrigin, { kind: 'trip' }>;
export type ListOrigin = Extract<PlacesLibraryOrigin, { kind: 'list' }>;
export type TripDetail = Extract<PlacesLibraryDetail, { kind: 'trip' }>;
export type ListDetail = Extract<PlacesLibraryDetail, { kind: 'list' }>;
export type TripPair = { origin: TripOrigin; detail: TripDetail };
export type ListPair = { origin: ListOrigin; detail: ListDetail };

/**
 * An open entry's origins beside what each keeps of the place, split into its trips
 * and its lists, and the first description any of them has. The desktop sheet and the
 * phone sheet both read the entry this way.
 */
export function originPairs(data: PlacesLibraryDetailResponse | null): {
  trips: TripPair[];
  lists: ListPair[];
  description: string | undefined;
} {
  const entry = data?.entry ?? null;
  if (!entry || !data) return { trips: [], lists: [], description: undefined };
  const pairs = entry.origins.map((origin, i) => ({ origin, detail: data.details[i] })).filter((p) => p.detail);
  return {
    trips: pairs.filter((p): p is TripPair => p.origin.kind === 'trip' && p.detail.kind === 'trip'),
    lists: pairs.filter((p): p is ListPair => p.origin.kind === 'list' && p.detail.kind === 'list'),
    description: pairs.map((p) => p.detail.info.description).find((d) => d?.trim()) ?? undefined,
  };
}

/** A trip place of an entry, as the "save to a list" dialog takes it: what the trip keeps, the entry's category. */
export function saveDraftOf(origin: TripOrigin, detail: TripDetail, categoryId: number | null | undefined) {
  const info = detail.info;
  return {
    name: info.name,
    source_trip_id: origin.trip_id,
    source_place_id: origin.place_id,
    description: info.description,
    lat: info.lat,
    lng: info.lng,
    address: info.address,
    category_id: categoryId ?? null,
    image_url: info.image_url,
    website: info.website,
    phone: info.phone,
  };
}

/**
 * What a saved place of an entry may take along into a trip: its notes in the
 * list, the list's labels on it, and the reader's own tags on the entry (PLC-21).
 * Nothing of it goes unless picked in the copy dialog.
 */
export function libraryCarryOptions(data: PlacesLibraryDetailResponse | null, collectionPlaceId: number | null) {
  if (!data || collectionPlaceId == null) return undefined;
  const pair = originPairs(data).lists.find((p) => p.origin.collection_place_id === collectionPlaceId);
  return {
    hasNotes: !!pair?.detail.notes?.trim(),
    tags: (pair?.detail.labels ?? []).map((l) => ({ id: l.id, name: l.name, color: l.color })),
    personalTags: (data.entry.tags ?? []).map((tag) => ({ id: tag.id, name: tag.name, color: tag.color })),
  };
}
