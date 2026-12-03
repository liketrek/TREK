import type L from 'leaflet';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Place } from '../../types';
import { revealInCluster, type ClusterGroupLike } from './markerCluster';
import { PLACE_FOCUS_ZOOM } from './selectedPlaceTarget';

/** Reveals the selected pin while keeping its neighbours clustered. */
export function useLeafletClusterSelection(
  selectedPlaceId: number | null,
  places: Place[],
  zoom: number,
  follow: boolean
) {
  const clusterGroupRef = useRef<ClusterGroupLike | null>(null);
  const markersRef = useRef(new Map<number, L.Marker>());
  // Picking the same stop again must check the cluster it sits in now.
  const selection = useMemo(() => ({ id: selectedPlaceId }), [selectedPlaceId]);
  const [standaloneSelection, setStandaloneSelection] = useState<typeof selection | null>(null);
  const canRevealStandalone = follow && zoom >= PLACE_FOCUS_ZOOM;
  const standalonePlaceId = canRevealStandalone && selection === standaloneSelection ? selectedPlaceId : null;

  const registerClusterGroup = useCallback((group: unknown) => {
    clusterGroupRef.current = (group as ClusterGroupLike | null) ?? null;
  }, []);
  const registerMarker = useCallback((id: number, marker: L.Marker | null) => {
    if (marker) markersRef.current.set(id, marker);
    else markersRef.current.delete(id);
  }, []);
  const markerElement = useCallback((id: number) => markersRef.current.get(id)?.getElement() ?? null, []);

  const revealSelectedPlace = useCallback(
    (afterClustering = true) => {
      const id = selection.id;
      if (id == null || standalonePlaceId === id) return;
      revealInCluster(
        clusterGroupRef.current,
        markersRef.current.get(id),
        afterClustering && canRevealStandalone ? () => setStandaloneSelection(selection) : undefined
      );
    },
    [selection, canRevealStandalone, standalonePlaceId]
  );

  useEffect(() => {
    if (selectedPlaceId == null) return;
    revealSelectedPlace(false);
    // Let Leaflet finish re-clustering and the marker group's batched updates before
    // drawing the selected pin by itself. The rest of a dense group keeps its bubble.
    const frame = requestAnimationFrame(() => revealSelectedPlace());
    return () => cancelAnimationFrame(frame);
  }, [selectedPlaceId, places, revealSelectedPlace]);

  return { registerClusterGroup, registerMarker, markerElement, standalonePlaceId, revealSelectedPlace };
}
