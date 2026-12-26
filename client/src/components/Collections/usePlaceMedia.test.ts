// FE-COMP-PLACEMEDIA-001 to FE-COMP-PLACEMEDIA-015: the pictures and files of a place of
// All places (PLC-19, PLC-20), behind the desktop section and the phone section.
import { act, renderHook, waitFor } from '@testing-library/react';
import type { PlacesLibraryEntry } from '@trek/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  journeyPhoto,
  listTarget as list,
  mediaFile,
  mediaImage,
  tripTarget as trip,
} from '../../../tests/helpers/placeExtras';
import { libraryEntry, listOrigin } from '../../../tests/helpers/placesLibrary';
import { OnlineOnlyError } from '../../repo/onlineOnly';
import { placesLibraryRepo } from '../../repo/placesLibraryRepo';
import { placeVisitsRepo } from '../../repo/placeVisitsRepo';
import { photosOf, usePlaceMedia } from './usePlaceMedia';

vi.mock('../../repo/placeVisitsRepo', () => ({ placeVisitsRepo: { media: vi.fn() } }));
vi.mock('../../repo/placesLibraryRepo', () => ({ placesLibraryRepo: { uploadMedia: vi.fn(), setImage: vi.fn() } }));
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock('../shared/Toast', () => ({ useToast: () => toast }));
vi.mock('../../utils/convertHeic', async (actual) => ({
  ...(await actual<typeof import('../../utils/convertHeic')>()),
  normalizeImageFile: async (file: File) =>
    file.name.endsWith('.heic') ? new File(['jpeg'], 'converted.jpg', { type: 'image/jpeg' }) : file,
}));

const media = vi.mocked(placeVisitsRepo.media);
const sent = vi.mocked(placesLibraryRepo.uploadMedia);

const coverSet = vi.mocked(placesLibraryRepo.setImage);

const png = (name: string) => new File(['x'], name, { type: 'image/png' });
/** What went where, as `trip a.png`. */
const uploads = () => sent.mock.calls.map(([ref, file]) => `${ref.kind} ${file.name}`);

function mount(entry: PlacesLibraryEntry | null = libraryEntry()) {
  return renderHook(({ e }: { e: PlacesLibraryEntry | null }) => usePlaceMedia(e), { initialProps: { e: entry } });
}

beforeEach(() => {
  media.mockReset();
  sent.mockReset();
  coverSet.mockReset();
  toast.error.mockClear();
});

describe('photosOf', () => {
  it('FE-COMP-PLACEMEDIA-001: the place pictures come first, each address once, captioned by trip or list', () => {
    const photos = photosOf({
      images: [mediaImage('/a.jpg'), mediaImage('/a.jpg', 'list'), mediaImage('/b.jpg', 'list')],
      journey_photos: [],
      files: [],
    });
    expect(photos).toEqual([
      { id: 'img:/a.jpg', src: '/a.jpg', thumbSrc: '/a.jpg', caption: 'Rome 2026' },
      { id: 'img:/b.jpg', src: '/b.jpg', thumbSrc: '/b.jpg', caption: 'Favourites' },
    ]);
  });

  it('FE-COMP-PLACEMEDIA-002: journey photos follow with their own sizes, caption or journey title', () => {
    const photos = photosOf({
      images: [mediaImage('/a.jpg')],
      journey_photos: [journeyPhoto(), journeyPhoto({ journey_photo_id: 71, photo_id: 701, caption: '  Sunset ' })],
      files: [],
    });
    expect(photos.slice(1)).toEqual([
      {
        id: 'jp:70',
        src: '/api/photos/700/original',
        thumbSrc: '/api/photos/700/thumbnail',
        caption: 'Italy journey',
        provider: 'local',
        mediaType: 'image',
      },
      expect.objectContaining({ id: 'jp:71', caption: 'Sunset' }),
    ]);
  });

  it('FE-COMP-PLACEMEDIA-003: nothing read yet is no pictures', () => {
    expect(photosOf(null)).toEqual([]);
  });
});

describe('usePlaceMedia', () => {
  it('FE-COMP-PLACEMEDIA-004: reads through the first origin and opens and closes a picture', async () => {
    media.mockResolvedValue({ images: [mediaImage('/a.jpg')], journey_photos: [], files: [mediaFile()] });
    const { result } = mount();
    await waitFor(() => expect(result.current.photos).toHaveLength(1));
    expect(media).toHaveBeenCalledWith('trip', 42, expect.any(AbortSignal));
    expect(result.current.files).toEqual([mediaFile()]);
    expect(result.current.open).toBeNull();
    act(() => result.current.setOpen(0));
    expect(result.current.open).toBe(0);
    act(() => result.current.close());
    expect(result.current.open).toBeNull();
  });

  it('FE-COMP-PLACEMEDIA-005: a list origin reads through its saved place; no origin reads nothing', async () => {
    media.mockResolvedValue({ images: [], journey_photos: [], files: [] });
    mount(libraryEntry({ origins: [listOrigin()] }));
    await waitFor(() => expect(media).toHaveBeenCalledWith('list', 900, expect.any(AbortSignal)));
    media.mockClear();
    const { result } = mount(null);
    expect(media).not.toHaveBeenCalled();
    expect(result.current.photos).toEqual([]);
    expect(result.current.files).toEqual([]);
  });

  it('FE-COMP-PLACEMEDIA-006: a failed read shows none, and another entry hides the old pictures', async () => {
    media.mockResolvedValueOnce({ images: [mediaImage('/a.jpg')], journey_photos: [], files: [] });
    const view = mount();
    await waitFor(() => expect(view.result.current.photos).toHaveLength(1));
    media.mockRejectedValueOnce(new Error('offline'));
    view.rerender({ e: libraryEntry({ origins: [listOrigin()] }) });
    expect(view.result.current.photos).toEqual([]);
    await waitFor(() => expect(media).toHaveBeenCalledTimes(2));
    expect(view.result.current.files).toEqual([]);
  });

  it('FE-COMP-PLACEMEDIA-007: an upload reads the media and the place again, also when a later file fails', async () => {
    media.mockResolvedValue({ images: [], journey_photos: [], files: [] });
    sent.mockResolvedValueOnce(undefined as never).mockRejectedValueOnce(new Error('too big'));
    const onChanged = vi.fn();
    const { result } = renderHook(() => usePlaceMedia(libraryEntry(), undefined, onChanged));
    await waitFor(() => expect(media).toHaveBeenCalledTimes(1));
    const picture = png('a.png');
    await act(() => result.current.upload([trip], [picture, picture]));

    expect(sent).toHaveBeenCalledTimes(2);
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(onChanged).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(media).toHaveBeenCalledTimes(2));
  });

  /** The hook over an empty place, its first read done. */
  async function ready(t?: (k: string) => string) {
    media.mockResolvedValue({ images: [], journey_photos: [], files: [] });
    const entry = libraryEntry();
    const { result } = renderHook(() => usePlaceMedia(entry, t));
    await waitFor(() => expect(media).toHaveBeenCalledTimes(1));
    return result;
  }

  it('FE-COMP-PLACEMEDIA-008: a file that fails does not take the ones picked after it along', async () => {
    const result = await ready();
    sent.mockRejectedValueOnce(new Error('too big')).mockResolvedValue(undefined);
    await act(() => result.current.upload([trip], [png('a.png'), png('b.png'), png('c.png')]));
    expect(uploads()).toEqual(['trip a.png', 'trip b.png', 'trip c.png']);
    expect(toast.error).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(media).toHaveBeenCalledTimes(2));
  });

  it('FE-COMP-PLACEMEDIA-009: everywhere gives a trip every file and a list the first picture', async () => {
    const result = await ready();
    const pdf = new File(['x'], 'tickets.pdf', { type: 'application/pdf' });
    await act(() => result.current.upload([trip, list], [pdf, png('a.png'), png('b.png')]));
    expect(uploads()).toEqual(['trip tickets.pdf', 'trip a.png', 'trip b.png', 'list a.png']);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('FE-COMP-PLACEMEDIA-010: a list says so when what was picked is no picture', async () => {
    const result = await ready((k) => k);
    await act(() => result.current.upload([list], [new File(['x'], 'tickets.pdf', { type: 'application/pdf' })]));
    expect(sent).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('files.uploadErrorType');
    // Closing the file dialog without a file is no mistake.
    toast.error.mockClear();
    await act(() => result.current.upload([list], []));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('FE-COMP-PLACEMEDIA-011: a list takes a HEIC the browser names no type for, as a JPEG', async () => {
    const result = await ready();
    await act(() => result.current.upload([list], [new File(['x'], 'IMG_1.heic', { type: '' })]));
    expect(uploads()).toEqual(['list converted.jpg']);
  });

  it('FE-COMP-PLACEMEDIA-012: a refusal that names a translation key is shown in words', async () => {
    const result = await ready((k) => (k === 'files.uploadErrorType' ? 'Not supported' : k));
    sent.mockRejectedValueOnce({ response: { data: { error: 'files.uploadErrorType' } } });
    await act(() => result.current.upload([trip], [png('a.png')]));
    expect(toast.error).toHaveBeenLastCalledWith('Not supported');
    sent.mockRejectedValueOnce(new OnlineOnlyError());
    await act(() => result.current.upload([trip], [png('a.png')]));
    expect(toast.error).toHaveBeenLastCalledWith('files.uploadError');
  });

  it('FE-COMP-PLACEMEDIA-013: the place read again reads its pictures again, and a failed read keeps them', async () => {
    media.mockResolvedValueOnce({ images: [mediaImage('/a.jpg')], journey_photos: [], files: [] });
    const entry = libraryEntry();
    const view = renderHook(({ rev }: { rev: unknown }) => usePlaceMedia(entry, undefined, undefined, rev), {
      initialProps: { rev: 'a' },
    });
    await waitFor(() => expect(view.result.current.photos).toHaveLength(1));
    media.mockResolvedValueOnce({ images: [mediaImage('/b.jpg')], journey_photos: [], files: [mediaFile()] });
    view.rerender({ rev: 'b' });
    await waitFor(() => expect(view.result.current.photos[0].src).toBe('/b.jpg'));
    expect(view.result.current.files).toHaveLength(1);
    media.mockRejectedValueOnce(new Error('offline'));
    view.rerender({ rev: 'c' });
    await waitFor(() => expect(media).toHaveBeenCalledTimes(3));
    await act(async () => undefined);
    expect(view.result.current.photos[0].src).toBe('/b.jpg');
  });

  it('FE-COMP-PLACEMEDIA-014: a cover one copy refuses still reaches the others and shows', async () => {
    media.mockResolvedValue({ images: [mediaImage('/b.jpg')], journey_photos: [], files: [] });
    const entry = libraryEntry({
      origins: [listOrigin(), listOrigin({ collection_place_id: 901 }), listOrigin({ collection_place_id: 902 })],
    });
    const onChanged = vi.fn();
    const { result } = renderHook(() => usePlaceMedia(entry, undefined, onChanged));
    await waitFor(() => expect(result.current.photos).toHaveLength(1));
    coverSet.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('gone')).mockResolvedValueOnce(undefined);
    await act(() => result.current.setCover(result.current.photos[0]));
    expect(coverSet).toHaveBeenCalledTimes(3);
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(onChanged).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(media).toHaveBeenCalledTimes(2));
    expect(result.current.uploading).toBe(false);
  });

  it('FE-COMP-PLACEMEDIA-015: a list gets the first picture it can keep, not an SVG picked before it', async () => {
    const result = await ready((k) => k);
    const svg = new File(['x'], 'logo.svg', { type: 'image/svg+xml' });
    await act(() => result.current.upload([list], [svg, png('a.png')]));
    expect(uploads()).toEqual(['list a.png']);
    expect(toast.error).not.toHaveBeenCalled();
    await act(() => result.current.upload([list], [svg]));
    expect(uploads()).toHaveLength(1);
    expect(toast.error).toHaveBeenCalledWith('files.uploadErrorType');
  });
});
