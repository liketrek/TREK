import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildGlobeState } from '../../../../../tests/helpers/atlasGlobeState';
import { fireEvent, render, screen, within } from '../../../../../tests/helpers/render';
import { resetAllStores, seedInstanceAddons } from '../../../../../tests/helpers/store';
import type { AtlasHubTab } from '../../../../pages/atlas/useAtlasGlobe';
import MAtlasHub from './MAtlasHub';

// Each tab has its own test; the hub only decides which one stands in the sheet.
vi.mock('./MHubOverview', () => ({ default: () => <p>tab:overview</p> }));
vi.mock('./MHubBadges', () => ({ default: () => <p>tab:badges</p> }));
vi.mock('./MHubWishlist', () => ({ default: () => <p>tab:wishlist</p> }));
vi.mock('./MHubDawarich', () => ({ default: () => <p>tab:dawarich</p> }));
vi.mock('./MHubTours', () => ({ default: () => <p>tab:tours</p> }));
vi.mock('./MHubTravellers', () => ({ default: () => <p>tab:travellers</p> }));

const BADGES = [{ earned: true }, { earned: false }];

afterEach(() => {
  resetAllStores();
});

describe('MAtlasHub', () => {
  it('FE-ATLAS2-MOBILE-160: a closed hub renders nothing', () => {
    render(<MAtlasHub s={buildGlobeState()} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-161: the hub shows its tabs without the badge count in the overview', () => {
    render(<MAtlasHub s={buildGlobeState({ passportOpen: true, badges: BADGES })} />);
    const sheet = screen.getByRole('dialog', { name: 'atlas.globe.hub' });
    expect(within(sheet).queryByText('atlas.globe.collected:1,2')).not.toBeInTheDocument();
    const chips = within(within(sheet).getByRole('group', { name: 'atlas.globe.hub' })).getAllByRole('button');
    expect(chips.map((c) => c.textContent?.trim())).toEqual([
      'atlas.statsTab',
      'atlas.globe.badges',
      'atlas.bucketTab',
    ]);
    expect(within(sheet).getByRole('button', { name: 'atlas.statsTab' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows the badge count on the badges tab', () => {
    render(<MAtlasHub s={buildGlobeState({ passportOpen: true, passportTab: 'badges', badges: BADGES })} />);
    expect(screen.getByText('atlas.globe.collected:1,2')).toBeVisible();
  });

  it('FE-ATLAS2-MOBILE-162: Dawarich, tours and comparing each add their tab', () => {
    seedInstanceAddons(['tours']);
    render(<MAtlasHub s={buildGlobeState({ passportOpen: true, dawarichEnabled: true, compareEnabled: true })} />);
    const chips = within(screen.getByRole('group', { name: 'atlas.globe.hub' })).getAllByRole('button');
    expect(chips.map((c) => c.textContent?.trim())).toEqual([
      'atlas.statsTab',
      'atlas.globe.badges',
      'atlas.bucketTab',
      'dawarich.title',
      'tours.mode.tours',
      'atlas.globe.travellers',
    ]);
  });

  const TABS: Array<[string, AtlasHubTab]> = [
    ['163', 'overview'],
    ['166', 'badges'],
    ['167', 'wishlist'],
    ['168', 'dawarich'],
    ['169', 'tours'],
    ['170', 'travellers'],
  ];
  for (const [id, tab] of TABS) {
    it(`FE-ATLAS2-MOBILE-${id}: the ${tab} tab stands in the sheet when it is the open one`, () => {
      render(<MAtlasHub s={buildGlobeState({ passportOpen: true, passportTab: tab })} />);
      expect(screen.getByText(`tab:${tab}`)).toBeInTheDocument();
      expect(screen.getAllByText(/^tab:/)).toHaveLength(1);
    });
  }

  it('FE-ATLAS2-MOBILE-164: a chip switches the tab and leaves any open profile', () => {
    const s = buildGlobeState({ passportOpen: true });
    render(<MAtlasHub s={s} />);
    fireEvent.click(screen.getByRole('button', { name: 'atlas.bucketTab' }));
    expect(s.setPassportTab).toHaveBeenCalledWith('wishlist');
    expect(s.setProfileId).toHaveBeenCalledWith(null);
  });

  it('FE-ATLAS2-MOBILE-165: the close button closes the hub', () => {
    const s = buildGlobeState({ passportOpen: true });
    render(<MAtlasHub s={s} />);
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
    expect(s.setPassportOpen).toHaveBeenCalledWith(false);
  });
});
