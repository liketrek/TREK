// FE-MOB-PLACEEDITFORM-001 to FE-MOB-PLACEEDITFORM-004: editing a place of All places on the
// phone, the desktop form's twin.
import { libraryInfo, placeEditState } from '../../../../tests/helpers/placesLibrary';
import { fireEvent, render, screen } from '../../../../tests/helpers/render';
import type { EditTarget } from '../../../components/Collections/usePlaceEdit';
import type { Category } from '../../../types';
import MPlaceEditForm from './MPlaceEditForm';

const t = (k: string) => k;

const LIST: EditTarget = {
  key: 'list:900',
  kind: 'list',
  source: 'Favourites',
  ref: { kind: 'list', collection_place_id: 900 },
  info: libraryInfo(),
};
const DRAFT = {
  name: 'Colosseum',
  categoryId: null,
  address: 'Piazza',
  lat: '41.89',
  lng: '12.49',
  description: 'Arena',
};
const CATEGORIES = [{ id: 3, name: 'Food', color: '#f00', icon: 'utensils' }] as unknown as Category[];

const editing = (over: Parameters<typeof placeEditState>[0] = {}) =>
  placeEditState({ canEdit: true, editing: true, target: LIST, draft: DRAFT, ...over });

describe('MPlaceEditForm', () => {
  it('FE-MOB-PLACEEDITFORM-001: draws nothing without a draft', () => {
    const { container } = render(<MPlaceEditForm edit={placeEditState()} categories={[]} t={t} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('FE-MOB-PLACEEDITFORM-002: shows the draft, and each field writes its own part of it', () => {
    const edit = editing();
    render(<MPlaceEditForm edit={edit} categories={[]} t={t} />);
    const name = screen.getByDisplayValue('Colosseum');
    fireEvent.change(name, { target: { value: 'Arena' } });
    expect(edit.set).toHaveBeenLastCalledWith('name', 'Arena');
    fireEvent.change(screen.getByPlaceholderText('places.formAddressPlaceholder'), { target: { value: 'Via 1' } });
    expect(edit.set).toHaveBeenLastCalledWith('address', 'Via 1');
    fireEvent.change(screen.getByPlaceholderText('places.formLat'), { target: { value: '40.5' } });
    expect(edit.set).toHaveBeenLastCalledWith('lat', '40.5');
    fireEvent.change(screen.getByPlaceholderText('places.formLng'), { target: { value: '-3.25' } });
    expect(edit.set).toHaveBeenLastCalledWith('lng', '-3.25');
    fireEvent.change(screen.getByPlaceholderText('collections.descriptionPlaceholder'), { target: { value: 'New' } });
    expect(edit.set).toHaveBeenLastCalledWith('description', 'New');
  });

  it('FE-MOB-PLACEEDITFORM-003: offers no choice of copy, the edit reaches every copy the reader may edit', () => {
    render(<MPlaceEditForm edit={editing()} categories={[]} t={t} />);
    expect(screen.queryByRole('button', { name: 'Favourites' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rome 2026' })).toBeNull();
  });

  it('FE-MOB-PLACEEDITFORM-004: the category tile beside the name picks the category of the draft', () => {
    const edit = editing();
    render(<MPlaceEditForm edit={edit} categories={CATEGORIES} t={t} />);
    fireEvent.click(screen.getByRole('button', { name: 'collections.category: collections.noCategory' }));
    fireEvent.click(screen.getByRole('button', { name: 'Food' }));
    expect(edit.set).toHaveBeenLastCalledWith('categoryId', 3);
  });
});
