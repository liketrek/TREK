import type { TourActivityStatsResponse, TourActivitySummary } from '@trek/shared';
import type { DistanceUnit } from '../../../types';
import { distanceReading, heightReading } from './tourActivityReading';
import { splitMeasure } from './tourActivityStatsModel';

/**
 * What the tours page of the Atlas hub shows above its lists, for the desktop
 * and the phone view alike: the headline distance (or the tour count when no
 * distance is known), the climbs, the types scaled to the longest, and the
 * tours left out of the sums.
 */
export function tourHubFigures(
  summary: TourActivitySummary,
  data: TourActivityStatsResponse | null,
  unit: DistanceUnit
) {
  const totals = summary.totals;
  const distance = distanceReading(totals, unit);
  return {
    hero: distance ? splitMeasure(distance.text) : { value: String(totals.count), unit: '' },
    ascent: heightReading(totals.ascentM, unit),
    descent: heightReading(totals.descentM, unit),
    types: summary.types,
    maxKm: Math.max(1e-9, ...summary.types.map((x) => x.distanceKm.value ?? 0)),
    uncounted: data?.uncounted ?? { unassigned: 0, undated: 0 },
  };
}
