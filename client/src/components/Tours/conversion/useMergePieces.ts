import type { TourListItem } from '@trek/shared';
import { useCallback, useMemo, useState } from 'react';
import { useTripStore } from '../../../store/tripStore';
import type { Place } from '../../../types';
import { analyzeRouteGeometry } from '../../../utils/routeGeometry';
import type { TrackPoint } from './gpxConversion';
import {
  gapsBetween,
  largeGaps,
  maxPiecesFor,
  mergeFrame,
  pieceTrack,
  shouldReverse,
  withPieceMoved,
  type TrackPiece,
} from './mergeTracks';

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
 * The pieces as the trip holds them now: an import that left the trip, or is
 * no import of this kind any more, drops out, and the others take their
 * current name and track. The import shown is the owner's, as it is shown.
 */
function livePieces(stored: readonly TrackPiece[], owner: MergeOwner, source: MergeSource | undefined): TrackPiece[] {
  const ownerTour = owner.tour;
  if (!ownerTour || !owner.track || !source) return [];
  const live: TrackPiece[] = [];
  for (const piece of stored) {
    if (piece.placeId === ownerTour.place_id) {
      live.push({ ...piece, name: ownerTour.name, track: owner.track });
      continue;
    }
    const tour = source.tours.find(
      (item) =>
        item.place_id === piece.placeId && item.has_waypoints === false && item.tour_type === ownerTour.tour_type
    );
    const track = tour ? source.trackOf(piece.placeId) : null;
    if (tour && track && track.length >= 2) live.push({ ...piece, name: tour.name, track });
  }
  return live;
}

/**
 * What an analysis was made of: the pieces in order, their direction and
 * where each track ends. Another key means the analysis no longer fits.
 */
function piecesKey(pieces: readonly TrackPiece[]): string {
  return pieces
    .map(({ placeId, reversed, track }) => {
      const [first, last] = [track[0], track[track.length - 1]];
      return `${placeId}${reversed ? 'r' : ''}:${track.length}:${first?.lat},${first?.lng}:${last?.lat},${last?.lng}`;
    })
    .join('|');
}

/**
 * Several imports of a trip put together to be planned as one tour, behind
 * the import shown. The pieces are only a choice: nothing is stored, and any
 * change to them (`onChange`) makes an analysis made before stale. `budget`
 * is the control points the whole tour may have; no more pieces join than it
 * gives two points each.
 */
export function useMergePieces(
  owner: MergeOwner,
  source: MergeSource | undefined,
  onChange: () => void,
  budget: number
) {
  const [state, setState] = useState<PieceState | null>(null);
  const ownerTour = owner.tour;
  const current = state && ownerTour && state.ownerPlaceId === ownerTour.place_id ? state : null;
  // Read anew from the trip on every change to it, so a deleted or changed import never stays in.
  const ownerTrack = owner.track;
  const live = useMemo(
    () => (current ? livePieces(current.pieces, { tour: ownerTour, track: ownerTrack }, source) : []),
    [current, ownerTour, ownerTrack, source]
  );
  const merging = live.length > 1;
  const pieces = useMemo(() => (merging ? live : []), [live, merging]);
  /** No further piece fits the budget: the import shown counts as one before any joins it. */
  const full = Math.max(pieces.length, 1) >= maxPiecesFor(budget);

  const candidates = useMemo(
    () => (full ? [] : candidatesOf(source, ownerTour, new Set(pieces.map((piece) => piece.placeId)))),
    [full, source, ownerTour, pieces]
  );
  /** Whether other imports could join but the budget is spent: the list says so instead of offering them. */
  const budgetSpent = useMemo(
    () => full && candidatesOf(source, ownerTour, new Set(pieces.map((piece) => piece.placeId))).length > 0,
    [full, source, ownerTour, pieces]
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
  /** The gaps over LARGE_GAP_M, longest first, by the piece they lead into. */
  const large = useMemo(() => largeGaps(gapsM), [gapsM]);
  /** The pieces' lines for the map, in the order planned; null for one import. */
  const lines = useMemo(
    () =>
      merging ? pieces.map((piece) => pieceTrack(piece).map(({ lat, lng }): [number, number] => [lat, lng])) : null,
    [merging, pieces]
  );
  /** Where the map looks while imports are planned together; null for one import. */
  const frame = useMemo(() => (merging ? mergeFrame(pieces) : null), [merging, pieces]);

  /** What an analysis of these pieces is made of; empty for one import. */
  const key = useMemo(() => (merging ? piecesKey(pieces) : ''), [merging, pieces]);
  const ownerPlaceId = ownerTour?.place_id ?? null;

  return useMemo(
    () => ({
      /** The import shown, which is always the first piece and never leaves. */
      ownerPlaceId,
      pieces,
      merging,
      key,
      candidates,
      budgetSpent,
      gapsM,
      largeGaps: large,
      lines,
      frame,
      add,
      remove,
      move,
      flip,
    }),
    [ownerPlaceId, pieces, merging, key, candidates, budgetSpent, gapsM, large, lines, frame, add, remove, move, flip]
  );
}

export type MergePieces = ReturnType<typeof useMergePieces>;
