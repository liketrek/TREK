// FE-COMP-LIBPLACEDETAIL-001 to FE-COMP-LIBPLACEDETAIL-017
import userEvent from '@testing-library/user-event';
import type { PlacesLibraryDetailResponse } from '@trek/shared';
import React from 'react';

import {
  bothOrigins,
  libraryDetail,
  libraryEntry,
  libraryInfo,
  listDetail,
  listOrigin,
  tripDetail,
  tripOrigin,
} from '../../../tests/helpers/placesLibrary';
import { render, screen, within } from '../../../tests/helpers/render';
import { useTranslation } from '../../i18n/TranslationContext';
import { type NavigationTarget, openNavigationTarget } from '../Planner/placeNavigation';
import LibraryPlaceDetail from './LibraryPlaceDetail';

const nav = vi.hoisted(() => ({ targets: [] as NavigationTarget[] }));
/** The props each section below the origins was last handed; they read their own stores. */
const sections = vi.hoisted(() => ({}) as Record<string, Record<string, unknown>>);
const section = vi.hoisted(
  () => (name: string) =>
    function Section(props: Record<string, unknown>) {
      sections[name] = props;
      return <div data-testid={`section-${name}`} />;
    }
);

vi.mock('./EntryTagsSection', () => ({ default: section('tags') }));
vi.mock('./OriginNotesSection', () => ({ default: section('notes') }));
vi.mock('./PlaceMediaSection', () => ({ default: section('media') }));
vi.mock('./VisitsSection', () => ({ default: section('visits') }));
vi.mock('./PlaceActivitiesSection', () => ({ default: section('activities') }));
vi.mock('./PlaceHistorySection', () => ({ default: section('history') }));

vi.mock('../Planner/placeNavigation', () => ({
  getNavigationTargets: () => nav.targets,
  navigationTargetLabel: (target: NavigationTarget) => target.label,
  openNavigationTarget: vi.fn(),
}));

vi.mock('../shared/NavigationMenu', () => ({
  NavigationMenu: ({ targets, onClose }: { targets: NavigationTarget[]; onClose: () => void }) => (
    <div role="menu" aria-label="nav-menu">
      {targets.map((target) => (
        <span key={target.id}>{target.label}</span>
      ))}
      <button type="button" onClick={onClose}>
        menu-close
      </button>
    </div>
  ),
}));

const GOOGLE: NavigationTarget = { id: 'google', label: 'Google Maps', url: 'https://maps.example/g' };
const OSM: NavigationTarget = { id: 'osm', label: 'OpenStreetMap', url: 'https://maps.example/o' };

type Props = Omit<React.ComponentProps<typeof LibraryPlaceDetail>, 't'>;

function Harness(props: Props): React.ReactElement {
  const { t } = useTranslation();
  return <LibraryPlaceDetail {...props} t={t} />;
}

/** The Colosseum in a read-only trip, planned and booked there, and in a list with labels and votes. */
function fullDetail(): PlacesLibraryDetailResponse {
  const data = bothOrigins({ category: { id: 3, name: 'Restaurant', color: '#E8843D', icon: 'Utensils' } });
  data.entry.origins = [tripOrigin({ read_only: true }), listOrigin()];
  data.details = [
    tripDetail({
      info: libraryInfo({ name: 'Colosseo' }),
      notes: 'Book the underground tour',
      days: [{ day_id: 1, day_number: 2, date: null, title: null, time: '10:00', end_time: null }],
      has_accommodation: true,
      has_reservation: true,
    }),
    listDetail({
      info: libraryInfo({ description: 'Ancient arena' }),
      notes: '   ',
      labels: [{ id: 1, name: 'Must see', color: '#EF4444' }],
      rating: { average: 4.5, count: 2, mine: 5 },
    }),
  ];
  return data;
}

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    data: fullDetail(),
    loading: false,
    cover: null,
    language: 'en',
    onClose: vi.fn(),
    onOpenList: vi.fn(),
    onOpenTrip: vi.fn(),
    onSaveToList: vi.fn(),
    onCopyToTrip: vi.fn(),
    onNotesSaved: vi.fn(),
    ...over,
  };
  const view = render(<Harness {...props} />);
  return { ...view, props };
}

beforeEach(() => {
  nav.targets = [];
  vi.mocked(openNavigationTarget).mockClear();
  for (const key of Object.keys(sections)) delete sections[key];
});

describe('LibraryPlaceDetail: the sheet', () => {
  it('FE-COMP-LIBPLACEDETAIL-001: while it loads it shows a spinner and nothing to do yet', () => {
    const { container } = setup({ data: null, loading: true });
    const dialog = screen.getByRole('dialog', { name: 'All places' });
    expect(container.querySelector('.animate-spin')).not.toBeNull();
    expect(within(dialog).getAllByRole('button')).toHaveLength(1);
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('FE-COMP-LIBPLACEDETAIL-002: the head carries the cover, the category and the name, the body the address', () => {
    const { container } = setup({ cover: '/uploads/cover.jpg' });
    expect(screen.getByRole('dialog', { name: 'Colosseum' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Colosseum' })).toBeInTheDocument();
    expect(screen.getByText('Restaurant')).toBeInTheDocument();
    expect(screen.getByText('Piazza del Colosseo')).toBeInTheDocument();
    expect(container.querySelector('.col-detail-cover img')).toHaveAttribute('src', '/uploads/cover.jpg');
    expect(screen.queryByText('No coordinates, so not on the map')).not.toBeInTheDocument();
    expect(screen.getByText('Ancient arena')).toBeInTheDocument();
  });

  it('FE-COMP-LIBPLACEDETAIL-003: without a cover or coordinates it falls back to the gradient and says why it is not on the map', () => {
    const entry = libraryEntry({ lat: null, lng: null, address: null });
    const { container } = setup({ data: libraryDetail(entry, [tripDetail()]) });
    expect(container.querySelector('.col-detail-cover img')).toBeNull();
    expect(screen.getByText('No coordinates, so not on the map')).toBeInTheDocument();
    expect(container.querySelector('.col-detail-cover-cat')).toBeNull();
  });

  it('FE-COMP-LIBPLACEDETAIL-004: docked it takes the column it is given, otherwise it stays centred', () => {
    const { container, unmount } = setup({ anchorRect: { left: 120, width: 400 } });
    const docked = container.querySelector('.col-detail');
    expect(docked).toHaveClass('docked');
    expect(docked).toHaveStyle({ left: '120px', width: '400px' });
    unmount();

    const centred = setup({ anchorRect: null }).container.querySelector('.col-detail');
    expect(centred).not.toHaveClass('docked');
  });

  it('FE-COMP-LIBPLACEDETAIL-005: the close button closes it', async () => {
    const user = userEvent.setup();
    const { props } = setup();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });
});

describe('LibraryPlaceDetail: where the place sits', () => {
  it('FE-COMP-LIBPLACEDETAIL-006: a trip shows its planned day, its name there, a stay and a booking, its notes go below', async () => {
    const user = userEvent.setup();
    const { props } = setup();
    expect(screen.getByText('In your trips')).toBeInTheDocument();
    const card = screen.getByRole('button', { name: 'Open in the trip: Rome 2026' });
    expect(within(card).getByText('Day 2, 10:00')).toBeInTheDocument();
    expect(within(card).getByText('Read only')).toBeInTheDocument();
    expect(within(card).getByText('Called Colosseo here')).toBeInTheDocument();
    expect(within(card).getByText('Stay')).toBeInTheDocument();
    expect(within(card).getByText('Booking')).toBeInTheDocument();
    // The notes moved out of the card into the notes section under the origins.
    expect(within(card).queryByText('Book the underground tour')).not.toBeInTheDocument();

    await user.click(card);
    expect(props.onOpenTrip).toHaveBeenCalledWith(5, 42);
  });

  it('FE-COMP-LIBPLACEDETAIL-007: a list beside a trip shows its status under its name, its labels and votes', async () => {
    const user = userEvent.setup();
    const { props } = setup();
    expect(screen.getByText('In your lists')).toBeInTheDocument();
    const card = screen.getByRole('button', { name: 'Open in the list: Favourites' });
    expect(card.querySelector('.col-origin-title .sub')?.textContent).toBe('Want to go');
    expect(within(card).getByText('Must see')).toBeInTheDocument();
    expect(within(card).getByText('4.5 from 2 votes')).toBeInTheDocument();
    expect(within(card).queryByText('Notes')).not.toBeInTheDocument();
    expect(within(card).queryByText(/^Called/)).not.toBeInTheDocument();

    await user.click(card);
    expect(props.onOpenList).toHaveBeenCalledWith(9, 900);
  });

  it('FE-COMP-LIBPLACEDETAIL-008: a plain trip place shows only its trip dates, nothing else', () => {
    const entry = libraryEntry({ origins: [tripOrigin({ trip_start: '2026-12-01', trip_end: '2026-12-05' })] });
    setup({ data: libraryDetail(entry, [tripDetail()]) });
    const card = screen.getByRole('button', { name: 'Open in the trip: Rome 2026' });
    expect(card.querySelector('.col-origin-title .sub')?.textContent).toMatch(/1.*5/);
    expect(card.querySelector('.col-origin-chips')).toBeNull();
    expect(within(card).queryByText('Read only')).not.toBeInTheDocument();
    expect(screen.queryByText('In your lists')).not.toBeInTheDocument();
  });

  it('FE-COMP-LIBPLACEDETAIL-009: an origin the server sent no detail for is left out', () => {
    const data = bothOrigins();
    data.details = [tripDetail()];
    setup({ data });
    expect(screen.getByRole('button', { name: 'Open in the trip: Rome 2026' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open in the list: Favourites' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Copy to trip/ })).not.toBeInTheDocument();
  });
});

describe('LibraryPlaceDetail: what to do with it', () => {
  it('FE-COMP-LIBPLACEDETAIL-010: a trip place can be kept in a list, a saved one copied to a trip', async () => {
    const user = userEvent.setup();
    const { props } = setup();
    await user.click(screen.getByRole('button', { name: /Save to Collection/ }));
    expect(props.onSaveToList).toHaveBeenCalledWith(props.data?.entry.origins[0], props.data?.details[0]);

    await user.click(screen.getByRole('button', { name: /Copy to trip/ }));
    expect(props.onCopyToTrip).toHaveBeenCalledWith(900);
  });

  it('FE-COMP-LIBPLACEDETAIL-011: a place only in a list cannot be saved again', () => {
    const entry = libraryEntry({ key: 'list:900', origins: [listOrigin()] });
    setup({ data: libraryDetail(entry, [listDetail()]) });
    expect(screen.queryByRole('button', { name: /Save to Collection/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Copy to trip/ })).toBeInTheDocument();
  });

  it('FE-COMP-LIBPLACEDETAIL-012: one map app opens straight away, none hides the button', async () => {
    const user = userEvent.setup();
    nav.targets = [GOOGLE];
    const { unmount } = setup();
    await user.click(screen.getByRole('button', { name: /Google Maps/ }));
    expect(openNavigationTarget).toHaveBeenCalledWith(GOOGLE);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    unmount();

    nav.targets = [];
    setup();
    expect(screen.queryByRole('button', { name: /Navigation|Google Maps/ })).not.toBeInTheDocument();
  });

  it('FE-COMP-LIBPLACEDETAIL-013: several map apps open a menu that the button and the menu itself close', async () => {
    const user = userEvent.setup();
    nav.targets = [GOOGLE, OSM];
    setup();
    const button = screen.getByRole('button', { name: /Navigation/ });
    await user.click(button);
    const menu = screen.getByRole('menu');
    expect(within(menu).getByText('OpenStreetMap')).toBeInTheDocument();
    expect(openNavigationTarget).not.toHaveBeenCalled();

    await user.click(within(menu).getByRole('button', { name: 'menu-close' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await user.click(button);
    await user.click(button);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});

describe('LibraryPlaceDetail: the look of its origins and the sections below', () => {
  it('FE-COMP-LIBPLACEDETAIL-014: a trip with a cover shows it, a list wears its own symbol and colour', () => {
    const entry = libraryEntry({
      origins: [
        tripOrigin({ trip_cover: '/uploads/covers/rome.jpg' }),
        listOrigin({ collection_color: '#ff0000', collection_icon: 'star' }),
      ],
    });
    const { container } = setup({ data: libraryDetail(entry, [tripDetail(), listDetail()]) });
    expect(container.querySelector('.col-origin-cover')).toHaveAttribute('src', '/uploads/covers/rome.jpg');
    const ico = container.querySelector<HTMLElement>('.col-origin-ico-list');
    expect(ico?.style.getPropertyValue('--list')).toBe('#ff0000');
    expect(container.querySelector('.col-origin-pair')).not.toBeNull();
  });

  it('FE-COMP-LIBPLACEDETAIL-015: a list on its own keeps its status badge and the accent colour', () => {
    const entry = libraryEntry({ key: 'list:900', origins: [listOrigin()] });
    const { container } = setup({ data: libraryDetail(entry, [listDetail()]) });
    const card = screen.getByRole('button', { name: 'Open in the list: Favourites' });
    expect(within(card).getByText('Want to go')).toBeInTheDocument();
    expect(card.querySelector('.col-origin-title .sub')).toBeNull();
    expect(container.querySelector<HTMLElement>('.col-origin-ico-list')?.style.getPropertyValue('--list')).toBe(
      'var(--accent)'
    );
    expect(container.querySelector('.col-origin-pair')).toBeNull();
  });

  it('FE-COMP-LIBPLACEDETAIL-016: tags, notes, media, visits, activities and history follow, wired to the place', () => {
    const { props } = setup();
    for (const name of ['tags', 'notes', 'media', 'visits', 'activities', 'history']) {
      expect(screen.getByTestId(`section-${name}`)).toBeInTheDocument();
    }
    expect(sections.tags).toMatchObject({ data: props.data, onChanged: props.onNotesSaved });
    expect(sections.notes).toMatchObject({ data: props.data, onSaved: props.onNotesSaved });
    expect(sections.media).toMatchObject({ entry: props.data?.entry });
    expect(sections.visits).toMatchObject({ entry: props.data?.entry, language: 'en' });
    expect(sections.activities).toMatchObject({ entry: props.data?.entry, language: 'en' });
    expect(sections.history).toMatchObject({ entry: props.data?.entry, language: 'en' });
  });

  it('FE-COMP-LIBPLACEDETAIL-017: while it loads no section is drawn', () => {
    setup({ data: null, loading: true });
    expect(screen.queryByTestId('section-notes')).toBeNull();
  });
});
