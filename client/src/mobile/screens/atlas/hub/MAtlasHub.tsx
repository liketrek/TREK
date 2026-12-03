import { Globe2 } from 'lucide-react';
import React from 'react';
import type { AtlasGlobeState } from '../../../../pages/atlas/useAtlasGlobe';
import { useHubTabs } from '../../../../pages/atlas/useHubTabs';
import MChip from '../../../components/MChip';
import MChipStrip from '../../../components/MChipStrip';
import MSheet from '../../../components/MSheet';
import { FormSheetBody, FormSheetHeader } from '../../trip/sheets/PlSheetChrome';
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
      form
      className="h-full"
    >
      <FormSheetHeader
        icon={Globe2}
        title={s.t('atlas.globe.hub')}
        subtitle={tab === 'badges' ? s.t('atlas.globe.collected', { earned, total: s.badges.length }) : undefined}
        onClose={close}
        closeLabel={s.t('common.close')}
      />
      <MChipStrip label={s.t('atlas.globe.hub')} className="flex-none gap-2 px-[18px] pb-2">
        {tabs.map(({ tab: k, label, Icon }) => (
          <MChip
            key={k}
            pressable
            active={tab === k}
            className="min-h-11"
            onClick={() => {
              s.setPassportTab(k);
              s.setProfileId(null);
            }}
          >
            <Icon size={15} strokeWidth={2} aria-hidden /> {label}
          </MChip>
        ))}
      </MChipStrip>
      <FormSheetBody>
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
      </FormSheetBody>
    </MSheet>
  );
}
