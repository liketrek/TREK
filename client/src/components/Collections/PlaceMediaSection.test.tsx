// FE-COMP-PLACEMEDIASECTION-001 to FE-COMP-PLACEMEDIASECTION-007: the pictures and trip files
// of a place in the desktop sheet of All places (PLC-19, PLC-20), against a mocked hook.
import userEvent from '@testing-library/user-event';
import { listTarget, mediaFile, mediaState, photos, tripTarget } from '../../../tests/helpers/placeExtras';
import { libraryEntry } from '../../../tests/helpers/placesLibrary';
import { cleanup, fireEvent, render, screen } from '../../../tests/helpers/render';
import PlaceMediaSection from './PlaceMediaSection';
import { usePlaceMedia } from './usePlaceMedia';

vi.mock('./usePlaceMedia', () => ({ usePlaceMedia: vi.fn() }));
vi.mock('../Journey/PhotoLightbox', () => ({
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
  render(<PlaceMediaSection entry={libraryEntry()} t={t} />);
  return state;
}

beforeEach(() => {
  hook.mockReset();
});

describe('PlaceMediaSection', () => {
  it('FE-COMP-PLACEMEDIASECTION-001: is not there without pictures or files', () => {
    show();
    expect(screen.queryByText('places.media.photos')).toBeNull();
    expect(screen.queryByText('places.media.files')).toBeNull();
  });

  it('FE-COMP-PLACEMEDIASECTION-002: a picture opens the lightbox at its place', () => {
    const state = show(mediaState({ photos: photos(2) }));
    expect(screen.queryByText('places.media.files')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Photo 1' }));
    expect(state.setOpen).toHaveBeenCalledWith(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('FE-COMP-PLACEMEDIASECTION-003: shows eight and counts the rest on the last', () => {
    show(mediaState({ photos: photos(11) }));
    expect(screen.getAllByRole('button')).toHaveLength(8);
    expect(screen.getByText('+3')).toBeInTheDocument();
  });

  it('FE-COMP-PLACEMEDIASECTION-004: the open picture shows in the lightbox, and files link to their trip', () => {
    const state = show(mediaState({ photos: photos(3), files: [mediaFile()], open: 2 }));
    expect(screen.getByRole('dialog', { name: 'Colosseum' })).toHaveTextContent('3 from 2');
    fireEvent.click(screen.getByRole('button', { name: 'close lightbox' }));
    expect(state.close).toHaveBeenCalledTimes(1);
    const file = screen.getByRole('link', { name: /tickets\.pdf/ });
    expect(file).toHaveAttribute('href', '/trips/5/files?file=31');
    expect(file).toHaveAttribute('target', '_blank');
    expect(file).toHaveTextContent('Rome 2026');
  });

  it('FE-COMP-PLACEMEDIASECTION-005: a long file name cut to one line shows in full in a tooltip on hover', async () => {
    const user = userEvent.setup();
    const name = `tickets-${'a'.repeat(64)}.pdf`;
    show(mediaState({ files: [mediaFile({ original_name: name })] }));
    await user.hover(screen.getByText(name));
    expect(await screen.findByRole('tooltip')).toHaveTextContent(name);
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

  it('FE-COMP-PLACEMEDIASECTION-006: a list alone lets the file dialog pick one picture, a trip any number of files', () => {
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

  it('FE-COMP-PLACEMEDIASECTION-007: with a trip among the targets everywhere takes several files, its list still one', () => {
    show(mediaState({ photos: photos(1), targets: [tripTarget, listTarget], choosing: true }));
    expect(dialogOf('placeMedia.everywhere')).toEqual([{ multiple: true, accept: '' }]);
    expect(dialogOf('placeMedia.toList')).toEqual([
      { multiple: false, accept: 'image/jpeg,image/png,image/gif,image/webp,.heic,.heif' },
    ]);
    expect(dialogOf('placeMedia.toTrip')).toEqual([{ multiple: true, accept: '' }]);
  });
});
