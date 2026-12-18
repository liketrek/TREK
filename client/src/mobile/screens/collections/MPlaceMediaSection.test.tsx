// FE-M-PLACEMEDIASECTION-001 to FE-M-PLACEMEDIASECTION-005: the pictures and trip files of
// a place on the phone (PLC-19, PLC-20), against a mocked hook.
import { mediaFile, mediaState, photos } from '../../../../tests/helpers/placeExtras';
import { libraryEntry } from '../../../../tests/helpers/placesLibrary';
import { fireEvent, render, screen } from '../../../../tests/helpers/render';
import { usePlaceMedia } from '../../../components/Collections/usePlaceMedia';
import MPlaceMediaSection from './MPlaceMediaSection';

vi.mock('../../../components/Collections/usePlaceMedia', () => ({ usePlaceMedia: vi.fn() }));
vi.mock('../../../components/Journey/PhotoLightbox', () => ({
  default: (p: { photos: { id: string }[]; startIndex: number; label?: string; onClose: () => void }) => (
    <div role="dialog" aria-label={p.label}>
      <span>{`${p.photos.length} from ${p.startIndex}`}</span>
      <button type="button" onClick={p.onClose}>
        close lightbox
      </button>
    </div>
  ),
}));

const hook = vi.mocked(usePlaceMedia);
const t = (k: string) => k;

function show(state = mediaState()) {
  hook.mockReturnValue(state);
  render(<MPlaceMediaSection entry={libraryEntry()} t={t} />);
  return state;
}

beforeEach(() => {
  hook.mockReset();
});

describe('MPlaceMediaSection', () => {
  it('FE-M-PLACEMEDIASECTION-001: is not there without pictures or files', () => {
    show();
    expect(screen.queryByText('places.media.photos')).toBeNull();
    expect(screen.queryByText('places.media.files')).toBeNull();
  });

  it('FE-M-PLACEMEDIASECTION-002: shows six and counts the rest; a tap opens that picture', () => {
    const state = show(mediaState({ photos: photos(9) }));
    expect(screen.getByText('places.media.photos')).toBeInTheDocument();
    expect(screen.queryByText('places.media.files')).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(6);
    expect(screen.getByText('+3')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Photo 4' }));
    expect(state.setOpen).toHaveBeenCalledWith(4);
  });

  it('FE-M-PLACEMEDIASECTION-003: files alone show without a picture row and link to their trip', () => {
    show(mediaState({ files: [mediaFile()] }));
    expect(screen.queryByText('places.media.photos')).toBeNull();
    const file = screen.getByRole('link', { name: /tickets\.pdf/ });
    expect(file).toHaveAttribute('href', '/trips/5/files?file=31');
    expect(file).toHaveTextContent('Rome 2026');
  });

  it('FE-M-PLACEMEDIASECTION-005: a long file name wraps instead of being cut', () => {
    const name = `tickets-${'a'.repeat(64)}.pdf`;
    show(mediaState({ files: [mediaFile({ original_name: name })] }));
    expect(screen.getByText(name)).toHaveClass('[overflow-wrap:anywhere]');
    expect(screen.getByText(name)).not.toHaveClass('truncate');
  });

  it('FE-M-PLACEMEDIASECTION-004: the open picture shows in the lightbox, which closes again', () => {
    const state = show(mediaState({ photos: photos(2), open: 1 }));
    expect(screen.getByRole('dialog', { name: 'Colosseum' })).toHaveTextContent('2 from 1');
    fireEvent.click(screen.getByRole('button', { name: 'close lightbox' }));
    expect(state.close).toHaveBeenCalledTimes(1);
  });
});
