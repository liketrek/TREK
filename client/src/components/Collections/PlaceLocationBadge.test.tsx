// FE-COMP-PLACELOCBADGE-001 to FE-COMP-PLACELOCBADGE-004: where a place is, under its name
// on the cover of a place sheet.
import { render, screen } from '../../../tests/helpers/render';
import PlaceLocationBadge from './PlaceLocationBadge';
import { coordsText } from './placeExtrasText';

const t = (k: string) => k;

describe('PlaceLocationBadge', () => {
  it('FE-COMP-PLACELOCBADGE-001: coordinates read with five decimals', () => {
    expect(coordsText(41.890251, 12.4922309)).toBe('41.89025, 12.49223');
    expect(coordsText(-3, 0)).toBe('-3.00000, 0.00000');
  });

  it('FE-COMP-PLACELOCBADGE-002: a placed place shows its address', () => {
    render(<PlaceLocationBadge address=" Piazza del Colosseo " lat={41.89} lng={12.49} t={t} />);
    const badge = screen.getByText('Piazza del Colosseo').parentElement;
    expect(badge).toHaveClass('place-loc-badge');
    expect(badge).not.toHaveClass('unplaced');
  });

  it('FE-COMP-PLACELOCBADGE-003: without an address the coordinates stand in', () => {
    render(<PlaceLocationBadge address="  " lat={41.89} lng={12.49} t={t} />);
    expect(screen.getByText('41.89000, 12.49000')).toBeInTheDocument();
  });

  it('FE-COMP-PLACELOCBADGE-004: a place without a position says so and wears the warning pin', () => {
    const { rerender } = render(<PlaceLocationBadge address={null} lat={null} lng={12.49} t={t} />);
    expect(screen.getByText('places.noCoordinates').parentElement).toHaveClass('place-loc-badge', 'unplaced');
    expect(screen.getByLabelText('places.noCoordinates')).toBeInTheDocument();
    // An address still shows, but the pin keeps warning.
    rerender(<PlaceLocationBadge address="Somewhere" lat={undefined} lng={undefined} t={t} />);
    expect(screen.getByText('Somewhere').parentElement).toHaveClass('unplaced');
  });
});
