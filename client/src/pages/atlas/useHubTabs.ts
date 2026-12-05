import { Award, BarChart3, Mountain, Star, Trophy } from 'lucide-react';
import type React from 'react';
import DawarichMark from '../../components/AtlasGlobe/DawarichMark';
import { useAddonStore } from '../../store/addonStore';
import type { AtlasGlobeState, AtlasHubTab } from './useAtlasGlobe';

export interface HubTabEntry {
  tab: AtlasHubTab;
  label: string;
  /** A symbol of the icon set, or a brand mark that takes the same size. */
  Icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
}

/** The tabs of the Atlas hub in their order; the map rail and the hub's tab bar both read this. */
export function useHubTabs(s: AtlasGlobeState): HubTabEntry[] {
  const toursEnabled = useAddonStore((st) => st.isEnabled('tours'));
  return [
    { tab: 'overview', label: s.t('atlas.statsTab'), Icon: BarChart3 },
    { tab: 'badges', label: s.t('atlas.globe.badges'), Icon: Award },
    { tab: 'wishlist', label: s.t('atlas.bucketTab'), Icon: Star },
    ...(s.dawarichEnabled ? [{ tab: 'dawarich' as const, label: s.t('dawarich.title'), Icon: DawarichMark }] : []),
    ...(toursEnabled ? [{ tab: 'tours' as const, label: s.t('tours.mode.tours'), Icon: Mountain }] : []),
    ...(s.compareEnabled ? [{ tab: 'travellers' as const, label: s.t('atlas.globe.travellers'), Icon: Trophy }] : []),
  ];
}
