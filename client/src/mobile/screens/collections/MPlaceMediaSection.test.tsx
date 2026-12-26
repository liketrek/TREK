// FE-M-PLACEMEDIASECTION-001 to FE-M-PLACEMEDIASECTION-007: the pictures and trip files of
// a place on the phone (PLC-19, PLC-20), against a mocked hook.
import { listTarget, mediaFile, mediaState, photos, tripTarget } from '../../../../tests/helpers/placeExtras';
import { libraryEntry } from '../../../../tests/helpers/placesLibrary';
import { cleanup, fireEvent, render, screen } from '../../../../tests/helpers/render';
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

  /** Presses the button and answers what the file dialog it opened allows. */
  function dialogOf(name: string) {
    const opened: { multiple: boolean; accept: string }[] = [];
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
      opened.push({ multiple: this.multiple, accept: this.accept });
    });
    fireEvent.click(screen.getByRole('button', { name }));
    click.mockRestore();
    return opened;
  }

  it('FE-M-PLACEMEDIASECTION-006: a list alone lets the file dialog pick one picture, a trip any number of files', () => {
    const upload = vi.fn().mockResolvedValue(undefined);
    show(mediaState({ photos: photos(1), targets: [listTarget], upload }));
    expect(dialogOf('placeMedia.add')).toEqual([
      { multiple: false, accept: 'image/jpeg,image/png,image/gif,image/webp,.heic,.heif' },
    ]);
    const picture = new File(['x'], 'a.png', { type: 'image/png' });
    const input = document.querySelector('input[type="file"]');
    if (!input) throw new Error('no file input');
    fireEvent.change(input, { target: { files: [picture] } });
    expect(upload).toHaveBeenCalledWith([listTarget], [picture]);
    cleanup();
    show(mediaState({ photos: photos(1), targets: [tripTarget] }));
    expect(dialogOf('placeMedia.add')).toEqual([{ multiple: true, accept: '' }]);
  });

  it('FE-M-PLACEMEDIASECTION-007: with a trip among the targets everywhere takes several files, its list still one', () => {
    show(mediaState({ photos: photos(1), targets: [tripTarget, listTarget], choosing: true }));
    expect(dialogOf('placeMedia.everywhere')).toEqual([{ multiple: true, accept: '' }]);
    expect(dialogOf('placeMedia.toList')).toEqual([
      { multiple: false, accept: 'image/jpeg,image/png,image/gif,image/webp,.heic,.heif' },
    ]);
    expect(dialogOf('placeMedia.toTrip')).toEqual([{ multiple: true, accept: '' }]);
  });
});
