// FE-ATLAS2-VIEWB-050 to FE-ATLAS2-VIEWB-055: the travellers of this instance, ranked.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { viewState } from '../../../tests/helpers/atlasGlobeViews';
import AtlasGlobeTravellers from './AtlasGlobeTravellers';
import { expectInlineStyle } from '../../../tests/helpers/css';

function person(id: number, username: string, over: Record<string, unknown> = {}) {
  return {
    id,
    username,
    avatar_url: null,
    countries: 10 - id,
    continents: 2,
    regions: 5,
    flightKm: 12_600,
    codes: [],
    badges: [],
    ...over,
  };
}

describe('AtlasGlobeTravellers', () => {
  it('FE-ATLAS2-VIEWB-050: it loads the people once and shows a placeholder until the ranking is there', () => {
    const loadPeople = vi.fn();
    render(<AtlasGlobeTravellers s={viewState({ loadPeople, ranking: null })} />);
    expect(loadPeople).toHaveBeenCalledTimes(1);
    expect(screen.getByText('…')).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-051: alone on the instance it shows the empty state', () => {
    render(<AtlasGlobeTravellers s={viewState({ ranking: [person(1, 'me')], me: { id: 1 } })} />);
    expect(screen.getByText('atlas.globe.noTravellers')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-052: the visibility switch reflects and flips the hidden flag', () => {
    const setHidden = vi.fn();
    const { rerender } = render(<AtlasGlobeTravellers s={viewState({ hidden: false, setHidden, ranking: [] })} />);
    const sw = screen.getByRole('button', { name: 'atlas.globe.visibleToOthers' });
    expect(sw).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(sw);
    expect(setHidden).toHaveBeenCalledWith(true);
    rerender(<AtlasGlobeTravellers s={viewState({ hidden: true, setHidden, ranking: [] })} />);
    const off = screen.getByRole('button', { name: 'atlas.globe.visibleToOthers' });
    expect(off).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(off);
    expect(setHidden).toHaveBeenLastCalledWith(false);
  });

  it('FE-ATLAS2-VIEWB-053: the ranking lists everyone with place, figures and flight thousands; your row is marked and closed', () => {
    const setProfileId = vi.fn();
    const ranking = [
      person(1, 'anna', { avatar_url: '/a.png' }),
      person(2, 'bob'),
      person(3, 'carla'),
      person(4, 'dave'),
    ];
    render(<AtlasGlobeTravellers s={viewState({ ranking, me: { id: 2 }, setProfileId })} />);
    expect(screen.getByRole('heading', { name: 'atlas.globe.ranking' })).toBeInTheDocument();
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(4);
    const first = within(items[0]).getByRole('button');
    expect(first.querySelector('img')).toHaveAttribute('src', '/a.png');
    expectInlineStyle(within(first).getByText('1'), { color: 'var(--accent)' });
    expect(within(first).getByText('9')).toBeInTheDocument();
    expect(within(first).getByText('13k')).toBeInTheDocument();
    fireEvent.click(first);
    expect(setProfileId).toHaveBeenCalledWith(1);

    const mine = within(items[1]).getByRole('button');
    expect(mine).toBeDisabled();
    expect(mine).toHaveTextContent('bob (atlas.globe.you)');
    expect(within(mine).getByText('B')).toBeInTheDocument();

    const fourth = within(items[3]).getByRole('button');
    expectInlineStyle(within(fourth).getByText('4'), { color: 'var(--text-muted)' });
    expect(within(fourth).getByText('D')).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-054: the ranking count stands beside its title', () => {
    render(<AtlasGlobeTravellers s={viewState({ ranking: [person(1, 'a'), person(2, 'b')] })} />);
    const section = screen.getByRole('heading', { name: 'atlas.globe.ranking' }).closest('section');
    expect(section).not.toBeNull();
    expect(within(section as HTMLElement).getAllByText('2').length).toBeGreaterThan(0);
  });

  it('FE-ATLAS2-VIEWB-055: with nobody signed in no row is taken as yours', () => {
    render(<AtlasGlobeTravellers s={viewState({ ranking: [person(1, 'a'), person(2, 'b')], me: null })} />);
    for (const btn of screen.getAllByRole('listitem').map((li) => within(li).getByRole('button'))) {
      expect(btn).toBeEnabled();
    }
    expect(screen.queryByText(/atlas.globe.you/)).not.toBeInTheDocument();
  });
});
