// FE-COMP-LIBPLACEDETAIL-001 to FE-COMP-LIBPLACEDETAIL-013: one place of All places in the
// one place view of the desktop (a wide dialog: the place beside its tabs).
import type { PlacesLibraryDetailResponse } from '@trek/shared';
import type { ComponentProps } from 'react';

import {
  bothOrigins,
  libraryDetail,
  libraryEntry,
  libraryInfo,
  listDetail,
  tripDetail,
  tripOrigin,
} from '../../../tests/helpers/placesLibrary';
import { fireEvent, render, screen, waitFor, within } from '../../../tests/helpers/render';
import { placesLibraryRepo } from '../../repo/placesLibraryRepo';
import { type NavigationTarget, openNavigationTarget } from '../Planner/placeNavigation';
import LibraryPlaceDetail from './LibraryPlaceDetail';

const stub = vi.hoisted(() => ({
  nav: [] as unknown[],
  sheetArgs: [] as unknown[],
  ratingArgs: [] as unknown[],
  ratingRows: 0,
}));

// The tabs' contents and the votes have their own tests; here they are what the dialog hands them.
vi.mock('./usePlaceSheet', async (importOriginal) => {
  const { placeSheetState: sheetOf } = await import('../../../tests/helpers/placesLibrary');
  return {
    ...(await importOriginal<typeof import('./usePlaceSheet')>()),
    usePlaceSheet: (args: { data: PlacesLibraryDetailResponse | null }) => {
      stub.sheetArgs.push(args);
      return sheetOf({ entry: args.data?.entry ?? null });
    },
  };
});
vi.mock('./usePlaceRating', () => ({
  usePlaceRating: (args: unknown) => {
    stub.ratingArgs.push(args);
    return { target: null };
  },
}));
vi.mock('./PlaceRatingRow', () => ({
  default: () => {
    stub.ratingRows++;
    return <div data-testid="rating-row" />;
  },
}));
vi.mock('./VisitsSection', () => ({ VisitsView: () => <div data-testid="visits" /> }));
vi.mock('./OriginNotesSection', () => ({ OriginNotesView: () => null }));
vi.mock('./PlaceActivitiesSection', () => ({ PlaceActivitiesView: () => null }));
vi.mock('./PlaceMediaSection', () => ({ PlaceMediaView: () => null }));
vi.mock('./PlaceHistorySection', () => ({ PlaceHistoryView: () => null }));

const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock('../shared/Toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../shared/Toast')>()),
  useToast: () => toast,
}));

vi.mock('../Planner/placeNavigation', () => ({
  getNavigationTargets: () => stub.nav,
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

const t = (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k);

const GOOGLE: NavigationTarget = { id: 'google', label: 'Google Maps', url: 'https://maps.example/g' };
const OSM: NavigationTarget = { id: 'osm', label: 'OpenStreetMap', url: 'https://maps.example/o' };

type Props = ComponentProps<typeof LibraryPlaceDetail>;

/** The Colosseum in a trip and in the list "Favourites", which tags it "Must see" and describes it. */
function fullDetail(): PlacesLibraryDetailResponse {
  const data = bothOrigins({ category: { id: 3, name: 'Restaurant', color: '#E8843D', icon: 'Utensils' } });
  data.details = [
    tripDetail(),
    listDetail({
      info: libraryInfo({ description: 'Ancient arena' }),
      labels: [{ id: 1, name: 'Must see', color: '#EF4444' }],
      available_tags: [{ id: 1, name: 'Must see', color: '#EF4444' }],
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
    categories: [],
    onClose: vi.fn(),
    onOpenList: vi.fn(),
    onOpenTrip: vi.fn(),
    onSaveToList: vi.fn(),
    onCopyToTrip: vi.fn(),
    onNotesSaved: vi.fn(),
    t,
    ...over,
  };
  const view = render(<LibraryPlaceDetail {...props} />);
  return { ...view, props };
}

beforeEach(() => {
  vi.restoreAllMocks();
  stub.nav = [];
  stub.sheetArgs = [];
  stub.ratingArgs = [];
  stub.ratingRows = 0;
  vi.mocked(openNavigationTarget).mockClear();
  for (const fn of Object.values(toast)) fn.mockReset();
});

describe('LibraryPlaceDetail: the place', () => {
  it('FE-COMP-LIBPLACEDETAIL-001: while it loads it shows a spinner and nothing to do yet', () => {
    const { container } = setup({ data: null, loading: true });
    expect(container.ownerDocument.querySelector('.animate-spin')).not.toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.queryByRole('button', { name: 'common.edit' })).toBeNull();
    expect(screen.queryByText('placeSheet.noDescription')).toBeNull();
    expect(stub.ratingRows).toBe(0);
  });

  it('FE-COMP-LIBPLACEDETAIL-002: the cover carries the picture, the category, the name and where it is; the votes and the description follow', () => {
    setup({ cover: '/uploads/cover.jpg' });
    expect(screen.getByRole('dialog', { name: 'Colosseum' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Colosseum' })).toBeInTheDocument();
    expect(screen.getByText('Restaurant')).toBeInTheDocument();
    expect(screen.getByText('Piazza del Colosseo')).toBeInTheDocument();
    expect(document.querySelector('.col-detail-cover img')).toHaveAttribute('src', '/uploads/cover.jpg');
    expect(screen.getByText('Ancient arena')).toBeInTheDocument();
    expect(screen.getByTestId('rating-row')).toBeInTheDocument();
  });

  it('FE-COMP-LIBPLACEDETAIL-003: without a picture or a category it says the place has no position, and shows no empty description', () => {
    const entry = libraryEntry({ lat: null, lng: null, address: null });
    setup({ data: libraryDetail(entry, [tripDetail()]) });
    expect(document.querySelector('.col-detail-cover img')).toBeNull();
    expect(document.querySelector('.col-detail-cover-cat')).toBeNull();
    expect(screen.getByText('places.noCoordinates')).toBeInTheDocument();
    expect(screen.queryByText('placeSheet.noDescription')).toBeNull();
  });

  it('FE-COMP-LIBPLACEDETAIL-013: the description reads as markdown, its links open in their own tab (#3521)', () => {
    const data = fullDetail();
    data.details = [
      listDetail({
        info: libraryInfo({
          description: 'Ancient **arena**\n\n- north gate\n\n[tickets](https://example.com/tickets)',
        }),
      }),
    ];
    setup({ data });
    expect(screen.getByText('arena').tagName).toBe('STRONG');
    expect(screen.getByText('north gate').closest('li')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'tickets' })).toHaveAttribute('target', '_blank');
    expect(screen.queryByText(/\*\*/)).toBeNull();
  });

  it('FE-COMP-LIBPLACEDETAIL-004: the tabs, the tags and the votes read the open place, and a save there reads it again', () => {
    const { props } = setup();
    expect(stub.sheetArgs[stub.sheetArgs.length - 1]).toEqual({ data: props.data, onChanged: props.onNotesSaved, t });
    expect(stub.ratingArgs[stub.ratingArgs.length - 1]).toEqual({
      data: props.data,
      onChanged: props.onNotesSaved,
      t,
    });
    expect(screen.getAllByRole('tab')).toHaveLength(5);
    // The overview: the list's tags, the list and the trip it sits in, and the visits.
    expect(screen.getByRole('region', { name: 'placeTags.title' })).toHaveTextContent('Must see');
    expect(screen.getByRole('button', { name: 'collections.library.openList: Favourites' })).toBeInTheDocument();
    expect(screen.getByTestId('visits')).toBeInTheDocument();
  });

  it('FE-COMP-LIBPLACEDETAIL-005: an origin card opens the place there, the close button closes the dialog', () => {
    const { props } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'collections.library.openTrip: Rome 2026' }));
    expect(props.onOpenTrip).toHaveBeenCalledWith(5, 42);
    fireEvent.click(screen.getByRole('button', { name: 'collections.library.openList: Favourites' }));
    expect(props.onOpenList).toHaveBeenCalledWith(9, 900);
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('FE-COMP-LIBPLACEDETAIL-006: Escape closes it, unless a dialog opened from here holds it', () => {
    const { props, unmount } = setup({ blocked: true });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(props.onClose).not.toHaveBeenCalled();
    unmount();

    const free = setup();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(free.props.onClose).toHaveBeenCalledTimes(1);
  });
});

describe('LibraryPlaceDetail: what to do with it', () => {
  it('FE-COMP-LIBPLACEDETAIL-007: a saved place is copied to a trip; a place only in a trip is kept in a list', () => {
    const { props, unmount } = setup();
    expect(screen.queryByRole('button', { name: /inspector\.saveToCollection/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /collections\.copyToTrip/ }));
    expect(props.onCopyToTrip).toHaveBeenCalledWith(900);
    unmount();

    const tripOnly = libraryDetail(libraryEntry({ origins: [tripOrigin()] }), [tripDetail()]);
    const trip = setup({ data: tripOnly });
    // The footer row is narrow, so the button shows the short word and keeps the full name for screen readers.
    const save = screen.getByRole('button', { name: 'inspector.saveToCollection' });
    expect(save).toHaveTextContent('inspector.saveToCollectionShort');
    fireEvent.click(save);
    expect(trip.props.onSaveToList).toHaveBeenCalledWith(tripOnly.entry?.origins[0], tripOnly.details[0]);
    expect(screen.queryByRole('button', { name: /collections\.copyToTrip/ })).toBeNull();
  });

  it('FE-COMP-LIBPLACEDETAIL-008: one map app opens straight away, several open a menu, none hides the button', () => {
    stub.nav = [GOOGLE];
    const single = setup();
    fireEvent.click(screen.getByRole('button', { name: /Google Maps/ }));
    expect(openNavigationTarget).toHaveBeenCalledWith(GOOGLE);
    expect(screen.queryByRole('menu', { name: 'nav-menu' })).toBeNull();
    single.unmount();

    stub.nav = [GOOGLE, OSM];
    const several = setup();
    const button = screen.getByRole('button', { name: /inspector\.navigation/ });
    fireEvent.click(button);
    const menu = screen.getByRole('menu', { name: 'nav-menu' });
    expect(within(menu).getByText('OpenStreetMap')).toBeInTheDocument();
    fireEvent.click(within(menu).getByRole('button', { name: 'menu-close' }));
    expect(screen.queryByRole('menu', { name: 'nav-menu' })).toBeNull();
    several.unmount();

    stub.nav = [];
    setup();
    expect(screen.queryByRole('button', { name: /inspector\.navigation|Google Maps/ })).toBeNull();
  });

  it('FE-COMP-LIBPLACEDETAIL-009: editing opens the form on the list copy and saves it there', async () => {
    const save = vi.spyOn(placesLibraryRepo, 'saveDetails').mockResolvedValue(undefined);
    const { props } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'common.edit' }));
    const name = screen.getByRole('textbox', { name: 'common.name' });
    expect(name).toHaveValue('Colosseum');
    expect(screen.queryByTestId('rating-row')).toBeNull();
    expect(screen.queryByRole('button', { name: /collections\.copyToTrip/ })).toBeNull();
    // Two copies, and no choice between them: the server carries the edit to the other one.
    expect(screen.queryByText('placeSheet.editIn')).toBeNull();
    fireEvent.change(name, { target: { value: 'Arena' } });
    fireEvent.click(screen.getByRole('button', { name: /common\.save/ }));
    await waitFor(() => expect(props.onNotesSaved).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith(
      { kind: 'list', collection_place_id: 900 },
      expect.objectContaining({ name: 'Arena', description: 'Ancient arena' })
    );
    expect(screen.queryByRole('textbox', { name: 'common.name' })).toBeNull();
  });

  it('FE-COMP-LIBPLACEDETAIL-010: cancel leaves the form without saving', () => {
    const save = vi.spyOn(placesLibraryRepo, 'saveDetails');
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'common.edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'common.cancel' }));
    expect(screen.queryByRole('textbox', { name: 'common.name' })).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });

  it('FE-COMP-LIBPLACEDETAIL-011: a place only in a read-only trip offers no edit', () => {
    const entry = libraryEntry({ origins: [tripOrigin({ read_only: true })] });
    setup({ data: libraryDetail(entry, [tripDetail()]) });
    expect(screen.queryByRole('button', { name: 'common.edit' })).toBeNull();
  });

  it('FE-COMP-LIBPLACEDETAIL-012: a tag put on in the overview is written to its list and reads the place again', async () => {
    const setTags = vi.spyOn(placesLibraryRepo, 'setOriginTags').mockResolvedValue(undefined);
    const { props } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'placeTags.removeFrom:{"name":"Must see"}' }));
    await waitFor(() => expect(props.onNotesSaved).toHaveBeenCalledTimes(1));
    expect(setTags).toHaveBeenCalledWith({ kind: 'list', collection_id: 9, collection_place_id: 900 }, []);
  });
});
