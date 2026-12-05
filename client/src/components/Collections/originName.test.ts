// FE-COMP-ORIGINNAME-001 to FE-COMP-ORIGINNAME-002
import { listOrigin, tripOrigin } from '../../../tests/helpers/placesLibrary';
import { originName } from './originName';

describe('originName', () => {
  it('FE-COMP-ORIGINNAME-001: a saved place goes by its list name', () => {
    expect(originName(listOrigin({ collection_name: 'Favourites' }))).toBe('Favourites');
  });

  it('FE-COMP-ORIGINNAME-002: a trip place goes by its trip title', () => {
    expect(originName(tripOrigin({ trip_title: 'Rome 2026' }))).toBe('Rome 2026');
  });
});
