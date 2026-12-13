import type { TourListItem } from '@trek/shared';
import { useCallback, useMemo, useState } from 'react';
import { useTripStore } from '../../../store/tripStore';
import type { Place } from '../../../types';
import { analyzeRouteGeometry } from '../../../utils/routeGeometry';
import type { TrackPoint } from './gpxConversion';
import { gapsBetween, mergeFrame, pieceTrack, shouldReverse, withPieceMoved, type TrackPiece } from './mergeTracks';

/** Where the other imports of the trip and their tracks come from. */
export interface MergeSource {
  /** The trip's tours; the imports among them can be added. */
  tours: readonly TourListItem[];
  /** An import's track, or null where this device has none. */
  trackOf: (placeId: number) => TrackPoint[] | null;
}

/**
 * The trip's tours, and each import's track read from its place: the store
 * first, as an import that just came in may not be in the page's list yet.
 */
export function useMergeSource(
  tours: readonly TourListItem[],
  places: readonly Pick<Place, 'id' | 'route_geometry'>[]
) {
  return useMemo<MergeSource>(
    () => ({
      tours,
      trackOf: (placeId) => {
        const byId = (item: Pick<Place, 'id'>) => item.id === placeId;
        const place = useTripStore.getState().places.find(byId) ?? places.find(byId);
        const line = analyzeRouteGeometry(place?.route_geometry)?.routeCoordinates;
        return line ? line.map(([lat, lng]) => ({ lat, lng })) : null;
      },
    }),
    [places, tours]
  );
}

/** The import shown, as the first piece of a merge. */
export interface MergeOwner {
  tour: TourListItem | null;
  track: readonly TrackPoint[] | null;
}

interface PieceState {
  /** The import the pieces were put together for; another import shown means no merge. */
  ownerPlaceId: number;
  pieces: TrackPiece[];
}

/** The imports that can join this one: tracks of the same kind of tour in the same trip, not yet in. */
function candidatesOf(source: MergeSource | undefined, owner: TourListItem | null, taken: ReadonlySet<number>) {
  if (!source || !owner) return [];
  return source.tours.filter(
    (tour) =>
      tour.has_waypoints === false &&
      tour.tour_type === owner.tour_type &&
      tour.place_id !== owner.place_id &&
      !taken.has(tour.place_id)
  );
}

/**
 * Several imports of a trip put together to be planned as one tour, behind
 * the import shown. The pieces are only a choice: nothing is stored, and any
 * change to them (`onChange`) makes an analysis made before stale.
 */
export function useMergePieces(owner: MergeOwner, source: MergeSource | undefined, onChange: () => void) {
  const [state, setState] = useState<PieceState | null>(null);
  const ownerTour = owner.tour;
  const current = state && ownerTour && state.ownerPlaceId === ownerTour.place_id ? state : null;
  const pieces = useMemo(() => current?.pieces ?? [], [current]);
  const merging = pieces.length > 1;

  const candidates = useMemo(
    () => candidatesOf(source, ownerTour, new Set(pieces.map((piece) => piece.placeId))),
    [source, ownerTour, pieces]
  );

  const change = useCallback(
    (next: TrackPiece[]) => {
      if (!ownerTour) return;
      setState(next.length > 1 ? { ownerPlaceId: ownerTour.place_id, pieces: next } : null);
      onChange();
    },
    [onChange, ownerTour]
  );

  /** Adds an import after the last piece, turned to run on from where that one ends. */
  const add = useCallback(
    (placeId: number) => {
      const tour = candidates.find((item) => item.place_id === placeId);
      const track = source?.trackOf(placeId) ?? null;
      if (!ownerTour || !tour || !track || track.length < 2 || !owner.track) return;
      const start = pieces.length
        ? pieces
        : [{ placeId: ownerTour.place_id, name: ownerTour.name, track: owner.track, reversed: false }];
      const reversed = shouldReverse(start[start.length - 1], track);
      change([...start, { placeId, name: tour.name, track, reversed }]);
    },
    [candidates, change, owner.track, ownerTour, pieces, source]
  );

  const remove = useCallback(
    (placeId: number) => change(pieces.filter((piece) => piece.placeId !== placeId)),
    [change, pieces]
  );

  const move = useCallback(
    (placeId: number, by: -1 | 1) => {
      const moved = withPieceMoved(pieces, placeId, by);
      if (moved !== pieces) change([...moved]);
    },
    [change, pieces]
  );

  const flip = useCallback(
    (placeId: number) =>
      change(pieces.map((piece) => (piece.placeId === placeId ? { ...piece, reversed: !piece.reversed } : piece))),
    [change, pieces]
  );

  const gapsM = useMemo(() => (merging ? gapsBetween(pieces) : []), [merging, pieces]);
  /** The pieces' lines for the map, in the order planned; null for one import. */
  const lines = useMemo(
    () =>
      merging ? pieces.map((piece) => pieceTrack(piece).map(({ lat, lng }): [number, number] => [lat, lng])) : null,
    [merging, pieces]
  );
  /** Where the map looks while imports are planned together; null for one import. */
  const frame = useMemo(() => (merging ? mergeFrame(pieces) : null), [merging, pieces]);

  return {
    /** The import shown, which is always the first piece and never leaves. */
    ownerPlaceId: ownerTour?.place_id ?? null,
    pieces: merging ? pieces : [],
    merging,
    candidates,
    gapsM,
    lines,
    frame,
    add,
    remove,
    move,
    flip,
  };
}

export type MergePieces = ReturnType<typeof useMergePieces>;
