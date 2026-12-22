import type { TourListItem } from '@trek/shared';
import { ArrowLeftRight, Repeat, type LucideIcon } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from '../../i18n';
import { useTripStore } from '../../store/tripStore';
import { parseRenderableRouteGeometry } from '../../utils/routeGeometry';
import { lineShape } from '../Map/routeLanes';

/**
 * How a tour of the day runs, as a fact for its row: out and back the same way, or a
 * loop. Null for a tour ending elsewhere, one without a line, and one walked in stages,
 * of which the day holds only a part.
 */
export function useTourShape(tour: TourListItem | null): { icon: LucideIcon; value: string } | null {
  const { t } = useTranslation();
  const placeId = tour && (tour.stage_count ?? 0) < 2 ? tour.place_id : null;
  const geometry = useTripStore((state) =>
    placeId === null ? null : state.places.find((place) => place.id === placeId)?.route_geometry
  );
  const shape = useMemo(() => {
    const line = parseRenderableRouteGeometry(geometry);
    return line ? lineShape(line.map(([lat, lng]): [number, number] => [lat, lng])).shape : 'one-way';
  }, [geometry]);
  if (shape === 'one-way') return null;
  return shape === 'loop'
    ? { icon: Repeat, value: t('tours.shape.loop') }
    : { icon: ArrowLeftRight, value: t('tours.shape.outAndBack') };
}
