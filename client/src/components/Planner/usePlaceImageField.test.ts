// FE-PLANNER-PLIMGFIELD-001 to FE-PLANNER-PLIMGFIELD-011: the editor's picture field the
// desktop dialog and the phone sheet share: the place's attached images, the waiting
// picture's preview, and which tile stands for the choice.
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildReservation, buildTripFile } from '../../../tests/helpers/factories';
import { resetAllStores } from '../../../tests/helpers/store';
import { useTripStore } from '../../store/tripStore';
import type { TripFile } from '../../types';
import type { PendingPlaceImage } from './placeImageChoice';
import { usePlaceImageField } from './usePlaceImageField';

const PHOTO = buildTripFile({ id: 1, place_id: 5, mime_type: 'image/jpeg', original_name: 'front.jpg' });
const PDF = buildTripFile({ id: 2, place_id: 5, mime_type: 'application/pdf' });
const ELSEWHERE = buildTripFile({ id: 3, place_id: 6, mime_type: 'image/png' });
const ON_BOOKING = buildTripFile({
  id: 4,
  place_id: null,
  reservation_id: 90,
  mime_type: 'image/webp',
} as Partial<TripFile>);

const handlers = () => ({ stageUpload: vi.fn(), stageAttached: vi.fn(), pickImage: vi.fn(), removeImage: vi.fn() });

beforeEach(() => {
  resetAllStores();
  useTripStore.setState({
    files: [PHOTO, PDF, ELSEWHERE, ON_BOOKING],
    reservations: [buildReservation({ id: 90, place_id: 5 })],
  } as never);
});

afterEach(() => vi.unstubAllGlobals());

/** Answers each picture's URL with its bytes. */
function servePictures(bytes: Record<string, string>) {
  const fetched = vi.fn((url: string) =>
    Promise.resolve(url in bytes ? new Response(bytes[url]) : new Response(null, { status: 404 }))
  );
  vi.stubGlobal('fetch', fetched);
  return fetched;
}

describe('usePlaceImageField', () => {
  it("FE-PLANNER-PLIMGFIELD-001: offers the place's attached images, its booking's included, and its current picture", () => {
    const h = handlers();
    const { result } = renderHook(() =>
      usePlaceImageField({
        place: { id: 5, image_url: '/uploads/places/5.jpg' },
        imageUrl: undefined,
        pendingImage: null,
        open: true,
        canUploadFiles: true,
        ...h,
      })
    );
    expect(result.current.own.attached).toEqual([PHOTO, ON_BOOKING]);
    expect(result.current.own.currentUrl).toBe('/uploads/places/5.jpg');
    expect(result.current.own.pendingPreview).toBeNull();
    expect(result.current.own.canUpload).toBe(true);
    expect(result.current.own.onUpload).toBe(h.stageUpload);
    expect(result.current.own.onPickAttached).toBe(h.stageAttached);
    expect(result.current.own.onRemove).toBe(h.removeImage);
    expect(result.current.chosen).toEqual({ kind: 'current' });
  });

  it('FE-PLANNER-PLIMGFIELD-002: a new place has nothing attached and no picture, but can still be given one', () => {
    const { result } = renderHook(() =>
      usePlaceImageField({
        place: null,
        imageUrl: undefined,
        pendingImage: null,
        open: true,
        canUploadFiles: true,
        ...handlers(),
      })
    );
    expect(result.current.own.attached).toEqual([]);
    expect(result.current.own.currentUrl).toBeNull();
    expect(result.current.own.canUpload).toBe(true);
    expect(result.current.chosen).toEqual({ kind: 'none' });
  });

  it('FE-PLANNER-PLIMGFIELD-003: a waiting upload shows as its preview and is the choice', () => {
    const pending: PendingPlaceImage = { kind: 'upload', file: new File(['x'], 'a.png'), preview: 'blob:a' };
    const { result } = renderHook(() =>
      usePlaceImageField({
        place: { id: 5, image_url: null },
        imageUrl: undefined,
        pendingImage: pending,
        open: true,
        canUploadFiles: false,
        ...handlers(),
      })
    );
    expect(result.current.own.pendingPreview).toBe('blob:a');
    expect(result.current.own.canUpload).toBe(false);
    expect(result.current.chosen).toEqual({ kind: 'upload' });
  });

  it('FE-PLANNER-PLIMGFIELD-004: a waiting attached image has no preview, and a dropped picture reads as none', () => {
    const attached = renderHook(() =>
      usePlaceImageField({
        place: { id: 5, image_url: '/uploads/places/5.jpg' },
        imageUrl: undefined,
        pendingImage: { kind: 'attached', file: PHOTO },
        open: true,
        canUploadFiles: true,
        ...handlers(),
      })
    );
    expect(attached.result.current.own.pendingPreview).toBeNull();
    expect(attached.result.current.chosen).toEqual({ kind: 'attached', fileId: 1 });

    const dropped = renderHook(() =>
      usePlaceImageField({
        place: { id: 5, image_url: '/uploads/places/5.jpg' },
        imageUrl: null,
        pendingImage: null,
        open: true,
        canUploadFiles: true,
        ...handlers(),
      })
    );
    expect(dropped.result.current.chosen).toEqual({ kind: 'none' });
  });

  it('FE-PLANNER-PLIMGFIELD-005: an attached image that is the picture now shows once, as the current one (#3478)', async () => {
    const red = buildTripFile({
      id: 11,
      place_id: 5,
      mime_type: 'image/png',
      original_name: 'red.png',
      url: '/files/red',
      file_size: 3,
    });
    const blue = buildTripFile({ id: 12, place_id: 5, mime_type: 'image/png', url: '/files/blue', file_size: 3 });
    const wide = buildTripFile({ id: 13, place_id: 5, mime_type: 'image/png', url: '/files/wide', file_size: 9 });
    useTripStore.setState({ files: [red, blue, wide], reservations: [] } as never);
    const fetched = servePictures({ '/uploads/places/copy.png': 'red', '/files/red': 'red', '/files/blue': 'blu' });
    const props = {
      place: { id: 5, image_url: '/uploads/places/copy.png' },
      imageUrl: undefined,
      open: true,
      canUploadFiles: true,
      ...handlers(),
    };
    const { result, rerender } = renderHook(
      (pendingImage: PendingPlaceImage | null) => usePlaceImageField({ ...props, pendingImage }),
      { initialProps: null as PendingPlaceImage | null }
    );

    await waitFor(() => expect(result.current.own.attached).toEqual([blue, wide]));
    expect(result.current.chosen).toEqual({ kind: 'current' });
    expect(result.current.own.currentName).toBe('red.png');
    // Another size is another picture, so it is not even read.
    expect(fetched).not.toHaveBeenCalledWith('/files/wide', expect.anything());

    // Taking another one leaves the picture the place has now in its own tile.
    rerender({ kind: 'attached', file: blue });
    expect(result.current.own.attached).toEqual([blue, wide]);
    expect(result.current.own.currentUrl).toBe('/uploads/places/copy.png');
  });

  it("FE-PLANNER-PLIMGFIELD-006: a picture that cannot be read, or a source's own, hides nothing", async () => {
    const red = buildTripFile({ id: 11, place_id: 5, mime_type: 'image/png', url: '/files/red', file_size: 3 });
    useTripStore.setState({ files: [red], reservations: [] } as never);
    const fetched = servePictures({ '/files/red': 'red' });
    const field = (image_url: string) =>
      renderHook(() =>
        usePlaceImageField({
          place: { id: 5, image_url },
          imageUrl: undefined,
          pendingImage: null,
          open: true,
          canUploadFiles: true,
          ...handlers(),
        })
      ).result;

    const gone = field('/uploads/places/gone.png');
    await waitFor(() => expect(fetched).toHaveBeenCalled());
    expect(gone.current.own.attached).toEqual([red]);
    expect(gone.current.own.currentName).toBeNull();

    fetched.mockClear();
    expect(field('https://upload.wikimedia.org/a.png').current.own.attached).toEqual([red]);
    expect(fetched).not.toHaveBeenCalled();
  });

  it('FE-PLANNER-PLIMGFIELD-007: removing lets go of a pick, and drops only the current picture (#3522)', () => {
    const upload: PendingPlaceImage = { kind: 'upload', file: new File(['x'], 'a.png'), preview: 'blob:a' };
    const remove = (imageUrl: string | null | undefined, pendingImage: PendingPlaceImage | null) => {
      const h = handlers();
      const place = { id: 5, image_url: '/uploads/places/5.jpg' };
      const { result } = renderHook(() =>
        usePlaceImageField({ place, imageUrl, pendingImage, open: true, canUploadFiles: true, ...h })
      );
      result.current.own.onRemove();
      return { letGo: h.pickImage.mock.calls, dropped: h.removeImage.mock.calls.length };
    };
    const letGo = { letGo: [[null]], dropped: 0 };
    expect(remove(undefined, { kind: 'attached', file: PHOTO })).toEqual(letGo);
    expect(remove(undefined, upload)).toEqual(letGo);
    expect(remove('https://img.example/1.jpg', null)).toEqual(letGo);
    expect(remove(undefined, null)).toEqual({ letGo: [], dropped: 1 });
  });

  it('FE-PLANNER-PLIMGFIELD-008: the preview is the picture the save leaves the place with', async () => {
    servePictures({ [PHOTO.url]: 'photo' });
    const created = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:attached');
    const place = { id: 5, image_url: '/uploads/places/5.jpg' };
    const { result, rerender } = renderHook(
      (choice: { imageUrl?: string | null; pendingImage: PendingPlaceImage | null }) =>
        usePlaceImageField({ place, imageUrl: undefined, open: true, canUploadFiles: true, ...handlers(), ...choice }),
      { initialProps: { pendingImage: null } as { imageUrl?: string | null; pendingImage: PendingPlaceImage | null } }
    );
    expect(result.current.preview).toBe('/uploads/places/5.jpg');
    rerender({ imageUrl: 'https://img.example/1.jpg', pendingImage: null });
    expect(result.current.preview).toBe('https://img.example/1.jpg');
    rerender({ pendingImage: { kind: 'upload', file: new File(['x'], 'a.png'), preview: 'blob:a' } });
    expect(result.current.preview).toBe('blob:a');
    rerender({ pendingImage: { kind: 'attached', file: PHOTO } });
    await waitFor(() => expect(result.current.preview).toBe('blob:attached'));
    rerender({ imageUrl: null, pendingImage: null });
    expect(result.current.preview).toBeNull();
    created.mockRestore();
  });

  it('FE-PLANNER-PLIMGFIELD-009: taking the file the picture was made from is keeping the picture', async () => {
    const red = buildTripFile({ id: 11, place_id: 5, mime_type: 'image/png', url: '/files/red', file_size: 3 });
    useTripStore.setState({ files: [red], reservations: [] } as never);
    servePictures({ '/uploads/places/copy.png': 'red', '/files/red': 'red' });
    const place = { id: 5, image_url: '/uploads/places/copy.png' };
    const pendingImage: PendingPlaceImage = { kind: 'attached', file: red };
    const h = handlers();
    const { result } = renderHook(() =>
      usePlaceImageField({ place, imageUrl: undefined, pendingImage, open: true, canUploadFiles: true, ...h })
    );
    await waitFor(() => expect(result.current.own.attached).toEqual([]));
    expect(result.current.chosen).toEqual({ kind: 'current' });
  });

  it('FE-PLANNER-PLIMGFIELD-010: a closed editor keeps what it found and reads no pictures', async () => {
    const red = buildTripFile({
      id: 11,
      place_id: 5,
      mime_type: 'image/png',
      original_name: 'red.png',
      url: '/files/red',
      file_size: 3,
    });
    useTripStore.setState({ files: [red], reservations: [] } as never);
    const fetched = servePictures({ '/uploads/places/copy.png': 'red', '/files/red': 'red' });
    const props = {
      place: { id: 5, image_url: '/uploads/places/copy.png' },
      imageUrl: undefined,
      pendingImage: null,
      canUploadFiles: true,
      ...handlers(),
    };
    const { result, rerender } = renderHook((open: boolean) => usePlaceImageField({ ...props, open }), {
      initialProps: true,
    });
    await waitFor(() => expect(result.current.own.currentName).toBe('red.png'));

    fetched.mockClear();
    rerender(false);
    act(() => useTripStore.setState({ reservations: [] }));
    expect(fetched).not.toHaveBeenCalled();
    // The closing animation still shows the editor as it was.
    expect(result.current.own.currentName).toBe('red.png');
    expect(result.current.preview).toBe('/uploads/places/copy.png');

    rerender(true);
    expect(fetched).toHaveBeenCalledWith('/uploads/places/copy.png', expect.anything());
  });

  it('FE-PLANNER-PLIMGFIELD-011: a waiting image deleted meanwhile is let go of, one only taken off the place is not', () => {
    const h = handlers();
    const place = { id: 5, image_url: '/uploads/places/5.jpg' };
    const pendingImage: PendingPlaceImage = { kind: 'attached', file: PHOTO };
    renderHook(() =>
      usePlaceImageField({ place, imageUrl: undefined, pendingImage, open: true, canUploadFiles: true, ...h })
    );
    expect(h.pickImage).not.toHaveBeenCalled();

    // Still a file of the trip, so the save can take it.
    act(() => useTripStore.setState({ files: [{ ...PHOTO, place_id: null }, PDF] }));
    expect(h.pickImage).not.toHaveBeenCalled();

    act(() => useTripStore.setState({ files: [PDF] }));
    expect(h.pickImage).toHaveBeenCalledWith(null);
  });
});
