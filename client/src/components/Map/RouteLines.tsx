import { Polyline } from 'react-leaflet';
import type { MapViewProps } from './mapViewContract';
import { RouteHitBand } from './RouteHitBand';

const ROUND = { opacity: 1, lineCap: 'round', lineJoin: 'round' } as const;

/**
 * The route as whole lines on the Leaflet map: a darker casing under a bright core, and
 * dashed without the casing where it is walked (#2532). When the route can be reshaped an
 * invisible band wider than both takes the click.
 */
export function RouteLines({
  route,
  colors,
  walking,
  onRouteClick,
}: {
  route: [number, number][][];
  colors: MapViewProps['routeColors'];
  walking: MapViewProps['routeWalking'];
  onRouteClick: MapViewProps['onRouteClick'];
}) {
  return route.flatMap((seg, i) => {
    if (seg.length < 2) return [];
    const line = colors?.[i]?.line ?? '#0a84ff';
    if (walking?.[i])
      return [
        <Polyline
          key={`${i}-walk`}
          positions={seg}
          pathOptions={{ ...ROUND, color: line, weight: 4, dashArray: '1 9' }}
          interactive={false}
        />,
      ];
    return [
      <Polyline
        key={`${i}-casing`}
        positions={seg}
        pathOptions={{ ...ROUND, color: colors?.[i]?.casing ?? '#0a5cc2', weight: 8 }}
        interactive={false}
      />,
      <Polyline
        key={`${i}-core`}
        positions={seg}
        pathOptions={{ ...ROUND, color: line, weight: 5 }}
        interactive={false}
      />,
      ...(onRouteClick ? [<RouteHitBand key={`${i}-hit`} positions={seg} onRouteClick={onRouteClick} />] : []),
    ];
  });
}
