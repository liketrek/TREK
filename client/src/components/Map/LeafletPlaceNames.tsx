import { useCallback } from 'react';
import { useMap } from 'react-leaflet';
import { usePlaceNameLayout, usePlaceNamesSetting } from './usePlaceNameLayout';

/**
 * The Leaflet map's wiring for the place names (#2796): its container, and a layout
 * after every zoom or move ends. Renders nothing; it lives inside the MapContainer
 * only to reach the map.
 */
export function LeafletPlaceNames() {
  const map = useMap();
  const enabled = usePlaceNamesSetting();
  const getContainer = useCallback(() => map.getContainer(), [map]);
  const listen = useCallback(
    (run: () => void) => {
      map.on('zoomend moveend', run);
      return () => {
        map.off('zoomend moveend', run);
      };
    },
    [map]
  );
  usePlaceNameLayout(enabled, getContainer, listen);
  return null;
}
