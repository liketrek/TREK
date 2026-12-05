// FE-COMP-VISITS-001 to FE-COMP-VISITS-009: the visits of a place in All places and the planner, and the visited tick.
import type { PlaceVisit } from '@trek/shared';

import { libraryEntry } from '../../../tests/helpers/placesLibrary';
import { render, screen } from '../../../tests/helpers/render';
import { visitDate } from './libraryDates';
import TripPlaceVisits from './TripPlaceVisits';
import { usePlaceVisits } from './usePlaceVisits';
import VisitedMark from './VisitedMark';
import VisitsSection from './VisitsSection';

vi.mock('./usePlaceVisits', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./usePlaceVisits')>()),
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

const PEOPLE = [
  { id: 1, username: 'anna', avatar_url: null },
  { id: 2, username: 'ben', avatar_url: '/uploads/ben.png' },
];

beforeEach(() => {
  hook.mockReset();
});

describe('VisitsSection', () => {
  it('FE-COMP-VISITS-001: without visits the section is not there', () => {
    visits([]);
    const { container } = render(<VisitsSection entry={libraryEntry()} language="en-GB" t={t} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('FE-COMP-VISITS-002: a count without a readable last date shows nothing either', () => {
    hook.mockReturnValue({ visits: [visit()], count: 1, lastVisit: 'garbage', loading: false });
    const { container } = render(<VisitsSection entry={libraryEntry()} language="en-GB" t={t} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('FE-COMP-VISITS-003: lists every visit with its day and trip under the summary', () => {
    visits([
      visit({ visited_time: '10:00' }),
      visit({ visited_on: '2025-05-01', trip: { id: 6, title: 'Rome 2025' }, day_id: 9 }),
    ]);
    render(<VisitsSection entry={libraryEntry()} language="en-GB" t={t} />);
    expect(screen.getByText('visits.title')).toBeInTheDocument();
    const last = visitDate('2026-07-02', null, 'en-GB');
    expect(screen.getByText(`visits.summary:${JSON.stringify({ count: 2, date: last })}`)).toBeInTheDocument();
    expect(screen.getByText(visitDate('2026-07-02', '10:00', 'en-GB') as string)).toBeInTheDocument();
    expect(screen.getByText(visitDate('2025-05-01', null, 'en-GB') as string)).toBeInTheDocument();
    expect(screen.getByText('Rome 2026')).toBeInTheDocument();
    expect(screen.getByText('Rome 2025')).toBeInTheDocument();
    expect(hook).toHaveBeenCalledWith({ entry: expect.objectContaining({ key: 'trip:42' }) });
  });

  it('FE-COMP-VISITS-004: shows who was there only when more than one person was', () => {
    visits([visit({ participants: [PEOPLE[0]] }), visit({ day_id: 4, participants: PEOPLE })]);
    const { container } = render(<VisitsSection entry={libraryEntry()} language="en-GB" t={t} />);
    // One avatar letter for anna and one picture for ben, from the second visit only.
    expect(screen.getAllByText('A')).toHaveLength(1);
    expect(container.querySelectorAll('img[src="/uploads/ben.png"]')).toHaveLength(1);
  });
});

describe('TripPlaceVisits', () => {
  const trip = { id: 5, title: 'Rome 2026', start_date: '2026-07-01', end_date: '2026-07-05' };
  const place = { id: 42, name: 'Colosseum' };

  it('FE-COMP-VISITS-005: reads the visits through the trip place and sums them up', () => {
    visits([visit(), visit({ day_id: 4 })]);
    render(<TripPlaceVisits trip={trip} place={place} language="en-GB" t={t} />);
    const last = visitDate('2026-07-02', null, 'en-GB');
    expect(screen.getByText(`visits.summary:${JSON.stringify({ count: 2, date: last })}`)).toBeInTheDocument();
    expect(hook).toHaveBeenCalledWith({
      entry: expect.objectContaining({
        key: 'trip:42',
        origins: [expect.objectContaining({ kind: 'trip', trip_id: 5, place_id: 42 })],
      }),
    });
  });

  it('FE-COMP-VISITS-006: not shown before the first visit', () => {
    visits([], null);
    const { container } = render(<TripPlaceVisits trip={trip} place={place} language="en-GB" t={t} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('VisitedMark', () => {
  it('FE-COMP-VISITS-007: no tick for a place never visited', () => {
    const { container } = render(<VisitedMark count={undefined} t={t} />);
    expect(container).toBeEmptyDOMElement();
    const zero = render(<VisitedMark count={0} t={t} />);
    expect(zero.container).toBeEmptyDOMElement();
  });

  it('FE-COMP-VISITS-008: one visit is a plain tick named by the count', () => {
    render(<VisitedMark count={1} t={t} />);
    const mark = screen.getByRole('img', { name: 'visits.visitedTimes:{"count":1}' });
    expect(mark).not.toHaveTextContent('1');
  });

  it('FE-COMP-VISITS-009: several visits show their number beside the tick', () => {
    render(<VisitedMark count={3} t={t} />);
    expect(screen.getByRole('img', { name: 'visits.visitedTimes:{"count":3}' })).toHaveTextContent('3');
  });
});
