// FE-ATLAS2-VIEWA-040 to FE-ATLAS2-VIEWA-049: the wishlist tab of the Atlas hub.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { buildBucketItem } from '../../../tests/helpers/atlas';
import { buildViewState } from '../../../tests/helpers/atlasViewState';
import AtlasGlobeWishlist from './AtlasGlobeWishlist';
import type { BucketItem } from './atlasModel';

vi.mock('./AtlasGlobeWishAdd', () => ({
  default: () => <div data-testid="wish-add" />,
}));

const KYOTO = buildBucketItem({
  id: 1,
  name: 'Kyoto',
  country_code: 'JP',
  target_date: '2027-04',
  notes: 'cherry blossoms',
  lat: 35,
  lng: 135,
});
const SOMEWHERE = buildBucketItem({ id: 2, name: 'Somewhere', country_code: null, target_date: null });
const PARIS = buildBucketItem({
  id: 3,
  name: 'Paris',
  country_code: 'FRA',
  visited_at: '2025-06-01 10:00:00',
  visited_source: 'manual',
});
const GERMANY = buildBucketItem({
  id: 4,
  name: 'Germany',
  country_code: 'DE',
  visited_at: '2026-01-02 09:00:00',
  visited_source: 'dawarich',
});

function stateWith(bucketList: BucketItem[], over: Record<string, unknown> = {}) {
  const bucketState = {
    bucketList,
    showBucketAdd: false,
    setShowBucketAdd: vi.fn(),
    handleClearBucketVisit: vi.fn(async () => undefined),
    handleDeleteBucketItem: vi.fn(async () => undefined),
    ...((over.bucketState as Record<string, unknown> | undefined) ?? {}),
  };
  const s = buildViewState({ ...over, bucketState });
  return { s, b: bucketState };
}

function section(title: string): HTMLElement {
  return screen.getByRole('heading', { name: title }).closest('section') as HTMLElement;
}

describe('AtlasGlobeWishlist', () => {
  it('FE-ATLAS2-VIEWA-040: an empty list offers the first wish', () => {
    const { s, b } = stateWith([]);
    render(<AtlasGlobeWishlist s={s} />);
    expect(screen.getByText('atlas.bucketEmpty')).toBeInTheDocument();
    expect(screen.getByText('atlas.bucketEmptyHint')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'atlas.globe.newWish' }));
    expect(b.setShowBucketAdd).toHaveBeenCalledWith(true);
    expect(screen.queryByTestId('wish-add')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-041: an empty list with the form open shows only the form', () => {
    const { s } = stateWith([], { bucketState: { showBucketAdd: true } });
    render(<AtlasGlobeWishlist s={s} />);
    expect(screen.getByTestId('wish-add')).toBeInTheDocument();
    expect(screen.queryByText('atlas.bucketEmpty')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-042: the headline counts wishes, reached ones, countries and the next dated wish', () => {
    const { s } = stateWith([KYOTO, SOMEWHERE, PARIS, GERMANY]);
    render(<AtlasGlobeWishlist s={s} />);
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.getByText('atlas.globe.wishes(count=4)')).toBeInTheDocument();
    expect(screen.getByText('atlas.globe.wishesReached(done=2,count=4)')).toBeInTheDocument();
    expect(screen.getByText('atlas.countries(count=3)')).toBeInTheDocument();
    expect(screen.getByText('atlas.globe.nextWish')).toBeInTheDocument();
    expect(screen.getAllByText(/Apr 2027/).length).toBeGreaterThanOrEqual(2);
  });

  it('FE-ATLAS2-VIEWA-043: open wishes come soonest first with country, notes and a way to the globe', () => {
    const { s } = stateWith([SOMEWHERE, KYOTO, PARIS]);
    render(<AtlasGlobeWishlist s={s} />);
    const open = section('atlas.globe.wishesOpen');
    const rows = within(open).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Kyoto');
    expect(rows[0]).toHaveTextContent('Japan, cherry blossoms');
    expect(rows[1]).toHaveTextContent('Somewhere');
    expect(within(rows[1]).queryByRole('button', { name: 'atlas.globe.showOnGlobe' })).not.toBeInTheDocument();
    fireEvent.click(within(rows[0]).getByRole('button', { name: 'atlas.globe.showOnGlobe' }));
    expect(s.flyToPoint).toHaveBeenCalledWith(135, 35);
    // The open section carries the add action; the reached one does not then.
    expect(within(open).getByRole('button', { name: 'atlas.globe.newWish' })).toBeInTheDocument();
    expect(
      within(section('atlas.globe.wishesDone')).queryByRole('button', { name: 'atlas.globe.newWish' })
    ).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-044: reached wishes are struck through, dated, and a recorded one can be undone', () => {
    const { s, b } = stateWith([PARIS, GERMANY]);
    render(<AtlasGlobeWishlist s={s} />);
    const done = section('atlas.globe.wishesDone');
    const rows = within(done).getAllByRole('listitem');
    // Latest reached first.
    expect(rows[0]).toHaveTextContent('Germany');
    expect(rows[0]).toHaveTextContent('2026');
    expect(rows[1]).toHaveTextContent('Paris');
    expect(rows[1]).toHaveTextContent('France');
    expect(rows[1]).toHaveTextContent('2025');
    expect(within(rows[0]).getByText('Germany')).toHaveClass('line-through');
    // A wish named like its country does not repeat the country underneath.
    expect(rows[0].textContent?.match(/Germany/g)).toHaveLength(1);
    expect(within(rows[1]).queryByRole('button', { name: 'dawarich.bucket.clearVisit' })).not.toBeInTheDocument();
    fireEvent.click(within(rows[0]).getByRole('button', { name: 'dawarich.bucket.clearVisit' }));
    expect(b.handleClearBucketVisit).toHaveBeenCalledWith(4);
  });

  it('FE-ATLAS2-VIEWA-045: with only reached wishes the reached section offers a new wish', () => {
    const { s, b } = stateWith([PARIS]);
    render(<AtlasGlobeWishlist s={s} />);
    expect(screen.queryByRole('heading', { name: 'atlas.globe.wishesOpen' })).not.toBeInTheDocument();
    fireEvent.click(within(section('atlas.globe.wishesDone')).getByRole('button', { name: 'atlas.globe.newWish' }));
    expect(b.setShowBucketAdd).toHaveBeenCalledWith(true);
    // No dated open wish: only the countries tile.
    expect(screen.queryByText('atlas.globe.nextWish')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-046: every row can be removed', () => {
    const { s, b } = stateWith([KYOTO, PARIS]);
    render(<AtlasGlobeWishlist s={s} />);
    const remove = screen.getAllByRole('button', { name: 'atlas.removeFromBucket' });
    expect(remove).toHaveLength(2);
    fireEvent.click(remove[1]);
    expect(b.handleDeleteBucketItem).toHaveBeenCalledWith(3);
  });

  it('FE-ATLAS2-VIEWA-047: with the form open the add actions hide and the form shows above the list', () => {
    const { s } = stateWith([KYOTO, PARIS], { bucketState: { showBucketAdd: true } });
    render(<AtlasGlobeWishlist s={s} />);
    expect(screen.getByTestId('wish-add')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'atlas.globe.newWish' })).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-048: with Dawarich on and wishes listed, the Dawarich entry opens its wishes question', () => {
    const { s } = stateWith([KYOTO], { dawarichEnabled: true });
    render(<AtlasGlobeWishlist s={s} />);
    fireEvent.click(screen.getByRole('button', { name: /atlas\.globe\.dawarichWishes/ }));
    expect(s.openDawarich).toHaveBeenCalledWith('wishes');
  });

  it('FE-ATLAS2-VIEWA-049: without wishes there is no Dawarich entry even when it is on', () => {
    const { s } = stateWith([], { dawarichEnabled: true });
    render(<AtlasGlobeWishlist s={s} />);
    expect(screen.queryByText('atlas.globe.dawarichWishes')).not.toBeInTheDocument();
  });
});
