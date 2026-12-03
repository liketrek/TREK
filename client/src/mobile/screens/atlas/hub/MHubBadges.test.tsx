import type { Badge } from '@trek/shared';
import { describe, expect, it } from 'vitest';
import { buildGlobeState } from '../../../../../tests/helpers/atlasGlobeState';
import { fireEvent, render, screen, within } from '../../../../../tests/helpers/render';
import MHubBadges from './MHubBadges';

function badge(over: Partial<Badge>): Badge {
  return {
    id: 'b',
    category: 'countries',
    motif: 'countries',
    tier: 'bronze',
    titleKey: 'badge.title',
    descKey: 'badge.desc',
    earned: false,
    current: 0,
    target: 1,
    ...over,
  };
}

const FIVE = badge({
  id: 'c5',
  titleKey: 'badge.c5',
  descKey: 'badge.c5.desc',
  earned: true,
  current: 5,
  target: 5,
  year: 2021,
  country: 'FR',
});
const TEN = badge({
  id: 'c10',
  tier: 'silver',
  titleKey: 'badge.c10',
  descKey: 'badge.c10.desc',
  current: 7,
  target: 10,
});
const REGION = badge({
  id: 'r1',
  category: 'regions',
  motif: 'region',
  tier: 'gold',
  titleKey: 'badge.region',
  descKey: 'badge.region.desc',
  params: { country: 'DE' },
  current: 2,
  target: 5,
});
const NO_YEAR = badge({
  id: 'k1',
  category: 'continents',
  motif: 'continents',
  titleKey: 'badge.k1',
  earned: true,
  current: 2,
  target: 2,
});

const BADGES = [FIVE, TEN, REGION, NO_YEAR];

const dialog = () => screen.getByRole('dialog');
const openBadge = (title: string) => fireEvent.click(screen.getByText(title).closest('button') as HTMLElement);

describe('MHubBadges', () => {
  it('FE-ATLAS2-MOBILE-080: every category with badges is a section counting the earned ones, empty ones are left out', () => {
    render(<MHubBadges s={buildGlobeState({ badges: BADGES })} />);
    const countries = screen.getByRole('heading', { name: 'atlas.badgeCat.countries' }).closest('section');
    expect(within(countries as HTMLElement).getByText('1 / 2')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'atlas.badgeCat.regions' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'atlas.badgeCat.flights' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-081: an earned badge shows its year, an open one how far it got, a country in its title by name', () => {
    render(<MHubBadges s={buildGlobeState({ badges: BADGES })} />);
    expect(screen.getByText('2021')).toBeInTheDocument();
    expect(screen.getByText('7 / 10')).toBeInTheDocument();
    expect(screen.getByText('badge.region:name-DE')).toBeInTheDocument();
    // Earned without a year: no figure under it.
    const k1 = screen.getByText('badge.k1:').closest('button') as HTMLElement;
    expect(k1.lastElementChild?.textContent).toBe('');
  });

  it('FE-ATLAS2-MOBILE-082: a tap opens the badge sheet with its tier, how to earn it, the progress and its stages', () => {
    render(<MHubBadges s={buildGlobeState({ badges: BADGES })} />);
    openBadge('badge.c10:');
    const sheet = dialog();
    expect(sheet).toHaveAttribute('aria-label', 'badge.c10:');
    expect(within(sheet).getByText('atlas.badgeTier.silver')).toBeInTheDocument();
    expect(within(sheet).getByText('atlas.badgeCat.countries')).toBeInTheDocument();
    expect(within(sheet).getByText('atlas.globe.howTo')).toBeInTheDocument();
    expect(within(sheet).getByText('badge.c10.desc:,10')).toBeInTheDocument();
    expect(within(sheet).getByText('atlas.globe.toGo')).toBeInTheDocument();
    expect(within(sheet).getByText('3')).toBeInTheDocument();
    expect(within(sheet).queryByText('atlas.globe.reached')).toBeNull();
    expect(within(sheet).queryByText('atlas.globe.travellers')).toBeNull();
    const stages = within(sheet).getByRole('heading', { name: 'atlas.globe.stages' }).closest('section') as HTMLElement;
    expect(within(stages).getByText('1 / 2')).toBeInTheDocument();
    const current = within(stages)
      .getAllByRole('button')
      .find((b) => b.getAttribute('aria-current') === 'true');
    expect(current?.textContent).toContain('badge.c10:');
  });

  it('FE-ATLAS2-MOBILE-083: a stage opens that badge, which as earned shows the year and the country it was made by', () => {
    render(<MHubBadges s={buildGlobeState({ badges: BADGES })} />);
    openBadge('badge.c10:');
    const stages = within(dialog())
      .getByRole('heading', { name: 'atlas.globe.stages' })
      .closest('section') as HTMLElement;
    fireEvent.click(within(stages).getByText('badge.c5:').closest('button') as HTMLElement);
    const sheet = dialog();
    expect(sheet).toHaveAttribute('aria-label', 'badge.c5:');
    expect(within(sheet).getAllByText('atlas.globe.reached')).toHaveLength(2);
    expect(within(sheet).getAllByText('2021').length).toBeGreaterThan(0);
    expect(within(sheet).getByText('atlas.globe.madeBy')).toBeInTheDocument();
    expect(within(sheet).getByText('name-FR')).toBeInTheDocument();
    expect(within(sheet).getByText('badge.c5.desc:name-FR,5')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-084: an earned badge without a year shows a tick, a region badge has no stages', () => {
    render(<MHubBadges s={buildGlobeState({ badges: BADGES })} />);
    openBadge('badge.k1:');
    expect(within(dialog()).getByText('✓')).toBeInTheDocument();
    expect(within(dialog()).queryByText('atlas.globe.stages')).toBeNull();
    fireEvent.click(within(dialog()).getByRole('button', { name: 'common.close' }));
    expect(screen.queryByText('atlas.globe.howTo')).toBeNull();
    openBadge('badge.region:name-DE');
    expect(within(dialog()).queryByText('atlas.globe.stages')).toBeNull();
    expect(within(dialog()).getByText('badge.region.desc:,5')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-085: with comparing on, the sheet loads the travellers and shows how many hold the badge', () => {
    const people = [{ badges: [{ id: 'c10' }] }, { badges: [] }];
    const s = buildGlobeState({ badges: BADGES, compareEnabled: true, people });
    render(<MHubBadges s={s} />);
    expect(s.loadPeople).not.toHaveBeenCalled();
    openBadge('badge.c10:');
    expect(s.loadPeople).toHaveBeenCalledOnce();
    const holders = within(dialog()).getByText('atlas.globe.travellers');
    expect(holders.parentElement).toHaveClass('bg-m-ic');
    expect(holders.nextElementSibling).toHaveTextContent('1 / 3');
    expect(holders.parentElement?.parentElement?.children).toHaveLength(3);
  });

  it('FE-ATLAS2-MOBILE-086: with comparing off, no travellers are loaded', () => {
    const s = buildGlobeState({ badges: BADGES });
    render(<MHubBadges s={s} />);
    openBadge('badge.c10:');
    expect(s.loadPeople).not.toHaveBeenCalled();
  });

  it('FE-ATLAS2-MOBILE-087: no badges at all renders no section', () => {
    render(<MHubBadges s={buildGlobeState({ badges: [] })} />);
    expect(screen.queryByRole('heading')).toBeNull();
  });
});
