// FE-MOB-PLACETAGSCARD-001 to FE-MOB-PLACETAGSCARD-005: the tags of a place on the phone,
// the desktop card's twin.
import { placeTagsState } from '../../../../tests/helpers/placesLibrary';
import { fireEvent, render, screen, within } from '../../../../tests/helpers/render';
import type { TagGroup } from '../../../components/Collections/usePlaceTags';
import MPlaceTagsCard from './MPlaceTagsCard';

const t = (k: string) => k;

const COFFEE = { id: 3, name: 'Coffee', color: '#aa0000' };
const VIEW = { id: 4, name: 'View', color: null };

const LIST: TagGroup = {
  key: 'list:900',
  kind: 'list',
  source: 'Favourites',
  ref: { kind: 'list', collection_id: 9, collection_place_id: 900 },
  assigned: [COFFEE],
  available: [COFFEE, VIEW],
  canEdit: true,
};
const TRIP: TagGroup = {
  key: 'trip:42',
  kind: 'trip',
  source: 'Rome 2026',
  ref: { kind: 'trip', trip_id: 5, place_id: 42 },
  assigned: [],
  available: [],
  canEdit: false,
};

function formOf(el: HTMLElement): HTMLFormElement {
  const form = el.closest('form');
  if (!form) throw new Error('no form');
  return form;
}

describe('MPlaceTagsCard', () => {
  it('FE-MOB-PLACETAGSCARD-001: not there while the place sits in no list or trip', () => {
    const { container } = render(<MPlaceTagsCard tags={placeTagsState()} t={t} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('FE-MOB-PLACETAGSCARD-002: each group shows where its tags come from and its chips, or that it has none', () => {
    render(<MPlaceTagsCard tags={placeTagsState({ groups: [LIST, TRIP], total: 1 })} t={t} />);
    const card = screen.getByRole('region', { name: 'placeTags.title' });
    expect(within(card).getByText('Favourites')).toBeInTheDocument();
    expect(within(card).getByText('Coffee')).toBeInTheDocument();
    expect(within(card).getByText('placeTags.noneHere')).toBeInTheDocument();
    expect(within(card).getAllByRole('button', { name: 'placeTags.add' })).toHaveLength(1);
  });

  it('FE-MOB-PLACETAGSCARD-003: "+" opens the picker, which shows the tags pressed that are on the place', () => {
    const closed = placeTagsState({ groups: [LIST] });
    const { rerender } = render(<MPlaceTagsCard tags={closed} t={t} />);
    fireEvent.click(screen.getByRole('button', { name: 'placeTags.add' }));
    expect(closed.openPicker).toHaveBeenCalledWith('list:900');

    const open = placeTagsState({ groups: [LIST], openKey: 'list:900', matches: [COFFEE, VIEW] });
    rerender(<MPlaceTagsCard tags={open} t={t} />);
    expect(screen.getByRole('button', { name: 'Coffee' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'View' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'View' }));
    expect(open.toggle).toHaveBeenCalledWith(LIST, VIEW.id);
    fireEvent.change(screen.getByRole('textbox', { name: 'placeTags.search' }), { target: { value: 'co' } });
    expect(open.setQuery).toHaveBeenCalledWith('co');
    // The same "+" closes it again.
    fireEvent.click(screen.getByRole('button', { name: 'placeTags.add' }));
    expect(open.openPicker).toHaveBeenLastCalledWith(null);
  });

  it('FE-MOB-PLACETAGSCARD-004: a new name is made by its row or by Enter', () => {
    const tags = placeTagsState({ groups: [LIST], openKey: 'list:900', query: ' Wine ', canCreate: true });
    render(<MPlaceTagsCard tags={tags} t={t} />);
    fireEvent.click(screen.getByRole('button', { name: 'placeTags.createPrefix Wine' }));
    fireEvent.submit(formOf(screen.getByRole('textbox', { name: 'placeTags.search' })));
    expect(tags.createAndAdd).toHaveBeenCalledTimes(2);
  });

  it('FE-MOB-PLACETAGSCARD-005: with nothing found and nothing to make the picker says so, and Enter does nothing', () => {
    const tags = placeTagsState({ groups: [{ ...LIST, assigned: [] }], openKey: 'list:900', query: 'zz' });
    render(<MPlaceTagsCard tags={tags} t={t} />);
    expect(screen.getByText('placeTags.none')).toBeInTheDocument();
    // An open picker takes the place of "no tags here".
    expect(screen.queryByText('placeTags.noneHere')).toBeNull();
    fireEvent.submit(formOf(screen.getByRole('textbox', { name: 'placeTags.search' })));
    expect(tags.createAndAdd).not.toHaveBeenCalled();
  });
});
