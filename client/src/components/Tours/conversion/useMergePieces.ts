import type { TourListItem, TourMaxHikingDifficulty } from '@trek/shared';
import { useCallback, useMemo, useState } from 'react';
import { useTripStore } from '../../../store/tripStore';
import type { Place } from '../../../types';
import { analyzeRouteGeometry } from '../../../utils/routeGeometry';
import type { TrackPoint } from './gpxConversion';
import {
  gapsBetween,
  largeGaps,
  mergeFrame,
  minPointsOf,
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
  return useMemo<MergeSource>(() => {
    const read = new Map<string, TrackPoint[] | null>();
    return {
      tours,
      trackOf: (placeId) => {
        const byId = (item: Pick<Place, 'id'>) => item.id === placeId;
        const geometry = (useTripStore.getState().places.find(byId) ?? places.find(byId))?.route_geometry;
        if (!geometry) return null;
        const known = read.get(geometry);
        if (known !== undefined) return known;
        const line = analyzeRouteGeometry(geometry)?.routeCoordinates;
        const track = line ? line.map(([lat, lng]) => ({ lat, lng })) : null;
        read.set(geometry, track);
        return track;
      },
    };
  }, [places, tours]);
}

/** The import shown, as the first piece of a merge. */
interface MergeOwner {
  tour: TourListItem | null;
  track: readonly TrackPoint[] | null;
}

interface PieceState {
  /** The import the pieces were put together for; another import shown means no merge. */
  ownerPlaceId: number;
  pieces: TrackPiece[];
}

/** Whether one router can plan both: imports of the same type and, for a ride or a run, the same profile. */
function plansWith(tour: TourListItem, owner: TourListItem): boolean {
  if (tour.has_waypoints !== false || tour.tour_type !== owner.tour_type) return false;
  if (owner.tour_type === 'bike') return (tour.bike_profile ?? 'touring') === (owner.bike_profile ?? 'touring');
  if (owner.tour_type === 'run') return (tour.run_profile ?? 'running') === (owner.run_profile ?? 'running');
  return true;
}

function gradeOf(tour: TourListItem): TourMaxHikingDifficulty | null {
  return (tour.max_hiking_difficulty ?? null) as TourMaxHikingDifficulty | null;
}

/** The imports that can join this one: tracks this device has, of the same kind of tour in the same trip, not yet in. */
function candidatesOf(source: MergeSource | undefined, owner: TourListItem | null, taken: ReadonlySet<number>) {
  if (!source || !owner) return [];
  return source.tours.flatMap((tour) => {
    if (tour.place_id === owner.place_id || taken.has(tour.place_id) || !plansWith(tour, owner)) return [];
    const track = source.trackOf(tour.place_id);
    return track && track.length >= 2 ? [{ tour, points: minPointsOf(track) }] : [];
  });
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
      live.push({ ...piece, name: ownerTour.name, track: owner.track, maxDifficulty: gradeOf(ownerTour) });
      continue;
    }
    const tour = source.tours.find((item) => item.place_id === piece.placeId && plansWith(item, ownerTour));
    const track = tour ? source.trackOf(piece.placeId) : null;
    if (tour && track && track.length >= 2)
      live.push({ ...piece, name: tour.name, track, maxDifficulty: gradeOf(tour) });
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
 * has points for.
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
  /** The imports the budget still has points for, and whether others are left out because it has not. */
  const { candidates, budgetSpent } = useMemo(() => {
    const taken = pieces.length ? pieces.map((piece) => piece.track) : ownerTrack ? [ownerTrack] : [];
    const left = budget - taken.reduce((sum, track) => sum + minPointsOf(track), 0);
    const others = candidatesOf(source, ownerTour, new Set(pieces.map((piece) => piece.placeId)));
    const fitting = others.filter(({ points }) => points <= left).map(({ tour }) => tour);
    return { candidates: fitting, budgetSpent: fitting.length < others.length };
  }, [budget, source, ownerTour, ownerTrack, pieces]);

  const change = useCallback(
    (next: TrackPiece[]) => {
      if (!ownerTour) return;
      setState(next.length > 1 ? { ownerPlaceId: ownerTour.place_id, pieces: next } : null);
      onChange();
    },
    [onChange, ownerTour]
  );

  const clear = useCallback(() => setState(null), []);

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
      clear,
    }),
    [
      ownerPlaceId,
      pieces,
      merging,
      key,
      candidates,
      budgetSpent,
      gapsM,
      large,
      lines,
      frame,
      add,
      remove,
      move,
      flip,
      clear,
    ]
  );
}

export type MergePieces = ReturnType<typeof useMergePieces>;
