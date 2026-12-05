// FE-ATLAS2-VIEWB-070 to FE-ATLAS2-VIEWB-073: the column of hub buttons on the map.
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { viewState } from '../../../tests/helpers/atlasGlobeViews';
import { useAddonStore } from '../../store/addonStore';
import AtlasHubRail from './AtlasHubRail';

type AddonList = ReturnType<typeof useAddonStore.getState>['addons'];

function toursOn(enabled: boolean) {
  const addons = [{ id: 'tours', name: 'Tours', type: 'trip', icon: 'mountain', enabled }] as unknown as AddonList;
  useAddonStore.setState({ addons, loaded: true });
}

afterEach(() => {
  useAddonStore.setState({ addons: [], loaded: false });
});

describe('AtlasHubRail', () => {
  it('FE-ATLAS2-VIEWB-070: the base rail holds statistics, badges and wishlist, labelled by the hub', () => {
    render(<AtlasHubRail s={viewState()} className="end-4" />);
    const nav = screen.getByRole('navigation', { name: 'atlas.globe.hub' });
    expect(nav.className).toContain('end-4');
    const labels = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(labels).toEqual(['atlas.statsTab', 'atlas.globe.badges', 'atlas.bucketTab']);
  });

  it('FE-ATLAS2-VIEWB-071: Dawarich, tours and travellers join when they are on', () => {
    toursOn(true);
    render(<AtlasHubRail s={viewState({ dawarichEnabled: true, compareEnabled: true })} className="" />);
    const labels = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(labels).toEqual([
      'atlas.statsTab',
      'atlas.globe.badges',
      'atlas.bucketTab',
      'dawarich.title',
      'tours.mode.tours',
      'atlas.globe.travellers',
    ]);
  });

  it('FE-ATLAS2-VIEWB-072: a click opens that tab, and the badges button is the one a new badge flies into', () => {
    toursOn(false);
    const openPassport = vi.fn();
    render(<AtlasHubRail s={viewState({ openPassport })} className="" />);
    expect(screen.queryByRole('button', { name: 'tours.mode.tours' })).not.toBeInTheDocument();
    const badges = screen.getByRole('button', { name: 'atlas.globe.badges' });
    expect(badges).toHaveAttribute('data-atlas-badges-btn', 'true');
    expect(screen.getByRole('button', { name: 'atlas.statsTab' })).not.toHaveAttribute('data-atlas-badges-btn');
    fireEvent.click(badges);
    expect(openPassport).toHaveBeenCalledWith('badges');
  });

  it('FE-ATLAS2-VIEWB-073: only the open tab of an open hub is lit', () => {
    const { rerender } = render(
      <AtlasHubRail s={viewState({ passportOpen: true, passportTab: 'wishlist' })} className="" />
    );
    expect(screen.getByRole('button', { name: 'atlas.bucketTab' }).className).toContain('bg-accent');
    expect(screen.getByRole('button', { name: 'atlas.statsTab' }).className).not.toContain('bg-accent');
    rerender(<AtlasHubRail s={viewState({ passportOpen: false, passportTab: 'wishlist' })} className="" />);
    expect(screen.getByRole('button', { name: 'atlas.bucketTab' }).className).not.toContain('bg-accent');
  });
});
