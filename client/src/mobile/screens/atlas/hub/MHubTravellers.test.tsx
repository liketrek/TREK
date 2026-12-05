import { describe, expect, it } from 'vitest';
import { buildGlobeState } from '../../../../../tests/helpers/atlasGlobeState';
import { fireEvent, render, screen, within } from '../../../../../tests/helpers/render';
import MHubTravellers from './MHubTravellers';

function person(id: number, username: string, countries: number, over: Record<string, unknown> = {}) {
  return {
    id,
    username,
    avatar_url: null,
    countries,
    continents: 2,
    regions: 9,
    flightKm: 0,
    codes: [],
    badges: [],
    ...over,
  };
}

const RANKING = [
  person(2, 'ann', 20, { avatar_url: 'https://example.test/ann.png', continents: 4, regions: 31 }),
  person(1, 'me', 12),
  person(3, 'bob', 8),
  person(4, 'cy', 3),
];

const rowOf = (name: string) => screen.getByText(name).closest('button') as HTMLElement;

describe('MHubTravellers', () => {
  it('FE-ATLAS2-MOBILE-120: loads the travellers and shows being visible as a switch that hides on a tap', () => {
    const s = buildGlobeState();
    render(<MHubTravellers s={s} />);
    expect(s.loadPeople).toHaveBeenCalledOnce();
    const visible = screen.getByRole('switch', { name: 'atlas.globe.visibleToOthers' });
    expect(visible).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(visible);
    expect(s.setHidden).toHaveBeenCalledWith(true);
    // Nothing loaded yet: no list and no empty state.
    expect(screen.queryByText('atlas.globe.noTravellers')).toBeNull();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-121: a hidden traveller sees the switch off and turns it back on', () => {
    const s = buildGlobeState({ hidden: true });
    render(<MHubTravellers s={s} />);
    const visible = screen.getByRole('switch', { name: 'atlas.globe.visibleToOthers' });
    expect(visible).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(visible);
    expect(s.setHidden).toHaveBeenCalledWith(false);
  });

  it('FE-ATLAS2-MOBILE-122: alone on the instance there is nobody to rank', () => {
    render(<MHubTravellers s={buildGlobeState({ ranking: [person(1, 'me', 3)] })} />);
    expect(screen.getByText('atlas.globe.noTravellers')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-123: the ranking numbers every traveller, marks the reader and opens the others', () => {
    const s = buildGlobeState({ ranking: RANKING, me: { id: 1 } });
    render(<MHubTravellers s={s} />);
    const list = screen.getByRole('list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getByRole('heading', { name: 'atlas.globe.ranking' }).parentElement?.textContent).toContain('4');
    expect(rowOf('me')).toBeDisabled();
    expect(within(rowOf('me')).getByText('atlas.globe.you')).toBeInTheDocument();
    expect(within(rowOf('bob')).queryByText('atlas.globe.you')).toBeNull();
    fireEvent.click(rowOf('bob'));
    expect(s.setProfileId).toHaveBeenCalledWith(3);
    expect(within(rowOf('ann')).getByText('20')).toBeInTheDocument();
    expect(within(rowOf('ann')).getByText('31')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-124: the first three wear the podium, the rest a plain number', () => {
    render(<MHubTravellers s={buildGlobeState({ ranking: RANKING, me: { id: 1 } })} />);
    const place = (name: string) => rowOf(name).firstElementChild as HTMLElement;
    expect(place('ann').textContent).toBe('1');
    expect(place('ann').getAttribute('style')).toContain('box-shadow');
    expect(place('bob').getAttribute('style')).toContain('box-shadow');
    expect(place('cy').textContent).toBe('4');
    expect(place('cy').getAttribute('style')).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-125: a picture where there is one, otherwise the first letter', () => {
    render(<MHubTravellers s={buildGlobeState({ ranking: RANKING, me: { id: 1 } })} />);
    expect(rowOf('ann').querySelector('img')?.getAttribute('src')).toBe('https://example.test/ann.png');
    expect(within(rowOf('bob')).getByText('B')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-126: a profile shows the figures and the badges and starts the comparison', () => {
    const profile = person(3, 'bob', 8, {
      flightKm: 52400,
      badges: [
        {
          id: 'x',
          motif: 'countries',
          tier: 'gold',
          target: 10,
          titleKey: 'badge.x',
          params: { country: 'FR' },
        },
        { id: 'y', motif: 'earth', tier: 'bronze', target: 40075, titleKey: 'badge.y' },
      ],
    });
    const s = buildGlobeState({ ranking: RANKING, profile, badges: [1, 2, 3, 4, 5] });
    render(<MHubTravellers s={s} />);
    const sheet = screen.getByRole('dialog', { name: 'bob' });
    expect(within(sheet).getByText('atlas.globe.collected:2,5')).toBeInTheDocument();
    expect(within(sheet).getByText('52k')).toBeInTheDocument();
    expect(within(sheet).getByText('badge.x:name-FR')).toBeInTheDocument();
    expect(within(sheet).getByText('badge.y:')).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: 'atlas.globe.compareOnGlobe' }));
    expect(s.setProfileId).toHaveBeenCalledWith(null);
    expect(s.startCompare).toHaveBeenCalledWith(profile);
  });

  it('FE-ATLAS2-MOBILE-127: a profile without badges says so and its close button closes it', () => {
    const s = buildGlobeState({ profile: person(3, 'bob', 8) });
    render(<MHubTravellers s={s} />);
    const sheet = screen.getByRole('dialog', { name: 'bob' });
    expect(within(sheet).getByText('atlas.globe.noBadgesYet')).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: 'common.close' }));
    expect(s.setProfileId).toHaveBeenCalledWith(null);
  });
});
