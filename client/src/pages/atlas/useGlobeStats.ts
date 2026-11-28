import { Award, Briefcase, CalendarRange, Flag, Globe, MapIcon, Plane, Star } from 'lucide-react';
import React from 'react';
import type { GlobeStat } from '../../components/AtlasGlobe/GlobeStatsBar';
import type { AtlasGlobeState } from './useAtlasGlobe';

/** The numbers of the globe Atlas, shared by the desktop view and the phone screen. */
export function useGlobeStats(s: AtlasGlobeState): GlobeStat[] {
  const { t, totals, flights, setShowFlights, badges, openPassport, setTimelineOpen } = s;
  const bucketCount = s.bucket.filter((b) => !b.visited_at).length;
  return React.useMemo(() => {
    const yearsSpan = totals.firstYear ? new Date().getFullYear() - totals.firstYear + 1 : 0;
    const stats: GlobeStat[] = [
      {
        key: 'countries',
        icon: Flag,
        value: totals.countries,
        label: t('atlas.countries'),
        onClick: () => openPassport('overview'),
      },
      {
        key: 'continents',
        icon: Globe,
        value: totals.continents,
        label: t('atlas.globe.continents'),
        onClick: () => openPassport('overview'),
      },
      {
        key: 'regions',
        icon: MapIcon,
        value: totals.regions,
        label: t('atlas.regions'),
        onClick: () => openPassport('overview'),
      },
    ];
    if (flights?.totals.flights) {
      stats.push({
        key: 'flights',
        icon: Plane,
        value: `${Math.round(flights.totals.km / 1000)}k`,
        label: t('atlas.globe.flightKm'),
        onClick: () => setShowFlights((v) => !v),
      });
    } else {
      stats.push({
        key: 'trips',
        icon: Briefcase,
        value: totals.trips,
        label: t('atlas.trips'),
        onClick: () => openPassport('overview'),
      });
    }
    stats.push({
      key: 'badges',
      icon: Award,
      value: badges.filter((b) => b.earned).length,
      label: t('atlas.globe.badges'),
      onClick: () => openPassport('badges'),
    });
    stats.push({
      key: 'wishlist',
      icon: Star,
      value: bucketCount,
      label: t('atlas.bucketTab'),
      onClick: () => openPassport('wishlist'),
    });
    if (yearsSpan)
      stats.push({
        key: 'years',
        icon: CalendarRange,
        value: yearsSpan,
        label: t('atlas.years'),
        onClick: () => setTimelineOpen((o) => !o),
      });
    return stats;
  }, [t, totals, flights, setShowFlights, badges, openPassport, bucketCount, setTimelineOpen]);
}
