// FE-COMP-PLACEORIGINS-001 to FE-COMP-PLACEORIGINS-004: where a place is kept, in the
// overview of the desktop place view.
import {
  libraryEntry,
  libraryInfo,
  listDetail,
  listOrigin,
  tripDetail,
  tripOrigin,
} from '../../../tests/helpers/placesLibrary';
import { fireEvent, render, screen, within } from '../../../tests/helpers/render';
import { tripLine } from './libraryDates';
import type { ListPair, TripPair } from './libraryPairs';
import PlaceOrigins from './PlaceOrigins';

const t = (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k);

const ENTRY = libraryEntry({ name: 'Colosseum' });

function trip(over: Partial<TripPair['detail']> = {}, origin: Partial<TripPair['origin']> = {}): TripPair {
  return { origin: tripOrigin(origin), detail: tripDetail(over) };
}

function list(over: Partial<ListPair['detail']> = {}, origin: Partial<ListPair['origin']> = {}): ListPair {
  return { origin: listOrigin(origin), detail: listDetail(over) };
}

function setup(trips: TripPair[], lists: ListPair[]) {
  const onOpenTrip = vi.fn();
  const onOpenList = vi.fn();
  const view = render(
    <PlaceOrigins
      entry={ENTRY}
      trips={trips}
      lists={lists}
      language="en"
      onOpenTrip={onOpenTrip}
      onOpenList={onOpenList}
      t={t}
    />
  );
  return { ...view, onOpenTrip, onOpenList };
}

describe('PlaceOrigins', () => {
  it('FE-COMP-PLACEORIGINS-001: the lists come first, then the trips, each card counted and opening the place there', () => {
    const { onOpenTrip, onOpenList } = setup([trip()], [list()]);
    const cards = screen.getAllByRole('region');
    expect(cards.map((c) => c.getAttribute('aria-label'))).toEqual([
      'collections.library.inLists',
      'collections.library.inTrips',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'collections.library.openList: Favourites' }));
    expect(onOpenList).toHaveBeenCalledWith(9, 900);
    fireEvent.click(screen.getByRole('button', { name: 'collections.library.openTrip: Rome 2026' }));
    expect(onOpenTrip).toHaveBeenCalledWith(5, 42);
  });

  it('FE-COMP-PLACEORIGINS-002: a trip shows its day, that it is read only, its own name, a stay and a booking', () => {
    const detail = {
      info: libraryInfo({ name: 'Colosseo' }),
      days: [{ day_id: 1, day_number: 2, date: null, title: null, time: '10:00', end_time: null }],
      has_accommodation: true,
      has_reservation: true,
    };
    setup([trip(detail, { read_only: true })], []);
    const card = screen.getByRole('button', { name: 'collections.library.openTrip: Rome 2026' });
    const line = tripLine(tripOrigin(), tripDetail(detail), 'en', t) as string;
    expect(within(card).getByText(line)).toBeInTheDocument();
    expect(within(card).getByText('collections.library.readOnly')).toBeInTheDocument();
    expect(within(card).getByText('collections.library.calledHere:{"name":"Colosseo"}')).toBeInTheDocument();
    expect(within(card).getByText('collections.library.stay')).toBeInTheDocument();
    expect(within(card).getByText('collections.library.booking')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'collections.library.inLists' })).toBeNull();
  });

  it('FE-COMP-PLACEORIGINS-003: a plain trip shows its cover and no chips', () => {
    const { container } = setup([trip({}, { trip_cover: '/uploads/covers/rome.jpg' })], []);
    expect(container.querySelector('.col-origin-cover')).toHaveAttribute('src', '/uploads/covers/rome.jpg');
    expect(container.querySelector('.col-origin-chips')).toBeNull();
    expect(screen.queryByText('collections.library.readOnly')).toBeNull();
  });

  it('FE-COMP-PLACEORIGINS-004: a list shows its status there, its own name, and wears its colour or the accent', () => {
    const { container } = setup(
      [],
      [
        list({ info: libraryInfo({ name: 'Il Colosseo' }) }, { status: 'visited', collection_color: '#ff0000' }),
        list({}, { collection_place_id: 901, collection_name: 'Wishlist' }),
      ]
    );
    const own = screen.getByRole('button', { name: 'collections.library.openList: Favourites' });
    expect(within(own).getByText('collections.status.visited')).toBeInTheDocument();
    expect(within(own).getByText('collections.library.calledHere:{"name":"Il Colosseo"}')).toBeInTheDocument();
    const icons = Array.from(container.querySelectorAll<HTMLElement>('.col-origin-ico-list'));
    expect(icons.map((ico) => ico.style.getPropertyValue('--list'))).toEqual(['#ff0000', 'var(--accent)']);
    const other = screen.getByRole('button', { name: 'collections.library.openList: Wishlist' });
    expect(within(other).getByText('collections.status.want')).toBeInTheDocument();
    expect(other.querySelector('.col-origin-chips')).toBeNull();
  });
});
