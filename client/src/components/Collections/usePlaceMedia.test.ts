// FE-COMP-PLACEMEDIA-001 to FE-COMP-PLACEMEDIA-006: the pictures and files of a place of
// All places (PLC-19, PLC-20), behind the desktop section and the phone section.
import { act, renderHook, waitFor } from '@testing-library/react';
import type { PlacesLibraryEntry } from '@trek/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { journeyPhoto, mediaFile, mediaImage } from '../../../tests/helpers/placeExtras';
import { libraryEntry, listOrigin } from '../../../tests/helpers/placesLibrary';
import { placeVisitsRepo } from '../../repo/placeVisitsRepo';
import { photosOf, usePlaceMedia } from './usePlaceMedia';

vi.mock('../../repo/placeVisitsRepo', () => ({ placeVisitsRepo: { media: vi.fn() } }));

const media = vi.mocked(placeVisitsRepo.media);

function mount(entry: PlacesLibraryEntry | null = libraryEntry()) {
  return renderHook(({ e }: { e: PlacesLibraryEntry | null }) => usePlaceMedia(e), { initialProps: { e: entry } });
}

beforeEach(() => {
  media.mockReset();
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
});
