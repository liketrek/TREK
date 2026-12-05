import React from 'react';
import { segmentStyle } from '../../components/Map/mapControlShadow';
import { Tooltip } from '../../components/shared/Tooltip';
import type { AtlasGlobeState } from './useAtlasGlobe';
import { useHubTabs } from './useHubTabs';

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
