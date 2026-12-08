// FE-ATLAS2-VIEWA-060 to FE-ATLAS2-VIEWA-070: the Dawarich tab of the Atlas hub over a faked useDawarichAtlas.
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { buildViewState } from '../../../tests/helpers/atlasViewState';
import type { DawarichAtlasState } from '../../components/Dawarich/useDawarichAtlas';
import AtlasGlobeDawarich from './AtlasGlobeDawarich';

const hook = vi.hoisted(() => ({
  state: null as unknown,
  calls: [] as Array<{ initialTab?: string; onChanged?: () => void }>,
}));

vi.mock('../../components/Dawarich/useDawarichAtlas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../components/Dawarich/useDawarichAtlas')>()),
  useDawarichAtlas: (opts: { initialTab?: string; onChanged?: () => void }) => {
    hook.calls.push(opts);
    return hook.state;
  },
}));

function fakeDawarich(over: Record<string, unknown> = {}): DawarichAtlasState {
  const d: Record<string, unknown> = {
    tab: 'wishes',
    setTab: vi.fn(),
    busy: false,
    loaded: false,
    anything: false,
    run: vi.fn(),
    confirm: vi.fn(),
    matches: [],
    openMatches: [],
    offered: [],
    picked: new Set<number>(),
    pickedCountries: new Set<string>(),
    togglePicked: vi.fn(),
    togglePickedCountry: vi.fn(),
    selected: 0,
    writing: false,
    scan: null,
    countries: null,
    ...over,
  };
  hook.state = d;
  return d as unknown as DawarichAtlasState;
}

const VISITED = { itemId: 1, name: 'Louvre', alreadyVisited: true, match: null };
const FOUND = {
  itemId: 2,
  name: 'Colosseum',
  alreadyVisited: false,
  match: { distanceMeters: 1500, minutes: 90, at: '2025-03-04T12:00:00Z' },
};
const MISSED = { itemId: 3, name: 'Machu Picchu', alreadyVisited: false, match: null };

const FRANCE = { countryCode: 'FR', sourceName: 'France', cities: [{ name: 'Paris' }, { name: 'Lyon' }] };
const ITALY = { countryCode: 'IT', sourceName: 'Italia', cities: [] };

beforeEach(() => {
  hook.calls = [];
});

describe('AtlasGlobeDawarich', () => {
  it('FE-ATLAS2-VIEWA-060: asks the hub tab first and reloads the Atlas after a write', () => {
    const d = fakeDawarich();
    const s = buildViewState({ dawarichSub: 'countries' });
    render(<AtlasGlobeDawarich s={s} />);
    expect(hook.calls[0]?.initialTab).toBe('countries');
    expect(d.setTab).toHaveBeenCalledWith('countries');
    hook.calls[0]?.onChanged?.();
    expect(s.reload).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-VIEWA-061: the two segments carry their counts and switch the tab', () => {
    const d = fakeDawarich({ openMatches: [FOUND], offered: [] });
    render(<AtlasGlobeDawarich s={buildViewState()} />);
    const wishes = screen.getByRole('button', { name: /dawarich\.atlas\.tab\.wishes/ });
    const countries = screen.getByRole('button', { name: /dawarich\.atlas\.tab\.countries/ });
    expect(wishes).toHaveTextContent('1');
    expect(wishes).toHaveClass('bg-surface-card');
    expect(countries).not.toHaveTextContent(/\d/);
    fireEvent.click(countries);
    expect(d.setTab).toHaveBeenCalledWith('countries');
  });

  it('FE-ATLAS2-VIEWA-062: while it asks it says what it does, per tab', () => {
    fakeDawarich({ busy: true });
    const { unmount } = render(<AtlasGlobeDawarich s={buildViewState()} />);
    expect(screen.getByText(/dawarich\.bucket\.scanning/)).toBeInTheDocument();
    unmount();
    fakeDawarich({ busy: true, tab: 'countries' });
    render(<AtlasGlobeDawarich s={buildViewState()} />);
    expect(screen.getByText(/dawarich\.atlas\.loading/)).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-063: before the first question it explains and offers to ask (wishes)', () => {
    const d = fakeDawarich();
    render(<AtlasGlobeDawarich s={buildViewState()} />);
    expect(screen.getByText('dawarich.bucket.title')).toBeInTheDocument();
    expect(screen.getByText('dawarich.bucket.description')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'dawarich.bucket.scan' }));
    expect(d.run).toHaveBeenCalledTimes(1);
    // Notes only once something was asked.
    expect(screen.queryByText(/dawarich\.bucket\.rule/)).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-064: before the first question it explains and offers to ask (countries)', () => {
    const d = fakeDawarich({ tab: 'countries' });
    render(<AtlasGlobeDawarich s={buildViewState()} />);
    expect(screen.getByText('dawarich.atlas.title')).toBeInTheDocument();
    expect(screen.getByText('dawarich.atlas.description')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'dawarich.atlas.load' }));
    expect(d.run).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-VIEWA-065: nothing found says so, offers to ask again and lists the scan notes', () => {
    const d = fakeDawarich({
      loaded: true,
      scan: { matches: [], skippedWithoutCoordinates: 2, truncated: true, fetchedAt: '' },
    });
    render(<AtlasGlobeDawarich s={buildViewState()} />);
    expect(screen.getByText('dawarich.bucket.noMatches')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'dawarich.again' }));
    expect(d.run).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/dawarich\.bucket\.skipped\(count=2\)/)).toBeInTheDocument();
    expect(screen.getByText(/dawarich\.bucket\.truncated/)).toBeInTheDocument();
    expect(screen.getByText(/dawarich\.bucket\.rule\(meters=/)).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-066: countries found empty say so', () => {
    fakeDawarich({
      tab: 'countries',
      loaded: true,
      countries: { countries: [], unresolved: [], fetchedAt: '' },
    });
    render(<AtlasGlobeDawarich s={buildViewState()} />);
    expect(screen.getByText('dawarich.atlas.empty')).toBeInTheDocument();
    expect(screen.getByText(/dawarich\.atlas\.window/)).toBeInTheDocument();
    expect(screen.queryByText(/dawarich\.atlas\.unresolved/)).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-067: wishes found list visited, matched and missed ones, each tickable unless visited', () => {
    const d = fakeDawarich({
      loaded: true,
      anything: true,
      matches: [VISITED, FOUND, MISSED],
      openMatches: [FOUND, MISSED],
      picked: new Set([2]),
      selected: 1,
      scan: { matches: [], skippedWithoutCoordinates: 0, truncated: false, fetchedAt: '' },
    });
    render(<AtlasGlobeDawarich s={buildViewState()} />);
    const louvre = screen.getByRole('checkbox', { name: 'Louvre' });
    expect(louvre).toBeDisabled();
    expect(louvre).toHaveTextContent('dawarich.bucket.alreadyVisited');
    const colosseum = screen.getByRole('checkbox', { name: 'Colosseum' });
    expect(colosseum).toHaveAttribute('aria-checked', 'true');
    expect(colosseum).toHaveTextContent('dawarich.bucket.kilometersAway(km=1.5)');
    expect(colosseum).toHaveTextContent('dawarich.duration.hoursMinutes(hours=1,minutes=30)');
    expect(colosseum).toHaveTextContent('Mar 4, 2025');
    const machu = screen.getByRole('checkbox', { name: 'Machu Picchu' });
    expect(machu).toHaveAttribute('aria-checked', 'false');
    expect(machu).toHaveTextContent('dawarich.bucket.noMatches');
    fireEvent.click(machu);
    expect(d.togglePicked).toHaveBeenCalledWith(3);
    expect(screen.queryByText(/dawarich\.bucket\.skipped/)).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-068: the footer counts the ticks, asks again and confirms the wishes', () => {
    const d = fakeDawarich({
      loaded: true,
      anything: true,
      matches: [FOUND],
      openMatches: [FOUND],
      picked: new Set([2]),
      selected: 1,
    });
    render(<AtlasGlobeDawarich s={buildViewState()} />);
    expect(screen.getByText('dawarich.selected(count=1)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'dawarich.again' }));
    expect(d.run).toHaveBeenCalledTimes(1);
    const confirm = screen.getByRole('button', { name: 'dawarich.bucket.confirm(count=1)' });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    expect(d.confirm).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-VIEWA-069: countries found list their cities and are tickable; nothing ticked keeps confirm off', () => {
    const d = fakeDawarich({
      tab: 'countries',
      loaded: true,
      anything: true,
      offered: [FRANCE, ITALY],
      pickedCountries: new Set(['FR']),
      selected: 0,
      countries: { countries: [], unresolved: ['Narnia'], fetchedAt: '' },
    });
    render(<AtlasGlobeDawarich s={buildViewState()} />);
    const france = screen.getByRole('checkbox', { name: 'France' });
    expect(france).toHaveAttribute('aria-checked', 'true');
    expect(france).toHaveTextContent('dawarich.atlas.cities(count=2)');
    expect(france).toHaveTextContent('Paris, Lyon');
    const italy = screen.getByRole('checkbox', { name: 'Italy' });
    expect(italy).not.toHaveTextContent('dawarich.atlas.cities');
    fireEvent.click(italy);
    expect(d.togglePickedCountry).toHaveBeenCalledWith('IT');
    expect(screen.getByRole('button', { name: 'dawarich.atlas.accept(count=0)' })).toBeDisabled();
    expect(screen.getByText(/dawarich\.atlas\.unresolved\(names=Narnia\)/)).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-070: a write in flight keeps confirm off even with ticks', () => {
    fakeDawarich({
      tab: 'countries',
      loaded: true,
      anything: true,
      offered: [FRANCE],
      pickedCountries: new Set(['FR']),
      selected: 1,
      writing: true,
    });
    render(<AtlasGlobeDawarich s={buildViewState()} />);
    expect(screen.getByRole('button', { name: 'dawarich.atlas.accept(count=1)' })).toBeDisabled();
  });

  it('FE-ATLAS2-VIEWA-071: match dates follow the app language through its Intl locale (gr reads as el)', () => {
    fakeDawarich({ loaded: true, anything: true, matches: [FOUND], openMatches: [FOUND] });
    render(<AtlasGlobeDawarich s={buildViewState({ language: 'gr' })} />);
    const day = new Date(FOUND.match.at).toLocaleDateString('el', { day: 'numeric', month: 'short', year: 'numeric' });
    expect(screen.getByRole('checkbox', { name: 'Colosseum' })).toHaveTextContent(day);
  });
});
