// FE-ATLAS2-VIEWB-120 to FE-ATLAS2-VIEWB-134: adding a wish in the Atlas hub.
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { viewState, type ViewBucketForm } from '../../../tests/helpers/atlasGlobeViews';
import AtlasGlobeWishAdd from './AtlasGlobeWishAdd';
import type { GlobePlaceHit } from './useGlobePlaceSearch';

const search = vi.hoisted(() => ({
  hits: [] as Array<{ name: string; address: string | null; lat: number; lng: number }>,
  loading: false,
  asked: [] as Array<[string, string]>,
}));

vi.mock('./useGlobePlaceSearch', () => ({
  useGlobePlaceSearch: (query: string, lang: string) => {
    search.asked.push([query, lang]);
    return { placeHits: search.hits, placesLoading: search.loading };
  },
}));

const EMPTY: ViewBucketForm = { name: '', notes: '', lat: '', lng: '', target_date: '' };

interface Spies {
  form: ViewBucketForm;
  year: number;
  month: number;
  select: ReturnType<typeof vi.fn<(p: GlobePlaceHit) => void>>;
  add: ReturnType<typeof vi.fn<() => Promise<void>>>;
  reset: ReturnType<typeof vi.fn<() => void>>;
}

/** Hands the form state to the test, after the render that produced it. */
function report(target: Spies, seen: Pick<Spies, 'form' | 'year' | 'month'>): void {
  Object.assign(target, seen);
}

/** The card over real form state, as useAtlasBucket holds it. */
function Harness({
  spies,
  initial = EMPTY,
  initialYear = 0,
  initialMonth = 0,
}: {
  spies: Spies;
  initial?: ViewBucketForm;
  initialYear?: number;
  initialMonth?: number;
}): React.ReactElement {
  const [form, setForm] = React.useState<ViewBucketForm>(initial);
  const [year, setYear] = React.useState(initialYear);
  const [month, setMonth] = React.useState(initialMonth);
  React.useEffect(() => report(spies, { form, year, month }));
  const bucketState = {
    bucketForm: form,
    setBucketForm: setForm,
    bucketPoiYear: year,
    setBucketPoiYear: setYear,
    bucketPoiMonth: month,
    setBucketPoiMonth: setMonth,
    handleSelectBucketPoi: (p: GlobePlaceHit) => {
      spies.select(p);
      setForm((f) => ({ ...f, name: p.name, lat: String(p.lat), lng: String(p.lng), address: p.address ?? undefined }));
    },
    handleAddBucketItem: spies.add,
    resetBucketAdd: () => {
      spies.reset();
      setForm(EMPTY);
    },
  };
  return <AtlasGlobeWishAdd s={viewState({ bucketState, placeLang: 'de' })} />;
}

function spiesOf(): Spies {
  return {
    form: EMPTY,
    year: 0,
    month: 0,
    select: vi.fn<(p: GlobePlaceHit) => void>(),
    add: vi.fn<() => Promise<void>>(async () => undefined),
    reset: vi.fn<() => void>(),
  };
}

const HIT = { name: 'Kyoto', address: 'Kyoto, Japan', lat: 35.0116, lng: 135.7681 };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 29));
  search.hits = [];
  search.loading = false;
  search.asked = [];
});

afterEach(() => {
  vi.useRealTimers();
});

function searchBox(): HTMLElement {
  return screen.getByPlaceholderText('atlas.globe.wishSearch');
}

describe('AtlasGlobeWishAdd', () => {
  it('FE-ATLAS2-VIEWB-120: it opens on the search, asks the geocoder in the place language and cannot save yet', () => {
    render(<Harness spies={spiesOf()} />);
    expect(screen.getByText('atlas.globe.newWish')).toBeInTheDocument();
    expect(searchBox()).toHaveFocus();
    expect(search.asked.slice(-1)[0]).toEqual(['', 'de']);
    expect(screen.getByRole('button', { name: 'atlas.globe.wishSave' })).toBeDisabled();
    // Nothing typed, no result list.
    expect(screen.queryByText(/atlas\.globe\.wishJustName/)).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-121: while the geocoder looks it spins', () => {
    search.loading = true;
    const { container } = render(<Harness spies={spiesOf()} />);
    expect(container.querySelector('.animate-spin')).not.toBeNull();
  });

  it('FE-ATLAS2-VIEWB-122: typed text offers itself as a plain name, which takes it and empties the search', () => {
    const spies = spiesOf();
    render(<Harness spies={spies} />);
    fireEvent.change(searchBox(), { target: { value: '  Hokkaido  ' } });
    expect(search.asked.slice(-1)[0]).toEqual(['  Hokkaido  ', 'de']);
    fireEvent.click(screen.getByRole('button', { name: 'atlas.globe.wishJustName[name=Hokkaido]' }));
    expect(spies.form).toMatchObject({ name: 'Hokkaido', lat: '', lng: '' });
    // Picked: the name is editable and there is no place under it.
    expect(screen.getByRole('textbox', { name: 'atlas.bucketNamePlaceholder' })).toHaveValue('Hokkaido');
    expect(screen.getByText('atlas.globe.wishNoPlace')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'atlas.globe.wishSave' })).toBeEnabled();
  });

  it('FE-ATLAS2-VIEWB-123: the hits list each place with its address, a click picks it', () => {
    search.hits = [HIT, { name: 'Osaka', address: null, lat: 34.69, lng: 135.5 }];
    const spies = spiesOf();
    render(<Harness spies={spies} />);
    expect(screen.getByText('Kyoto, Japan')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Osaka/ }));
    expect(spies.select).toHaveBeenCalledWith({ name: 'Osaka', address: null, lat: 34.69, lng: 135.5 });
    // A place without an address shows its coordinates.
    expect(screen.getByText('34.690, 135.500')).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-124: Enter picks the first hit', () => {
    search.hits = [HIT];
    const spies = spiesOf();
    render(<Harness spies={spies} />);
    fireEvent.change(searchBox(), { target: { value: 'Kyo' } });
    fireEvent.keyDown(searchBox(), { key: 'Enter' });
    expect(spies.select).toHaveBeenCalledWith(HIT);
    expect(screen.getByText('Kyoto, Japan')).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-125: Enter without hits takes the text as a name; other keys and an empty box do nothing', () => {
    const spies = spiesOf();
    render(<Harness spies={spies} />);
    fireEvent.keyDown(searchBox(), { key: 'Enter' });
    expect(spies.form.name).toBe('');
    fireEvent.change(searchBox(), { target: { value: 'Lofoten' } });
    fireEvent.keyDown(searchBox(), { key: 'a' });
    expect(spies.form.name).toBe('');
    fireEvent.keyDown(searchBox(), { key: 'Enter' });
    expect(spies.form.name).toBe('Lofoten');
    expect(spies.select).not.toHaveBeenCalled();
  });

  it('FE-ATLAS2-VIEWB-126: a picked place can be renamed and changed back to the search, the note survives', () => {
    const spies = spiesOf();
    render(
      <Harness
        spies={spies}
        initial={{ ...EMPTY, name: 'Kyoto', lat: '35', lng: '135', address: 'Kyoto, Japan', notes: 'temples' }}
      />
    );
    fireEvent.change(screen.getByRole('textbox', { name: 'atlas.bucketNamePlaceholder' }), {
      target: { value: 'Kyoto old town' },
    });
    expect(spies.form.name).toBe('Kyoto old town');
    expect(spies.form.address).toBe('Kyoto, Japan');
    fireEvent.click(screen.getByRole('button', { name: 'atlas.globe.change' }));
    expect(spies.form).toEqual({ ...EMPTY, notes: 'temples', address: undefined });
    expect(searchBox()).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-127: "some day" is the default when; it clears year and month', () => {
    const spies = spiesOf();
    render(<Harness spies={spies} initialYear={2027} initialMonth={4} />);
    const someday = screen.getByRole('button', { name: 'atlas.globe.someday' });
    expect(someday).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(someday);
    expect(spies.year).toBe(0);
    expect(spies.month).toBe(0);
    expect(screen.getByRole('button', { name: 'atlas.globe.someday' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('FE-ATLAS2-VIEWB-128: the year stepper starts from this year and goes back into past years too', () => {
    const spies = spiesOf();
    render(<Harness spies={spies} />);
    expect(screen.getByRole('button', { name: '2026' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'atlas.globe.yearLater' }));
    expect(spies.year).toBe(2027);
    fireEvent.click(screen.getByRole('button', { name: 'atlas.globe.yearEarlier' }));
    fireEvent.click(screen.getByRole('button', { name: 'atlas.globe.yearEarlier' }));
    expect(spies.year).toBe(2025);
  });

  it('FE-ATLAS2-VIEWB-129: from "some day" the year earlier step lands a year before this one, a tap on the year picks it', () => {
    const spies = spiesOf();
    const first = render(<Harness spies={spies} />);
    fireEvent.click(screen.getByRole('button', { name: 'atlas.globe.yearEarlier' }));
    expect(spies.year).toBe(2025);
    first.unmount();
    const again = spiesOf();
    render(<Harness spies={again} />);
    fireEvent.click(screen.getByRole('button', { name: '2026' }));
    expect(again.year).toBe(2026);
  });

  it('FE-ATLAS2-VIEWB-130: the months are greyed out without a year and in the reader language', () => {
    render(<Harness spies={spiesOf()} />);
    const jan = screen.getByRole('button', { name: 'Jan' });
    expect(jan.parentElement).toHaveAttribute('aria-disabled', 'true');
    expect(jan.parentElement?.className).toContain('pointer-events-none');
    expect(jan.parentElement?.children).toHaveLength(12);
    expect(screen.getByRole('button', { name: 'Dec' })).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-131: with a year a month can be picked and picked again to clear it', () => {
    const spies = spiesOf();
    render(<Harness spies={spies} initialYear={2027} />);
    const apr = screen.getByRole('button', { name: 'Apr' });
    expect(apr.parentElement).toHaveAttribute('aria-disabled', 'false');
    fireEvent.click(apr);
    expect(spies.month).toBe(4);
    expect(screen.getByRole('button', { name: 'Apr' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Apr' }));
    expect(spies.month).toBe(0);
  });

  it('FE-ATLAS2-VIEWB-132: the note is written into the form', () => {
    const spies = spiesOf();
    render(<Harness spies={spies} />);
    fireEvent.change(screen.getByPlaceholderText('atlas.bucketNotesPlaceholder'), {
      target: { value: 'cherry blossom' },
    });
    expect(spies.form.notes).toBe('cherry blossom');
  });

  it('FE-ATLAS2-VIEWB-133: save adds the wish once a name is there', () => {
    const spies = spiesOf();
    render(<Harness spies={spies} initial={{ ...EMPTY, name: 'Kyoto' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'atlas.globe.wishSave' }));
    expect(spies.add).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-VIEWB-134: both cancel buttons reset the form; a name of blanks cannot be saved', () => {
    const spies = spiesOf();
    render(<Harness spies={spies} initial={{ ...EMPTY, name: '   ' }} />);
    expect(screen.getByRole('button', { name: 'atlas.globe.wishSave' })).toBeDisabled();
    const cancels = screen.getAllByRole('button', { name: 'common.cancel' });
    expect(cancels).toHaveLength(2);
    fireEvent.click(cancels[0]);
    fireEvent.click(screen.getAllByRole('button', { name: 'common.cancel' })[1]);
    expect(spies.reset).toHaveBeenCalledTimes(2);
    expect(spies.form).toEqual(EMPTY);
  });
});
