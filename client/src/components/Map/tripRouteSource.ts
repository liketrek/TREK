import type mapboxgl from 'mapbox-gl';
import type { MapViewProps } from './mapViewContract';

/** The route as whole lines into the GL map's `trip-route` source; empty while the day is drawn leg by leg. */
export function setTripRoute(
  map: mapboxgl.Map,
  {
    route,
    routeColors,
    routeWalking,
    dayLegs,
  }: Pick<MapViewProps, 'route' | 'routeColors' | 'routeWalking' | 'dayLegs'>
): void {
  const source = map.getSource('trip-route') as mapboxgl.GeoJSONSource | undefined;
  if (!source) return;
  const features = (dayLegs?.length ? [] : (route ?? []))
    .map((seg, i) => ({ seg, colors: routeColors?.[i], walks: !!routeWalking?.[i] }))
    .filter(({ seg }) => seg && seg.length > 1)
    .map(({ seg, colors, walks }) => ({
      type: 'Feature' as const,
      // Null rather than absent: `coalesce` in the paint expression falls through on
      // null, and an absent property would make every line the default colour.
      properties: { color: colors?.line ?? null, casing: colors?.casing ?? null, walks },
      geometry: { type: 'LineString' as const, coordinates: seg.map(([lat, lng]) => [lng, lat]) },
    }));
  source.setData({ type: 'FeatureCollection', features });
}
