// FE-MOB-VISITS-001 to FE-MOB-VISITS-005: the visits of a place on the phone sheets.
import type { PlaceVisit } from '@trek/shared';

import { libraryEntry } from '../../../../tests/helpers/placesLibrary';
import { render, screen } from '../../../../tests/helpers/render';
import { visitDate } from '../../../components/Collections/libraryDates';
import { usePlaceVisits } from '../../../components/Collections/usePlaceVisits';
import MVisitsSection, { MTripPlaceVisits } from './MVisitsSection';

vi.mock('../../../components/Collections/usePlaceVisits', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../components/Collections/usePlaceVisits')>()),
  usePlaceVisits: vi.fn(),
}));

const hook = vi.mocked(usePlaceVisits);
const t = (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k);

function visit(over: Partial<PlaceVisit> = {}): PlaceVisit {
  return {
    visited_on: '2026-07-02',
    visited_time: null,
    trip: { id: 5, title: 'Rome 2026' },
    place_id: 42,
    day_id: 3,
    day_number: 2,
    name: 'Colosseum',
    participants: [],
    ...over,
  };
}

function visits(list: PlaceVisit[], lastVisit: string | null = '2026-07-02') {
  hook.mockReturnValue({ visits: list, count: list.length, lastVisit, loading: false });
}

const summary = (count: number) =>
  `visits.summary:${JSON.stringify({ count, date: visitDate('2026-07-02', null, 'en-GB') })}`;

beforeEach(() => {
  hook.mockReset();
});

describe('MVisitsSection', () => {
  it('FE-MOB-VISITS-001: not there at all without a visit', () => {
    visits([], null);
    const { container } = render(<MVisitsSection entry={libraryEntry()} language="en-GB" t={t} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('FE-MOB-VISITS-002: a card per visit with its day, time and trip, under the summary', () => {
    visits([visit({ visited_time: '09:15' }), visit({ day_id: 8, trip: { id: 6, title: 'Lazio' } })]);
    render(<MVisitsSection entry={libraryEntry()} language="en-GB" t={t} />);
    expect(screen.getByText('visits.title')).toBeInTheDocument();
    expect(screen.getByText(summary(2))).toBeInTheDocument();
    expect(screen.getByText(visitDate('2026-07-02', '09:15', 'en-GB') as string)).toBeInTheDocument();
    expect(screen.getByText('Rome 2026')).toBeInTheDocument();
    expect(screen.getByText('Lazio')).toBeInTheDocument();
  });

  it('FE-MOB-VISITS-003: shows at most three companions, and none for a visit alone', () => {
    const people = ['anna', 'ben', 'cleo', 'dan'].map((username, i) => ({ id: i + 1, username, avatar_url: null }));
    visits([visit({ participants: people }), visit({ day_id: 4, participants: [people[3]] })]);
    render(<MVisitsSection entry={libraryEntry()} language="en-GB" t={t} />);
    expect(screen.getByText('A')).toBeInTheDocument();
    expect(screen.getByText('B')).toBeInTheDocument();
    expect(screen.getByText('C')).toBeInTheDocument();
    expect(screen.queryByText('D')).toBeNull();
  });
});

describe('MTripPlaceVisits', () => {
  const trip = { id: 5, title: 'Rome 2026' };
  const place = { id: 42, name: 'Colosseum' };

  it('FE-MOB-VISITS-004: sums up the visits of the trip place', () => {
    visits([visit()]);
    render(<MTripPlaceVisits trip={trip} place={place} language="en-GB" t={t} />);
    expect(screen.getByText(summary(1))).toBeInTheDocument();
    expect(hook).toHaveBeenCalledWith({ entry: expect.objectContaining({ key: 'trip:42' }) });
  });

  it('FE-MOB-VISITS-005: not shown before the first visit', () => {
    visits([], null);
    const { container } = render(<MTripPlaceVisits trip={trip} place={place} language="en-GB" t={t} />);
    expect(container).toBeEmptyDOMElement();
  });
});
