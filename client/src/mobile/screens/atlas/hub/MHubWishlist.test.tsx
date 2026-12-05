import { getIntlLanguage } from '@trek/shared';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildBucketItem } from '../../../../../tests/helpers/atlas';
import { buildBucketState, buildGlobeState } from '../../../../../tests/helpers/atlasGlobeState';
import { act, fireEvent, render, screen, within } from '../../../../../tests/helpers/render';
import { visitedOn } from '../../../../pages/atlas/atlasHubModel';
import type { BucketItem } from '../../../../pages/atlas/atlasModel';
import type { GlobePlaceHit } from '../../../../pages/atlas/useGlobePlaceSearch';
import MHubWishlist from './MHubWishlist';

// The place search asks the server; here it answers what the test puts in.
const search = vi.hoisted(() => ({
  hits: [] as Array<{ name: string; address: string | null; lat: number; lng: number }>,
  loading: false,
  asked: [] as Array<[string, string]>,
}));
vi.mock('../../../../pages/atlas/useGlobePlaceSearch', () => ({
  useGlobePlaceSearch: (query: string, lang: string) => {
    search.asked.push([query, lang]);
    return { placeHits: search.hits, placesLoading: search.loading };
  },
}));

interface Form {
  name: string;
  notes: string;
  lat: string;
  lng: string;
  target_date: string;
  address?: string;
}

const EMPTY: Form = { name: '', notes: '', lat: '', lng: '', target_date: '' };

function spies() {
  return {
    setShowBucketAdd: vi.fn(),
    setBucketForm: vi.fn(),
    setBucketPoiYear: vi.fn(),
    setBucketPoiMonth: vi.fn(),
    resetBucketAdd: vi.fn(),
    handleSelectBucketPoi: vi.fn(),
    handleAddBucketItem: vi.fn(async () => undefined),
    handleDeleteBucketItem: vi.fn(async () => undefined),
    handleClearBucketVisit: vi.fn(async () => undefined),
    flyToPoint: vi.fn(),
    openDawarich: vi.fn(),
  };
}
type Spies = ReturnType<typeof spies>;

/** The wishlist over a bucket state that really changes, so the add sheet reacts as it does in the app. */
function Harness({
  items = [],
  spy,
  open = false,
  form = {},
  year: startYear = 0,
  month: startMonth = 0,
  dawarich = false,
}: {
  items?: BucketItem[];
  spy: Spies;
  open?: boolean;
  form?: Partial<Form>;
  year?: number;
  month?: number;
  dawarich?: boolean;
}) {
  const [show, setShow] = React.useState(open);
  const [bucketForm, setForm] = React.useState<Form>({ ...EMPTY, ...form });
  const [year, setYear] = React.useState(startYear);
  const [month, setMonth] = React.useState(startMonth);
  const s = buildGlobeState({
    placeLang: 'de',
    dawarichEnabled: dawarich,
    openDawarich: spy.openDawarich,
    flyToPoint: spy.flyToPoint,
    bucketState: buildBucketState({
      bucketList: items,
      showBucketAdd: show,
      setShowBucketAdd: (v: boolean) => {
        spy.setShowBucketAdd(v);
        setShow(v);
      },
      bucketForm,
      setBucketForm: (v: Form) => {
        spy.setBucketForm(v);
        setForm(v);
      },
      bucketPoiYear: year,
      setBucketPoiYear: (v: number) => {
        spy.setBucketPoiYear(v);
        setYear(v);
      },
      bucketPoiMonth: month,
      setBucketPoiMonth: (v: number) => {
        spy.setBucketPoiMonth(v);
        setMonth(v);
      },
      resetBucketAdd: () => {
        spy.resetBucketAdd();
        setShow(false);
        setForm(EMPTY);
      },
      handleSelectBucketPoi: (hit: GlobePlaceHit) => {
        spy.handleSelectBucketPoi(hit);
        setForm((f) => ({
          ...f,
          name: hit.name,
          lat: String(hit.lat),
          lng: String(hit.lng),
          address: hit.address ?? '',
        }));
      },
      handleAddBucketItem: spy.handleAddBucketItem,
      handleDeleteBucketItem: spy.handleDeleteBucketItem,
      handleClearBucketVisit: spy.handleClearBucketVisit,
    }),
  });
  return <MHubWishlist s={s} />;
}

const ITEMS: BucketItem[] = [
  buildBucketItem({ id: 1, name: 'Kyoto', country_code: 'JP', target_date: '2027-04', lat: 35, lng: 135 }),
  buildBucketItem({ id: 2, name: 'Lisbon', country_code: 'PRT', notes: 'with Anna' }),
  buildBucketItem({
    id: 3,
    name: 'Iceland',
    country_code: 'IS',
    visited_at: '2025-06-03 10:00:00',
    visited_source: 'dawarich',
  }),
  buildBucketItem({ id: 4, name: 'Somewhere', country_code: null, visited_at: '2024-01-02', visited_source: 'manual' }),
];

/** jsdom has no Touch: an Event with the touches set on it, as MSwipeRow's own test does. */
function touch(el: Element, type: 'touchstart' | 'touchmove' | 'touchend', x = 0) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, 'touches', { value: type === 'touchend' ? [] : [{ clientX: x, clientY: 100 }] });
  act(() => {
    el.dispatchEvent(e);
  });
}

function swipe(name: string, dx: number) {
  const row = (screen.getByText(name).closest('button') as HTMLElement).parentElement?.parentElement as HTMLElement;
  touch(row, 'touchstart', 200);
  touch(row, 'touchmove', 200 + dx / 2);
  touch(row, 'touchmove', 200 + dx);
  touch(row, 'touchend');
}

const sheet = () => screen.getByRole('dialog', { name: 'atlas.globe.newWish' });
const shortMonths = () =>
  Array.from({ length: 12 }, (_, i) => new Date(2000, i).toLocaleString(getIntlLanguage('en'), { month: 'short' }));

beforeEach(() => {
  search.hits = [];
  search.loading = false;
  search.asked = [];
});

afterEach(() => {
  vi.useRealTimers();
});

describe('MHubWishlist', () => {
  it('FE-ATLAS2-MOBILE-040: an empty list says so and its button opens the add sheet', () => {
    const spy = spies();
    render(<Harness spy={spy} />);
    expect(screen.getByText('atlas.bucketEmpty')).toBeInTheDocument();
    expect(screen.getByText('atlas.bucketEmptyHint')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'atlas.globe.newWish' }));
    expect(spy.setShowBucketAdd).toHaveBeenCalledWith(true);
    expect(sheet()).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-041: the headline counts the wishes, the reached ones, the countries and names the next date', () => {
    render(<Harness spy={spies()} items={ITEMS} />);
    expect(screen.getByText('atlas.globe.wishes:4')).toBeInTheDocument();
    expect(screen.getByText('atlas.globe.wishesReached:2,4')).toBeInTheDocument();
    // JP, PT (stored as PRT) and IS; the wish without a country counts none.
    expect(screen.getByText('3')).toBeInTheDocument();
    // The next dated wish in the headline and on its own row.
    expect(screen.getAllByText('Apr 2027')).toHaveLength(2);
    expect(screen.getAllByText('Kyoto')).toHaveLength(2);
  });

  it('FE-ATLAS2-MOBILE-042: open wishes come soonest first, reached ones latest first, each section counted', () => {
    render(<Harness spy={spies()} items={ITEMS} />);
    const open = screen.getByRole('heading', { name: 'atlas.globe.wishesOpen' }).closest('section') as HTMLElement;
    const done = screen.getByRole('heading', { name: 'atlas.globe.wishesDone' }).closest('section') as HTMLElement;
    const names = (el: HTMLElement) =>
      within(el)
        .getAllByRole('button')
        .map((b) => b.querySelector('.font-semibold')?.textContent);
    expect(names(open)).toEqual(['Kyoto', 'Lisbon']);
    expect(names(done)).toEqual(['Iceland', 'Somewhere']);
    expect(within(open).getByText('2')).toBeInTheDocument();
    expect(within(done).getByText('2')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-043: a row names the country and the note, but not a country that is the wish itself', () => {
    render(<Harness spy={spies()} items={ITEMS} />);
    expect(screen.getByText('name-JP')).toBeInTheDocument();
    expect(screen.getByText('name-PT, with Anna')).toBeInTheDocument();
    const iceland = screen.getByText('Iceland').closest('button') as HTMLElement;
    expect(within(iceland).queryByText('Iceland', { selector: '.text-caption' })).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-044: a reached wish is struck through and carries the day it came true', () => {
    render(<Harness spy={spies()} items={ITEMS} />);
    expect(screen.getByText('Iceland').className).toContain('line-through');
    expect(screen.getByText('Kyoto', { selector: '.text-body' }).className).not.toContain('line-through');
    const day = visitedOn(ITEMS[2] as BucketItem, 'en') as string;
    const badge = (screen.getByText('Iceland').closest('button') as HTMLElement).lastElementChild as HTMLElement;
    expect(badge.textContent).toContain(day);
  });

  it('FE-ATLAS2-MOBILE-045: a tap on a wish with a place flies there, one without a place stays put', () => {
    const spy = spies();
    render(<Harness spy={spy} items={ITEMS} />);
    fireEvent.click(screen.getByText('Lisbon').closest('button') as HTMLElement);
    expect(spy.flyToPoint).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Kyoto', { selector: '.text-body' }).closest('button') as HTMLElement);
    expect(spy.flyToPoint).toHaveBeenCalledWith(135, 35);
  });

  it('FE-ATLAS2-MOBILE-046: swiped towards the start, a wish offers removal, which deletes it', () => {
    const spy = spies();
    render(<Harness spy={spy} items={ITEMS} />);
    swipe('Lisbon', -100);
    expect(screen.queryByLabelText('dawarich.bucket.clearVisit')).toBeNull();
    fireEvent.click(screen.getByLabelText('atlas.removeFromBucket'));
    expect(spy.handleDeleteBucketItem).toHaveBeenCalledWith(2);
  });

  it('FE-ATLAS2-MOBILE-047: a wish a recording reached can also be undone from the swipe', () => {
    const spy = spies();
    render(<Harness spy={spy} items={ITEMS} />);
    swipe('Iceland', -100);
    fireEvent.click(screen.getByLabelText('dawarich.bucket.clearVisit'));
    expect(spy.handleClearBucketVisit).toHaveBeenCalledWith(3);
  });

  it('FE-ATLAS2-MOBILE-048: a wish ticked off by hand offers no undo', () => {
    render(<Harness spy={spies()} items={ITEMS} />);
    swipe('Somewhere', -100);
    expect(screen.getByLabelText('atlas.removeFromBucket')).toBeInTheDocument();
    expect(screen.queryByLabelText('dawarich.bucket.clearVisit')).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-049: swiped the other way, a wish with a place shows it on the globe', () => {
    const spy = spies();
    render(<Harness spy={spy} items={ITEMS} />);
    const kyoto = screen.getByText('Kyoto', { selector: '.text-body' });
    const row = (kyoto.closest('button') as HTMLElement).parentElement?.parentElement as HTMLElement;
    touch(row, 'touchstart', 200);
    touch(row, 'touchmove', 250);
    touch(row, 'touchmove', 300);
    touch(row, 'touchend');
    fireEvent.click(screen.getByLabelText('atlas.globe.showOnGlobe'));
    expect(spy.flyToPoint).toHaveBeenCalledWith(135, 35);
  });

  it('FE-ATLAS2-MOBILE-050: with Dawarich on, its entry opens the wishes question', () => {
    const spy = spies();
    render(<Harness spy={spy} items={ITEMS} dawarich />);
    fireEvent.click(screen.getByRole('button', { name: /atlas\.globe\.dawarichWishes/ }));
    expect(spy.openDawarich).toHaveBeenCalledWith('wishes');
  });

  it('FE-ATLAS2-MOBILE-051: only open wishes leave the reached section out, and no dated wish leaves the headline line out', () => {
    render(<Harness spy={spies()} items={[buildBucketItem({ id: 5, name: 'Rome', country_code: 'IT' })]} />);
    expect(screen.getByRole('heading', { name: 'atlas.globe.wishesOpen' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'atlas.globe.wishesDone' })).toBeNull();
    expect(screen.getAllByText('Rome')).toHaveLength(1);
  });

  it('FE-ATLAS2-MOBILE-052: the add button above the list opens the sheet, its close button resets it', () => {
    const spy = spies();
    render(<Harness spy={spy} items={ITEMS} />);
    fireEvent.click(screen.getByRole('button', { name: 'atlas.globe.newWish' }));
    expect(sheet()).toBeInTheDocument();
    fireEvent.click(within(sheet()).getByRole('button', { name: 'common.cancel' }));
    expect(spy.resetBucketAdd).toHaveBeenCalledOnce();
    expect(screen.queryByPlaceholderText('atlas.globe.wishSearch')).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-053: the search asks in the place language and lists no results before anything is typed', () => {
    render(<Harness spy={spies()} open />);
    expect(screen.getByPlaceholderText('atlas.globe.wishSearch')).toBeInTheDocument();
    expect(search.asked.slice(-1)[0]).toEqual(['', 'de']);
    expect(screen.queryByText(/atlas\.globe\.wishJustName/)).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-054: a hit from the search is picked as the wish, with its address', () => {
    search.hits = [{ name: 'Porto', address: 'Portugal', lat: 41.1, lng: -8.6 }];
    const spy = spies();
    render(<Harness spy={spy} open />);
    fireEvent.change(screen.getByPlaceholderText('atlas.globe.wishSearch'), { target: { value: 'Por' } });
    expect(search.asked.slice(-1)[0]).toEqual(['Por', 'de']);
    expect(screen.getByText('Portugal')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Porto/ }));
    expect(spy.handleSelectBucketPoi).toHaveBeenCalledWith(search.hits[0]);
    expect(screen.getByLabelText('atlas.bucketNamePlaceholder')).toHaveValue('Porto');
    expect(within(sheet()).getByText('Portugal')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-055: what was typed can be taken as a plain name without a place', () => {
    const spy = spies();
    render(<Harness spy={spy} open />);
    fireEvent.change(screen.getByPlaceholderText('atlas.globe.wishSearch'), { target: { value: '  Patagonia ' } });
    fireEvent.click(screen.getByText('atlas.globe.wishJustName:Patagonia'));
    expect(spy.setBucketForm).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Patagonia', lat: '', lng: '', address: undefined })
    );
    expect(screen.getByLabelText('atlas.bucketNamePlaceholder')).toHaveValue('Patagonia');
    expect(screen.getByText('atlas.globe.wishNoPlace')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-056: a search on its way shows the spinner', () => {
    search.loading = true;
    render(<Harness spy={spies()} open />);
    expect(sheet().querySelector('.animate-spin')).not.toBeNull();
  });

  it('FE-ATLAS2-MOBILE-057: a picked place without an address reads as shown on the globe, renamed and changed back', () => {
    const spy = spies();
    render(<Harness spy={spy} open form={{ name: 'Porto', lat: '41.1', lng: '-8.6' }} />);
    expect(within(sheet()).getByText('atlas.globe.showOnGlobe')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('atlas.bucketNamePlaceholder'), { target: { value: 'Porto old town' } });
    expect(spy.setBucketForm).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'Porto old town', lat: '41.1' })
    );
    fireEvent.click(screen.getByText('atlas.globe.change'));
    expect(spy.setBucketForm).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: '', lat: '', lng: '', address: undefined })
    );
    expect(screen.getByPlaceholderText('atlas.globe.wishSearch')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-058: without a year the wish is someday and the months are switched off', () => {
    render(<Harness spy={spies()} open />);
    expect(screen.getByRole('button', { name: 'atlas.globe.someday' })).toHaveAttribute('aria-pressed', 'true');
    const grid = screen.getByRole('button', { name: shortMonths()[0] }).parentElement as HTMLElement;
    expect(grid).toHaveAttribute('aria-disabled', 'true');
  });

  it('FE-ATLAS2-MOBILE-059: the year steps from this year and a month toggles on and off', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 29));
    const spy = spies();
    render(<Harness spy={spy} open />);
    fireEvent.click(screen.getByRole('button', { name: 'atlas.globe.yearLater' }));
    expect(spy.setBucketPoiYear).toHaveBeenLastCalledWith(2027);
    fireEvent.click(screen.getByRole('button', { name: 'atlas.globe.yearEarlier' }));
    expect(spy.setBucketPoiYear).toHaveBeenLastCalledWith(2026);
    fireEvent.click(screen.getByRole('button', { name: '2026' }));
    expect(spy.setBucketPoiYear).toHaveBeenLastCalledWith(2026);
    expect(screen.getByRole('button', { name: 'atlas.globe.someday' })).toHaveAttribute('aria-pressed', 'false');
    const march = screen.getByRole('button', { name: shortMonths()[2] });
    fireEvent.click(march);
    expect(spy.setBucketPoiMonth).toHaveBeenLastCalledWith(3);
    expect(march).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(march);
    expect(spy.setBucketPoiMonth).toHaveBeenLastCalledWith(0);
  });

  it('FE-ATLAS2-MOBILE-060: someday clears the year and the month again', () => {
    const spy = spies();
    render(<Harness spy={spy} open year={2030} month={5} />);
    expect(screen.getByRole('button', { name: shortMonths()[4] })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'atlas.globe.someday' }));
    expect(spy.setBucketPoiYear).toHaveBeenLastCalledWith(0);
    expect(spy.setBucketPoiMonth).toHaveBeenLastCalledWith(0);
  });

  it('FE-ATLAS2-MOBILE-061: from a chosen year the arrows step from that year', () => {
    const spy = spies();
    render(<Harness spy={spy} open year={2030} />);
    fireEvent.click(screen.getByRole('button', { name: 'atlas.globe.yearLater' }));
    expect(spy.setBucketPoiYear).toHaveBeenLastCalledWith(2031);
  });

  it('FE-ATLAS2-MOBILE-062: the note goes into the form', () => {
    const spy = spies();
    render(<Harness spy={spy} open />);
    fireEvent.change(screen.getByPlaceholderText('atlas.bucketNotesPlaceholder'), { target: { value: 'in spring' } });
    expect(spy.setBucketForm).toHaveBeenLastCalledWith(expect.objectContaining({ notes: 'in spring' }));
  });

  it('FE-ATLAS2-MOBILE-063: save waits for a name, then adds the wish', () => {
    const spy = spies();
    const { unmount } = render(<Harness spy={spy} open />);
    expect(screen.getByRole('button', { name: 'atlas.globe.wishSave' })).toBeDisabled();
    unmount();
    render(<Harness spy={spy} open form={{ name: 'Porto' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'atlas.globe.wishSave' }));
    expect(spy.handleAddBucketItem).toHaveBeenCalledOnce();
  });
});
