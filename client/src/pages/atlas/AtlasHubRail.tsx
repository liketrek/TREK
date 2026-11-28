import { Award, BarChart3, Mountain, Star, Trophy } from 'lucide-react';
import React from 'react';
import { segmentStyle } from '../../components/Map/mapControlShadow';
import DawarichIcon from '../../components/shared/DawarichIcon';
import { Tooltip } from '../../components/shared/Tooltip';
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

/** Dawarich's mark at an icon's size, round like the symbols beside it. */
function DawarichMark({ size = 16 }: { size?: number }): React.ReactElement {
  return (
    <span className="flex flex-none overflow-hidden rounded-full" style={{ width: size + 2, height: size + 2 }}>
      <DawarichIcon size={size + 2} />
    </span>
  );
}

/**
 * One way into every tab of the hub, straight from the map: a column of glass
 * icon buttons. The badges button is the one a new badge flies into.
 */
export default function AtlasHubRail({ s, className }: { s: AtlasGlobeState; className: string }): React.ReactElement {
  const tabs = useHubTabs(s);
  return (
    <nav
      aria-label={s.t('atlas.globe.hub')}
      className={`ag-liquid pointer-events-auto absolute flex flex-col items-center rounded-full p-1 ${className}`}
      style={{ gap: 2 }}
    >
      {tabs.map(({ tab, label, Icon }) => {
        const on = s.passportOpen && s.passportTab === tab;
        return (
          <Tooltip key={tab} label={label} placement="left">
            <button
              type="button"
              className={on ? 'bg-accent text-accent-text' : 'text-content-secondary hover:text-content'}
              style={segmentStyle(on)}
              onClick={() => s.openPassport(tab)}
              aria-label={label}
              {...(tab === 'badges' ? { 'data-atlas-badges-btn': true } : {})}
            >
              <Icon size={16} />
            </button>
          </Tooltip>
        );
      })}
    </nav>
  );
}
