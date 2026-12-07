// FE-COMP-PLACETAGSCARD-001 to FE-COMP-PLACETAGSCARD-007: the tags of a place in the
// desktop place view, one group per list and trip.
import { placeTagsState } from '../../../tests/helpers/placesLibrary';
import { fireEvent, render, screen, within } from '../../../tests/helpers/render';
import PlaceTagsCard from './PlaceTagsCard';
import type { TagGroup } from './usePlaceTags';

const t = (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k);

/** The form around a field, to submit it the way Enter does. */
function formOf(el: HTMLElement): HTMLFormElement {
  const form = el.closest('form');
  if (!form) throw new Error('no form');
  return form;
}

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

describe('PlaceTagsCard', () => {
  it('FE-COMP-PLACETAGSCARD-001: not there while the place sits in no list or trip', () => {
    const { container } = render(<PlaceTagsCard tags={placeTagsState()} t={t} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('FE-COMP-PLACETAGSCARD-002: each list and trip shows where its tags come from, its chips or that it has none', () => {
    render(<PlaceTagsCard tags={placeTagsState({ groups: [LIST, TRIP], total: 1 })} t={t} />);
    const card = screen.getByRole('region', { name: 'placeTags.title' });
    expect(within(card).getByText('Favourites')).toBeInTheDocument();
    expect(within(card).getByText('Rome 2026')).toBeInTheDocument();
    expect(within(card).getByText('Coffee')).toBeInTheDocument();
    expect(within(card).getByText('placeTags.noneHere')).toBeInTheDocument();
    // Only the list the reader may change offers to add or take off a tag.
    expect(within(card).getAllByRole('button', { name: /placeTags\.add/ })).toHaveLength(1);
    expect(within(card).getByRole('button', { name: 'placeTags.removeFrom:{"name":"Coffee"}' })).toBeInTheDocument();
  });

  it('FE-COMP-PLACETAGSCARD-003: "add" opens and closes the group\'s picker, a chip\'s cross takes its tag off', () => {
    const tags = placeTagsState({ groups: [LIST] });
    const { rerender } = render(<PlaceTagsCard tags={tags} t={t} />);
    const add = screen.getByRole('button', { name: /placeTags\.add/ });
    expect(add).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(add);
    expect(tags.openPicker).toHaveBeenLastCalledWith('list:900');
    fireEvent.click(screen.getByRole('button', { name: 'placeTags.removeFrom:{"name":"Coffee"}' }));
    expect(tags.toggle).toHaveBeenCalledWith(LIST, COFFEE.id);

    const open = placeTagsState({ groups: [LIST], openKey: 'list:900', matches: [COFFEE, VIEW] });
    rerender(<PlaceTagsCard tags={open} t={t} />);
    const picker = screen.getByRole('menu', { name: 'placeTags.title' });
    expect(add).toHaveAttribute('aria-controls', picker.id);
    fireEvent.pointerDown(add);
    expect(open.openPicker).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /placeTags\.add/ }));
    expect(open.openPicker).toHaveBeenLastCalledWith(null);
  });

  it('FE-COMP-PLACETAGSCARD-004: the picker ticks the tags on the place and toggles one on a click', () => {
    const tags = placeTagsState({ groups: [LIST], openKey: 'list:900', matches: [COFFEE, VIEW], query: 'e' });
    render(<PlaceTagsCard tags={tags} t={t} />);
    const menu = screen.getByRole('menu', { name: 'placeTags.title' });
    expect(within(menu).getByRole('menuitemcheckbox', { name: 'Coffee' })).toHaveAttribute('aria-checked', 'true');
    expect(within(menu).getByRole('menuitemcheckbox', { name: 'View' })).toHaveAttribute('aria-checked', 'false');
    fireEvent.change(within(menu).getByRole('textbox', { name: 'placeTags.search' }), { target: { value: 'vi' } });
    expect(tags.setQuery).toHaveBeenCalledWith('vi');
    fireEvent.click(within(menu).getByRole('menuitemcheckbox', { name: 'View' }));
    expect(tags.toggle).toHaveBeenCalledWith(LIST, VIEW.id);
  });

  it('FE-COMP-PLACETAGSCARD-005: a new name is made from the search by its button or by Enter, nothing found says so', () => {
    const tags = placeTagsState({ groups: [LIST], openKey: 'list:900', query: ' Wine ', canCreate: true });
    const { rerender } = render(<PlaceTagsCard tags={tags} t={t} />);
    fireEvent.click(screen.getByRole('button', { name: 'placeTags.createPrefix Wine' }));
    fireEvent.submit(formOf(screen.getByRole('textbox', { name: 'placeTags.search' })));
    expect(tags.createAndAdd).toHaveBeenCalledTimes(2);

    const none = placeTagsState({ groups: [LIST], openKey: 'list:900', query: 'Coffee' });
    rerender(<PlaceTagsCard tags={none} t={t} />);
    expect(screen.getByText('placeTags.none')).toBeInTheDocument();
    fireEvent.submit(formOf(screen.getByRole('textbox', { name: 'placeTags.search' })));
    expect(none.createAndAdd).not.toHaveBeenCalled();
  });

  it('FE-COMP-PLACETAGSCARD-006: Escape and a press outside close the picker, a press inside keeps it', () => {
    const tags = placeTagsState({ groups: [LIST], openKey: 'list:900', matches: [VIEW] });
    render(<PlaceTagsCard tags={tags} t={t} />);
    fireEvent.pointerDown(screen.getByRole('menuitemcheckbox', { name: 'View' }));
    expect(tags.openPicker).not.toHaveBeenCalled();
    fireEvent.pointerDown(document.body);
    expect(tags.openPicker).toHaveBeenLastCalledWith(null);
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(tags.openPicker).toHaveBeenCalledTimes(1);
    const search = screen.getByRole('textbox', { name: 'placeTags.search' });
    expect(search).toHaveFocus();
    expect(fireEvent.keyDown(search, { key: 'Escape' })).toBe(false);
    expect(tags.openPicker).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'placeTags.add' })).toHaveFocus();
  });

  it('FE-COMP-PLACETAGSCARD-007: a pending change blocks another submit from the picker', () => {
    const tags = placeTagsState({ groups: [LIST], openKey: 'list:900', query: 'Wine', busy: true, canCreate: true });
    render(<PlaceTagsCard tags={tags} t={t} />);
    const picker = screen.getByRole('menu', { busy: true });
    expect(within(picker).getByRole('button', { name: 'placeTags.createPrefix Wine' })).toBeDisabled();
    fireEvent.submit(formOf(within(picker).getByRole('textbox', { name: 'placeTags.search' })));
    expect(tags.createAndAdd).not.toHaveBeenCalled();
  });
});
