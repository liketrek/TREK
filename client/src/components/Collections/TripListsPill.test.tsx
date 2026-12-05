// FE-COMP-TRIPLISTSPILL-001 to FE-COMP-TRIPLISTSPILL-008: the trip map's control for the
// lists a trip draws on, rendered against a stubbed useTripLists result.
import type { Collection, TripCollectionLink } from '@trek/shared';
import { fireEvent, render, screen } from '../../../tests/helpers/render';
import { TripListsPill } from './TripListsPill';
import type { useTripLists } from './useTripLists';

const navigate = vi.hoisted(() => vi.fn());
vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useNavigate: () => navigate,
}));

type TripLists = ReturnType<typeof useTripLists>;

const t = (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k);

function link(collectionId: number, over: Partial<TripCollectionLink> = {}): TripCollectionLink {
  return {
    collection_id: collectionId,
    name: `List ${collectionId}`,
    color: null,
    role: 'owner',
    place_count: 3,
    linked_by: 1,
    created_at: null,
    ...over,
  };
}

function lists(over: Partial<TripLists> = {}): TripLists {
  return {
    links: [],
    canLink: true,
    visible: [],
    pois: [],
    toggle: vi.fn(),
    claim: vi.fn(),
    pending: null,
    cancelPending: vi.fn(),
    addPending: vi.fn().mockResolvedValue(undefined),
    busy: false,
    linkable: [],
    loadLinkable: vi.fn(),
    link: vi.fn().mockResolvedValue(undefined),
    unlink: vi.fn().mockResolvedValue(undefined),
    lookOf: new Map(),
    ...over,
  } as TripLists;
}

const openCard = () => fireEvent.click(screen.getByTestId('trip-lists-pill'));

beforeEach(() => navigate.mockReset());

describe('TripListsPill', () => {
  it('FE-COMP-TRIPLISTSPILL-001: draws nothing without a linked list or the right to link one', () => {
    const { container } = render(<TripListsPill lists={lists({ canLink: false })} t={t} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('FE-COMP-TRIPLISTSPILL-002: opens a card that says nothing is linked yet', () => {
    render(<TripListsPill lists={lists()} t={t} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    openCard();
    expect(screen.getByRole('dialog', { name: 'tripLists.title' })).toBeInTheDocument();
    expect(screen.getByText('tripLists.none')).toBeInTheDocument();
  });

  it('FE-COMP-TRIPLISTSPILL-003: each linked list is shown or hidden, opened in Places and unlinked', () => {
    const value = lists({ links: [link(9, { name: 'Food' }), link(10, { name: 'Bars' })], visible: [9] });
    render(<TripListsPill lists={value} t={t} />);
    openCard();
    expect(screen.getByText('Food')).toBeInTheDocument();
    expect(screen.getAllByText('tripLists.places:{"count":3}')).toHaveLength(2);

    const hide = screen.getByRole('button', { name: 'tripLists.hide' });
    expect(hide).toHaveAttribute('aria-pressed', 'true');
    const show = screen.getByRole('button', { name: 'tripLists.show' });
    expect(show).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(show);
    expect(value.toggle).toHaveBeenCalledWith(10);

    fireEvent.click(screen.getAllByRole('button', { name: 'tripLists.open' })[0]);
    expect(navigate).toHaveBeenCalledWith(expect.stringMatching(/\/9$/));

    fireEvent.click(screen.getAllByRole('button', { name: 'tripLists.unlink' })[1]);
    expect(value.unlink).toHaveBeenCalledWith(10);
  });

  it('FE-COMP-TRIPLISTSPILL-004: a reader who may not link sees the lists without unlink or link', () => {
    render(<TripListsPill lists={lists({ canLink: false, links: [link(9)] })} t={t} />);
    openCard();
    expect(screen.queryByRole('button', { name: 'tripLists.unlink' })).toBeNull();
    expect(screen.queryByText('tripLists.link')).toBeNull();
  });

  it('FE-COMP-TRIPLISTSPILL-005: linking reads the reader lists, offers the unlinked ones and links the pick', () => {
    const value = lists({
      linkable: [{ id: 12, name: 'Museums', color: '#0a0', icon: 'star' } as Collection],
    });
    render(<TripListsPill lists={value} t={t} />);
    openCard();
    fireEvent.click(screen.getByRole('button', { name: /tripLists\.link/ }));
    expect(value.loadLinkable).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Museums' }));
    expect(value.link).toHaveBeenCalledWith(12);
    // The picker closes again, the way in comes back.
    expect(screen.queryByRole('button', { name: 'Museums' })).toBeNull();
    expect(screen.getByRole('button', { name: /tripLists\.link/ })).toBeInTheDocument();
  });

  it('FE-COMP-TRIPLISTSPILL-006: with everything linked the picker says so', () => {
    render(<TripListsPill lists={lists({ links: [link(9)] })} t={t} />);
    openCard();
    fireEvent.click(screen.getByRole('button', { name: /tripLists\.link/ }));
    expect(screen.getByText('tripLists.nothingToLink')).toBeInTheDocument();
  });

  it('FE-COMP-TRIPLISTSPILL-007: Escape and a press outside close the card', () => {
    render(<TripListsPill lists={lists()} t={t} />);
    openCard();
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    openCard();
    fireEvent.pointerDown(screen.getByRole('dialog'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('FE-COMP-TRIPLISTSPILL-008: a pending saved place asks before it joins the trip', () => {
    const value = lists({ pending: { id: 5, name: 'Bakery' } });
    render(<TripListsPill lists={value} t={t} />);
    expect(screen.getByText('tripLists.addMessage:{"name":"Bakery"}')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'tripLists.add' }));
    expect(value.addPending).toHaveBeenCalledTimes(1);
    expect(value.cancelPending).toHaveBeenCalled();
  });
});
