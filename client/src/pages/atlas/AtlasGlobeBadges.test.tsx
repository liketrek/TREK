// FE-ATLAS2-VIEWA-020 to FE-ATLAS2-VIEWA-031: the badges tab of the Atlas hub, overview and detail page.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { buildViewBadge, buildViewState } from '../../../tests/helpers/atlasViewState';
import AtlasGlobeBadges from './AtlasGlobeBadges';

const FIVE = buildViewBadge({ id: 'countries-5', target: 5, current: 5, earned: true, year: 2021, country: 'FR' });
const TEN = buildViewBadge({ id: 'countries-10', target: 10, current: 5, tier: 'silver' });
const REGION = buildViewBadge({
  id: 'region-fr',
  category: 'regions',
  motif: 'region',
  titleKey: 'atlas.badge.region.title',
  descKey: 'atlas.badge.region.desc',
  params: { country: 'FR' },
  earned: true,
  current: 13,
  target: 13,
});

function tile(name: RegExp): HTMLElement {
  return screen.getByRole('button', { name });
}

describe('AtlasGlobeBadges overview', () => {
  it('FE-ATLAS2-VIEWA-020: one section per category that has badges, with its earned count', () => {
    const s = buildViewState({ badges: [FIVE, TEN, REGION] });
    render(<AtlasGlobeBadges s={s} />);
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(['atlas.badgeCat.countries', 'atlas.badgeCat.regions']);
    const countries = screen.getByText('atlas.badgeCat.countries').closest('section') as HTMLElement;
    expect(within(countries).getByText('1 / 2')).toBeInTheDocument();
    const regions = screen.getByText('atlas.badgeCat.regions').closest('section') as HTMLElement;
    expect(within(regions).getByText('1 / 1')).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-021: an earned tile names its year, an open one its progress, a country param its name', () => {
    const s = buildViewState({ badges: [FIVE, TEN, REGION] });
    render(<AtlasGlobeBadges s={s} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons[0]).toHaveAttribute('data-earned', '1');
    expect(buttons[0]).toHaveTextContent('2021');
    expect(buttons[1]).toHaveAttribute('data-earned', '0');
    expect(buttons[1]).toHaveTextContent('5 / 10');
    expect(buttons[2]).toHaveTextContent('atlas.badge.region.title(country=France)');
  });

  it('FE-ATLAS2-VIEWA-022: an earned tile without a year shows no second line; unknown country codes stay', () => {
    const b = buildViewBadge({ id: 'x', earned: true, year: null, params: { country: 'XX' } });
    const s = buildViewState({ badges: [b] });
    render(<AtlasGlobeBadges s={s} />);
    const button = screen.getAllByRole('button')[0];
    expect(button).toHaveTextContent('atlas.badge.countries.title(country=XX)');
    expect(button.querySelectorAll('span.tabular-nums')).toHaveLength(0);
  });

  it('FE-ATLAS2-VIEWA-023: the pointer tilts a medal and leaving straightens it', () => {
    const s = buildViewState({ badges: [TEN] });
    render(<AtlasGlobeBadges s={s} />);
    const button = screen.getAllByRole('button')[0];
    button.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect;
    fireEvent.pointerMove(button, { clientX: 75, clientY: 25 });
    expect(button.style.getPropertyValue('--mx')).toBe('75%');
    expect(button.style.getPropertyValue('--my')).toBe('25%');
    expect(button.style.getPropertyValue('--rx')).toBe(`${25 / 9}deg`);
    expect(button.style.getPropertyValue('--ry')).toBe(`${25 / 9}deg`);
    fireEvent.pointerMove(button, { clientX: 1000, clientY: -1000 });
    expect(button.style.getPropertyValue('--rx')).toBe('12deg');
    expect(button.style.getPropertyValue('--ry')).toBe('12deg');
    fireEvent.pointerLeave(button);
    expect(button.style.getPropertyValue('--rx')).toBe('0deg');
    expect(button.style.getPropertyValue('--ry')).toBe('0deg');
  });

  it('FE-ATLAS2-VIEWA-024: no badges render no sections', () => {
    const s = buildViewState({ badges: [] });
    render(<AtlasGlobeBadges s={s} />);
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });
});

describe('AtlasGlobeBadges detail', () => {
  it('FE-ATLAS2-VIEWA-025: an open badge shows tier, how-to, progress, what is left and its stages', () => {
    const s = buildViewState({ badges: [FIVE, TEN, REGION] });
    render(<AtlasGlobeBadges s={s} />);
    fireEvent.click(screen.getAllByRole('button')[1]);
    expect(screen.getByRole('heading', { level: 3, name: 'atlas.badge.countries.title' })).toBeInTheDocument();
    expect(screen.getByText('atlas.badgeTier.silver')).toBeInTheDocument();
    expect(screen.getByText('atlas.globe.howTo')).toBeInTheDocument();
    expect(screen.getByText('atlas.badge.countries.desc(count=10)')).toBeInTheDocument();
    expect(screen.getByText('5 / 10')).toBeInTheDocument();
    expect(screen.getByText('atlas.globe.toGo')).toBeInTheDocument();
    expect(screen.getByText('atlas.globe.toGo').previousElementSibling).toHaveTextContent('5');
    expect(screen.queryByText('atlas.globe.reached')).not.toBeInTheDocument();
    expect(screen.queryByText('atlas.globe.madeBy')).not.toBeInTheDocument();
    expect(screen.queryByText('atlas.globe.holders')).not.toBeInTheDocument();
    expect(screen.getByText('atlas.globe.stages')).toBeInTheDocument();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(s.loadPeople).not.toHaveBeenCalled();
  });

  it('FE-ATLAS2-VIEWA-026: an earned badge says when and which country made it', () => {
    const s = buildViewState({ badges: [FIVE, TEN] });
    render(<AtlasGlobeBadges s={s} />);
    fireEvent.click(screen.getAllByRole('button')[0]);
    expect(screen.getAllByText('atlas.globe.reached')).toHaveLength(2);
    expect(screen.getByText('2021')).toBeInTheDocument();
    expect(screen.getByText('atlas.globe.madeBy')).toBeInTheDocument();
    expect(screen.getByText('France')).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-027: an earned badge without year shows a tick; a country without a name keeps its code', () => {
    const b = buildViewBadge({ id: 'only', earned: true, current: 5, target: 5, year: null, country: 'XX' });
    const s = buildViewState({ badges: [b] });
    render(<AtlasGlobeBadges s={s} />);
    fireEvent.click(screen.getAllByRole('button')[0]);
    expect(screen.getByText('✓')).toBeInTheDocument();
    expect(screen.getByText('XX')).toBeInTheDocument();
    // A single stage has no ladder.
    expect(screen.queryByText('atlas.globe.stages')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-028: with comparing on it loads the travellers and counts who holds the badge', () => {
    const people = [{ badges: [{ id: 'countries-5' }] }, { badges: [] }];
    const s = buildViewState({ badges: [FIVE, TEN], compareEnabled: true, people });
    render(<AtlasGlobeBadges s={s} />);
    fireEvent.click(screen.getAllByRole('button')[0]);
    expect(s.loadPeople).toHaveBeenCalledTimes(1);
    expect(screen.getByText('atlas.globe.holders')).toBeInTheDocument();
    // One other traveller plus the reader, out of two others plus the reader.
    expect(screen.getByText('2 / 3')).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-029: comparing on but travellers not loaded yet shows no holders tile', () => {
    const s = buildViewState({ badges: [TEN], compareEnabled: true, people: null });
    render(<AtlasGlobeBadges s={s} />);
    fireEvent.click(screen.getAllByRole('button')[0]);
    expect(s.loadPeople).toHaveBeenCalled();
    expect(screen.queryByText('atlas.globe.holders')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-030: a stage in the ladder opens that stage, the open one is marked current', () => {
    const s = buildViewState({ badges: [FIVE, TEN] });
    render(<AtlasGlobeBadges s={s} />);
    fireEvent.click(screen.getAllByRole('button')[1]);
    const stages = screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-current'));
    expect(stages).toHaveLength(2);
    expect(stages[1]).toHaveAttribute('aria-current', 'true');
    expect(stages[0]).toHaveAttribute('aria-current', 'false');
    fireEvent.click(stages[0]);
    expect(screen.getByText('atlas.globe.madeBy')).toBeInTheDocument();
    expect(screen.getAllByRole('button').filter((b) => b.getAttribute('aria-current') === 'true')).toHaveLength(1);
  });

  it('FE-ATLAS2-VIEWA-031: the back button returns to the overview; the detail medal tilts too', () => {
    const s = buildViewState({ badges: [FIVE, TEN] });
    const { container } = render(<AtlasGlobeBadges s={s} />);
    fireEvent.click(screen.getAllByRole('button')[1]);
    const medal = container.querySelector('div.ag-medal') as HTMLElement;
    medal.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 200 }) as DOMRect;
    fireEvent.pointerMove(medal, { clientX: 100, clientY: 100 });
    expect(medal.style.getPropertyValue('--rx')).toBe('0deg');
    expect(medal.style.getPropertyValue('--mx')).toBe('50%');
    fireEvent.pointerLeave(medal);
    expect(medal.style.getPropertyValue('--ry')).toBe('0deg');
    fireEvent.click(tile(/atlas\.badgeCat\.countries/));
    expect(screen.getByRole('heading', { level: 3, name: 'atlas.badgeCat.countries' })).toBeInTheDocument();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
  });
});
