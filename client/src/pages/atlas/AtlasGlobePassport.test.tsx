// FE-ATLAS2-VIEWB-080 to FE-ATLAS2-VIEWB-089: the Atlas hub dialog and another traveller's page.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { viewBadge, viewState } from '../../../tests/helpers/atlasGlobeViews';
import { fireEvent, render, screen } from '../../../tests/helpers/render';
import { useAddonStore } from '../../store/addonStore';
import AtlasGlobePassport from './AtlasGlobePassport';

vi.mock('./AtlasGlobeOverview', () => ({ default: () => <div>tab-overview</div> }));
vi.mock('./AtlasGlobeWishlist', () => ({ default: () => <div>tab-wishlist</div> }));
vi.mock('./AtlasGlobeDawarich', () => ({ default: () => <div>tab-dawarich</div> }));
vi.mock('./AtlasGlobeTours', () => ({ default: () => <div>tab-tours</div> }));
vi.mock('./AtlasGlobeBadges', () => ({ default: () => <div>tab-badges</div> }));
vi.mock('./AtlasGlobeTravellers', () => ({ default: () => <div>tab-travellers</div> }));

type AddonList = ReturnType<typeof useAddonStore.getState>['addons'];

afterEach(() => {
  useAddonStore.setState({ addons: [], loaded: false });
});

function profile(over: Record<string, unknown> = {}) {
  return {
    id: 9,
    username: 'zoe',
    avatar_url: null,
    countries: 21,
    continents: 4,
    regions: 33,
    flightKm: 48_400,
    codes: ['FR', 'JP'],
    badges: [],
    ...over,
  };
}

describe('AtlasGlobePassport', () => {
  it('FE-ATLAS2-VIEWB-080: closed, it renders nothing', () => {
    const { container } = render(<AtlasGlobePassport s={viewState({ passportOpen: false })} />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-081: open on statistics, it shows the hub title and the overview tab', () => {
    render(<AtlasGlobePassport s={viewState({ passportOpen: true, passportTab: 'overview' })} />);
    expect(screen.getByRole('heading', { name: 'atlas.globe.hub' })).toBeInTheDocument();
    expect(screen.getByText('tab-overview')).toBeInTheDocument();
    expect(screen.queryByText(/atlas\.globe\.collected/)).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-082: on badges, the header counts the earned ones', () => {
    const badges = [viewBadge({ id: 'a', earned: true }), viewBadge({ id: 'b' }), viewBadge({ id: 'c', earned: true })];
    render(<AtlasGlobePassport s={viewState({ passportOpen: true, passportTab: 'badges', badges })} />);
    expect(screen.getByText('tab-badges')).toBeInTheDocument();
    expect(screen.getByText('atlas.globe.collected[earned=2,total=3]')).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-083: each tab shows its own view', () => {
    const cases: Array<[string, string]> = [
      ['wishlist', 'tab-wishlist'],
      ['dawarich', 'tab-dawarich'],
      ['tours', 'tab-tours'],
      ['travellers', 'tab-travellers'],
    ];
    for (const [tab, text] of cases) {
      const { unmount } = render(<AtlasGlobePassport s={viewState({ passportOpen: true, passportTab: tab })} />);
      expect(screen.getByText(text)).toBeInTheDocument();
      unmount();
    }
  });

  it('FE-ATLAS2-VIEWB-084: the tab bar lists the enabled tabs; picking one switches and leaves a profile', () => {
    useAddonStore.setState({
      addons: [{ id: 'tours', name: 'Tours', type: 'trip', icon: 'm', enabled: true }] as unknown as AddonList,
      loaded: true,
    });
    const setPassportTab = vi.fn();
    const setProfileId = vi.fn();
    render(
      <AtlasGlobePassport
        s={viewState({
          passportOpen: true,
          passportTab: 'overview',
          dawarichEnabled: true,
          compareEnabled: true,
          setPassportTab,
          setProfileId,
        })}
      />
    );
    for (const label of [
      'atlas.statsTab',
      'atlas.globe.badges',
      'atlas.bucketTab',
      'dawarich.title',
      'tours.mode.tours',
      'atlas.globe.travellers',
    ]) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'atlas.statsTab' }).className).toContain('bg-surface-card');
    fireEvent.click(screen.getByRole('button', { name: 'atlas.globe.travellers' }));
    expect(setPassportTab).toHaveBeenCalledWith('travellers');
    expect(setProfileId).toHaveBeenCalledWith(null);
  });

  it('FE-ATLAS2-VIEWB-085: the header close button closes the hub', () => {
    const setPassportOpen = vi.fn();
    render(<AtlasGlobePassport s={viewState({ passportOpen: true, setPassportOpen })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(setPassportOpen).toHaveBeenCalledWith(false);
  });

  it('FE-ATLAS2-VIEWB-086: a traveller profile shows their figures and initial, goes back and compares on the globe', () => {
    const p = profile();
    const setProfileId = vi.fn();
    const startCompare = vi.fn();
    render(
      <AtlasGlobePassport
        s={viewState({
          passportOpen: true,
          passportTab: 'travellers',
          profile: p,
          badges: [viewBadge(), viewBadge({ id: 'x' })],
          setProfileId,
          startCompare,
        })}
      />
    );
    expect(screen.queryByText('tab-travellers')).not.toBeInTheDocument();
    expect(screen.getByText('zoe')).toBeInTheDocument();
    expect(screen.getByText('Z')).toBeInTheDocument();
    expect(screen.getByText('atlas.globe.collected[earned=0,total=2]')).toBeInTheDocument();
    expect(screen.getByText('21')).toBeInTheDocument();
    expect(screen.getByText('33')).toBeInTheDocument();
    expect(screen.getByText('48k')).toBeInTheDocument();
    expect(screen.getByText('atlas.globe.noBadgesYet')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /atlas.globe.compareOnGlobe/ }));
    expect(startCompare).toHaveBeenCalledWith(p);
    fireEvent.click(screen.getByRole('button', { name: 'common.back' }));
    expect(setProfileId).toHaveBeenCalledWith(null);
  });

  it('FE-ATLAS2-VIEWB-087: a profile with a picture shows it instead of the initial', () => {
    render(
      <AtlasGlobePassport
        s={viewState({ passportOpen: true, passportTab: 'travellers', profile: profile({ avatar_url: '/z.png' }) })}
      />
    );
    expect(document.querySelector('img[src="/z.png"]')).not.toBeNull();
    expect(screen.queryByText('Z')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-088: their medals carry the step, the country by name and the year reached', () => {
    const resolveName = (code: string) => (code === 'FR' ? 'France' : '');
    const badges = [
      {
        id: 'c10',
        motif: 'countries',
        tier: 'gold',
        titleKey: 'atlas.badge.c',
        params: { country: 'FR' },
        year: 2019,
        target: 10,
      },
      {
        id: 'u',
        motif: 'first',
        tier: 'bronze',
        titleKey: 'atlas.badge.u',
        params: { country: 'XX' },
        year: null,
        target: 1,
      },
      { id: 'n', motif: 'moon', tier: 'silver', titleKey: 'atlas.badge.n', target: 1 },
    ];
    render(
      <AtlasGlobePassport
        s={viewState({
          passportOpen: true,
          passportTab: 'travellers',
          profile: profile({ badges }),
          resolveName,
        })}
      />
    );
    expect(screen.getByText('atlas.badge.c[country=France]')).toBeInTheDocument();
    expect(screen.getByText('atlas.badge.u[country=XX]')).toBeInTheDocument();
    // A badge without params still gets an (empty) params object.
    expect(screen.getByText('atlas.badge.n[]')).toBeInTheDocument();
    expect(screen.getByText('atlas.globe.reachedIn[year=2019]')).toBeInTheDocument();
    expect(screen.getAllByText(/atlas\.globe\.reachedIn/)).toHaveLength(1);
    // The stepped medal carries its number; the ids keep each medal's gradients apart.
    expect(screen.getByText('10')).toBeInTheDocument();
    expect(document.querySelector('#bm-p9-c10-r')).not.toBeNull();
    expect(screen.queryByText('atlas.globe.noBadgesYet')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-089: the travellers tab without a profile shows the list', () => {
    render(<AtlasGlobePassport s={viewState({ passportOpen: true, passportTab: 'travellers', profile: null })} />);
    expect(screen.getByText('tab-travellers')).toBeInTheDocument();
  });
});
