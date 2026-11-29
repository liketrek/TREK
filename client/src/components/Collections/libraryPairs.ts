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
