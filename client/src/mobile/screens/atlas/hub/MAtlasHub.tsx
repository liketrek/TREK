import { X } from 'lucide-react';
import React from 'react';
import { useHubTabs } from '../../../../pages/atlas/AtlasHubRail';
import type { AtlasGlobeState } from '../../../../pages/atlas/useAtlasGlobe';
import MChip from '../../../components/MChip';
import MChipStrip from '../../../components/MChipStrip';
import MIconBtn from '../../../components/MIconBtn';
import MSheet from '../../../components/MSheet';
import MHubBadges from './MHubBadges';
import MHubDawarich from './MHubDawarich';
import MHubOverview from './MHubOverview';
import MHubTours from './MHubTours';
import MHubTravellers from './MHubTravellers';
import MHubWishlist from './MHubWishlist';

/**
 * The Atlas hub on the phone: a sheet that rises over the globe, with the tabs
 * as a strip of chips under the title and each tab laid out for a narrow
 * screen. Badge details, a traveller's profile and a new wish open as sheets
 * of their own on top.
 */
export default function MAtlasHub({ s }: { s: AtlasGlobeState }): React.ReactElement {
  const tabs = useHubTabs(s);
  const tab = s.passportTab;
  const close = () => s.setPassportOpen(false);
  const earned = s.badges.filter((b) => b.earned).length;
  return (
    <MSheet
      open={s.passportOpen}
      onClose={close}
      variant="bottom"
      ariaLabel={s.t('atlas.globe.hub')}
      className="h-full"
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-start gap-3 px-5 pb-3 pt-5">
          <div className="min-w-0 flex-1">
            <div className="text-title font-bold leading-tight text-m-ink">{s.t('atlas.globe.hub')}</div>
            <div className="text-caption text-m-muted">
              {s.t('atlas.globe.collected', { earned, total: s.badges.length })}
            </div>
          </div>
          <MIconBtn variant="neutral" size={34} ariaLabel={s.t('common.close')} onClick={close}>
            <X size={17} />
          </MIconBtn>
        </div>
        <MChipStrip label={s.t('atlas.globe.hub')} className="gap-2 px-5 pb-3">
          {tabs.map(({ tab: k, label, Icon }) => (
            <MChip
              key={k}
              pressable
              active={tab === k}
              onClick={() => {
                s.setPassportTab(k);
                s.setProfileId(null);
              }}
            >
              <Icon size={13} strokeWidth={2.2} /> {label}
            </MChip>
          ))}
        </MChipStrip>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-8 pt-1">
          {tab === 'overview' ? (
            <MHubOverview s={s} />
          ) : tab === 'badges' ? (
            <MHubBadges s={s} />
          ) : tab === 'wishlist' ? (
            <MHubWishlist s={s} />
          ) : tab === 'dawarich' ? (
            <MHubDawarich s={s} />
          ) : tab === 'tours' ? (
            <MHubTours s={s} />
          ) : (
            <MHubTravellers s={s} />
          )}
        </div>
      </div>
    </MSheet>
  );
}
