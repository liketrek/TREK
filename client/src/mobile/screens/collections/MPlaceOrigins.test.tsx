// FE-MOB-PLACEORIGINS-001 to FE-MOB-PLACEORIGINS-003: where a place is kept, in the overview
// of the phone place view, the desktop's twin.
import {
  libraryEntry,
  libraryInfo,
  listDetail,
  listOrigin,
  tripDetail,
  tripOrigin,
} from '../../../../tests/helpers/placesLibrary';
import { fireEvent, render, screen, within } from '../../../../tests/helpers/render';
import { tripLine } from '../../../components/Collections/libraryDates';
import type { ListPair, TripPair } from '../../../components/Collections/libraryPairs';
import MPlaceOrigins from './MPlaceOrigins';

const t = (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k);

const ENTRY = libraryEntry({ name: 'Colosseum' });

function setup(trips: TripPair[], lists: ListPair[]) {
  const onOpenTrip = vi.fn();
  const onOpenList = vi.fn();
  const view = render(
    <MPlaceOrigins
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

describe('MPlaceOrigins', () => {
  it('FE-MOB-PLACEORIGINS-001: the lists first, then the trips, each card opening the place there', () => {
    const { onOpenTrip, onOpenList } = setup(
      [{ origin: tripOrigin(), detail: tripDetail() }],
      [{ origin: listOrigin(), detail: listDetail() }]
    );
    expect(screen.getAllByRole('region').map((c) => c.getAttribute('aria-label'))).toEqual([
      'collections.library.inLists',
      'collections.library.inTrips',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'collections.library.openList: Favourites' }));
    expect(onOpenList).toHaveBeenCalledWith(9, 900);
    fireEvent.click(screen.getByRole('button', { name: 'collections.library.openTrip: Rome 2026' }));
    expect(onOpenTrip).toHaveBeenCalledWith(5, 42);
  });

  it('FE-MOB-PLACEORIGINS-002: a trip shows its days, its cover, that it is read only, its own name, a stay and a booking', () => {
    const detail = tripDetail({
      info: libraryInfo({ name: 'Colosseo' }),
      days: [
        { day_id: 1, day_number: 2, date: null, title: null, time: null, end_time: null },
        { day_id: 2, day_number: 4, date: null, title: null, time: null, end_time: null },
      ],
      has_accommodation: true,
      has_reservation: true,
    });
    const origin = tripOrigin({ read_only: true, trip_cover: '/uploads/covers/rome.jpg' });
    const { container } = setup([{ origin, detail }], []);
    const card = screen.getByRole('button', { name: 'collections.library.openTrip: Rome 2026' });
    expect(within(card).getByText(tripLine(origin, detail, 'en', t) as string)).toBeInTheDocument();
    expect(within(card).getByText('collections.library.readOnly')).toBeInTheDocument();
    expect(within(card).getByText('collections.library.calledHere:{"name":"Colosseo"}')).toBeInTheDocument();
    expect(within(card).getByText('collections.library.stay')).toBeInTheDocument();
    expect(within(card).getByText('collections.library.booking')).toBeInTheDocument();
    expect(container.querySelector('img')).toHaveAttribute('src', '/uploads/covers/rome.jpg');
  });

  it('FE-MOB-PLACEORIGINS-003: a list shows its status there and its own name only when it differs', () => {
    setup(
      [],
      [
        {
          origin: listOrigin({ status: 'visited' }),
          detail: listDetail({ info: libraryInfo({ name: 'Il Colosseo' }) }),
        },
        { origin: listOrigin({ collection_place_id: 901, collection_name: 'Wishlist' }), detail: listDetail() },
      ]
    );
    const own = screen.getByRole('button', { name: 'collections.library.openList: Favourites' });
    expect(within(own).getByText('collections.status.visited')).toBeInTheDocument();
    expect(within(own).getByText('collections.library.calledHere:{"name":"Il Colosseo"}')).toBeInTheDocument();
    const other = screen.getByRole('button', { name: 'collections.library.openList: Wishlist' });
    expect(within(other).getByText('collections.status.want')).toBeInTheDocument();
    expect(within(other).queryByText(/calledHere/)).toBeNull();
    expect(screen.queryByRole('region', { name: 'collections.library.inTrips' })).toBeNull();
  });
});
