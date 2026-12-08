import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildGlobeState } from '../../../../../tests/helpers/atlasGlobeState';
import { fireEvent, render, screen } from '../../../../../tests/helpers/render';
import MHubDawarich from './MHubDawarich';

// The Dawarich questions go to the server; the tab only lays out what the hook holds.
const hook = vi.hoisted(() => ({
  state: {} as Record<string, unknown>,
  options: [] as Array<{ initialTab?: string; onChanged?: () => void }>,
}));
vi.mock('../../../../components/Dawarich/useDawarichAtlas', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDawarichAtlas: (options: { initialTab?: string; onChanged?: () => void }) => {
    hook.options.push(options);
    return hook.state;
  },
}));

function dawarich(over: Record<string, unknown> = {}) {
  hook.state = {
    tab: 'wishes',
    setTab: vi.fn(),
    scan: null,
    picked: new Set<number>(),
    togglePicked: vi.fn(),
    countries: null,
    pickedCountries: new Set<string>(),
    togglePickedCountry: vi.fn(),
    writing: false,
    matches: [],
    openMatches: [],
    offered: [],
    run: vi.fn(),
    confirm: vi.fn(),
    busy: false,
    loaded: false,
    selected: 0,
    anything: false,
    ...over,
  };
  return hook.state as Record<string, ReturnType<typeof vi.fn>>;
}

const AT = '2025-05-04T10:00:00Z';
const MATCHES = [
  { itemId: 1, name: 'Kyoto', alreadyVisited: false, match: { at: AT, minutes: 90, distanceMeters: 1500 } },
  { itemId: 2, name: 'Rome', alreadyVisited: true, match: null },
  { itemId: 3, name: 'Oslo', alreadyVisited: false, match: null },
];
const OFFERED = [
  { countryCode: 'PT', sourceName: 'Portugal', cities: [{ name: 'Porto' }, { name: 'Lisbon' }] },
  { countryCode: 'ES', sourceName: 'Spain', cities: [] },
];

beforeEach(() => {
  hook.options = [];
});

describe('MHubDawarich', () => {
  it('FE-ATLAS2-MOBILE-100: opens on the question the hub asked for and reloads the Atlas after a write', () => {
    const d = dawarich();
    const s = buildGlobeState({ dawarichSub: 'countries' });
    render(<MHubDawarich s={s} />);
    expect(hook.options[0]?.initialTab).toBe('countries');
    expect(d.setTab).toHaveBeenCalledWith('countries');
    hook.options[0]?.onChanged?.();
    expect(s.reload).toHaveBeenCalledOnce();
  });

  it('FE-ATLAS2-MOBILE-101: the segments carry how many there are to look at and switch the question', () => {
    const d = dawarich({ openMatches: [MATCHES[0], MATCHES[2]], offered: [OFFERED[0]] });
    render(<MHubDawarich s={buildGlobeState()} />);
    expect(screen.getByRole('tab', { name: 'dawarich.atlas.tab.wishes 2' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'dawarich.atlas.tab.countries 1' }));
    expect(d.setTab).toHaveBeenLastCalledWith('countries');
  });

  it('FE-ATLAS2-MOBILE-102: nothing to look at leaves the segment labels plain', () => {
    dawarich();
    render(<MHubDawarich s={buildGlobeState()} />);
    expect(screen.getByRole('tab', { name: 'dawarich.atlas.tab.wishes' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'dawarich.atlas.tab.countries' })).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-103: while a question runs it says which one', () => {
    dawarich({ busy: true });
    const { unmount } = render(<MHubDawarich s={buildGlobeState()} />);
    expect(screen.getByText('dawarich.bucket.scanning')).toBeInTheDocument();
    unmount();
    dawarich({ busy: true, tab: 'countries' });
    render(<MHubDawarich s={buildGlobeState()} />);
    expect(screen.getByText('dawarich.atlas.loading')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-104: before the first question it explains the wishes check and asks it on a tap', () => {
    const d = dawarich();
    render(<MHubDawarich s={buildGlobeState()} />);
    expect(screen.getByText('dawarich.bucket.title')).toBeInTheDocument();
    expect(screen.getByText('dawarich.bucket.description')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'dawarich.bucket.scan' }));
    expect(d.run).toHaveBeenCalledOnce();
    // No notes before anything was asked.
    expect(screen.queryByText(/dawarich\.bucket\.rule/)).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-105: before the first question on countries it explains that one', () => {
    const d = dawarich({ tab: 'countries' });
    render(<MHubDawarich s={buildGlobeState()} />);
    expect(screen.getByText('dawarich.atlas.title')).toBeInTheDocument();
    expect(screen.getByText('dawarich.atlas.description')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'dawarich.atlas.load' }));
    expect(d.run).toHaveBeenCalledOnce();
  });

  it('FE-ATLAS2-MOBILE-106: a scan without a match says so, offers it again and states the rule', () => {
    const d = dawarich({ loaded: true, scan: { matches: [], skippedWithoutCoordinates: 0, truncated: false } });
    render(<MHubDawarich s={buildGlobeState()} />);
    expect(screen.getByText('dawarich.bucket.noMatches')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'dawarich.again' }));
    expect(d.run).toHaveBeenCalledOnce();
    expect(screen.getByText(/dawarich\.bucket\.rule:/)).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-107: no new countries says so and names the time window', () => {
    dawarich({ loaded: true, tab: 'countries', countries: { countries: [], unresolved: [] } });
    render(<MHubDawarich s={buildGlobeState()} />);
    expect(screen.getByText('dawarich.atlas.empty')).toBeInTheDocument();
    expect(screen.getByText('dawarich.atlas.window')).toBeInTheDocument();
    expect(screen.queryByText(/dawarich\.atlas\.unresolved/)).toBeNull();
  });

  it('FE-ATLAS2-MOBILE-108: each matched wish is a checkbox with when, how long and how far, a visited one locked', () => {
    const d = dawarich({
      loaded: true,
      anything: true,
      matches: MATCHES,
      picked: new Set([1]),
      selected: 1,
      scan: { matches: MATCHES, skippedWithoutCoordinates: 2, truncated: true },
    });
    render(<MHubDawarich s={buildGlobeState()} />);
    const day = new Date(AT).toLocaleDateString('en', { day: 'numeric', month: 'short' });
    expect(screen.getByRole('checkbox', { name: 'Kyoto' })).toHaveAttribute('aria-checked', 'true');
    expect(
      screen.getByText(`${day}, dawarich.duration.hoursMinutes:1,30, dawarich.bucket.kilometersAway:1.5`)
    ).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Rome' })).toBeDisabled();
    expect(screen.getByText('dawarich.bucket.alreadyVisited')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Oslo' })).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Oslo' }));
    expect(d.togglePicked).toHaveBeenCalledWith(3);
    expect(screen.getByText('dawarich.bucket.skipped:2')).toBeInTheDocument();
    expect(screen.getByText('dawarich.bucket.truncated')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-109: the confirm writes what is ticked, the round button asks again', () => {
    const d = dawarich({ loaded: true, anything: true, matches: MATCHES, picked: new Set([1]), selected: 1 });
    render(<MHubDawarich s={buildGlobeState()} />);
    fireEvent.click(screen.getByRole('button', { name: 'dawarich.bucket.confirm:1' }));
    expect(d.confirm).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'dawarich.again' }));
    expect(d.run).toHaveBeenCalledOnce();
  });

  it('FE-ATLAS2-MOBILE-110: nothing ticked, or a write on its way, keeps the confirm off', () => {
    dawarich({ loaded: true, anything: true, matches: MATCHES, selected: 0 });
    const { unmount } = render(<MHubDawarich s={buildGlobeState()} />);
    expect(screen.getByRole('button', { name: 'dawarich.bucket.confirm:0' })).toBeDisabled();
    unmount();
    dawarich({ loaded: true, anything: true, matches: MATCHES, selected: 1, writing: true });
    render(<MHubDawarich s={buildGlobeState()} />);
    expect(screen.getByRole('button', { name: 'dawarich.bucket.confirm:1' })).toBeDisabled();
  });

  it('FE-ATLAS2-MOBILE-111: each new country is a checkbox under its own name with its cities, the confirm accepts them', () => {
    const d = dawarich({
      loaded: true,
      anything: true,
      tab: 'countries',
      offered: OFFERED,
      pickedCountries: new Set(['PT']),
      selected: 1,
      countries: { countries: OFFERED, unresolved: ['Atlantis'] },
    });
    render(<MHubDawarich s={buildGlobeState()} />);
    const portugal = screen.getByRole('checkbox', { name: 'Portugal' });
    expect(portugal).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('Porto, Lisbon')).toBeInTheDocument();
    const spain = screen.getByRole('checkbox', { name: 'Spain' });
    expect(spain).toHaveAttribute('aria-checked', 'false');
    expect(spain.querySelectorAll('.text-caption')).toHaveLength(0);
    fireEvent.click(spain);
    expect(d.togglePickedCountry).toHaveBeenCalledWith('ES');
    fireEvent.click(screen.getByRole('button', { name: 'dawarich.atlas.accept:1' }));
    expect(d.confirm).toHaveBeenCalledOnce();
    expect(screen.getByText('dawarich.atlas.unresolved:Atlantis')).toBeInTheDocument();
  });

  it('FE-ATLAS2-MOBILE-112: match dates follow the app language through its Intl locale (br reads as pt-BR)', () => {
    dawarich({ loaded: true, anything: true, matches: [MATCHES[0]], openMatches: [MATCHES[0]] });
    render(<MHubDawarich s={buildGlobeState({ language: 'br' })} />);
    const day = new Date(AT).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });
    expect(screen.getByRole('checkbox', { name: 'Kyoto' })).toHaveTextContent(day);
  });
});
