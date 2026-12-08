// FE-JRN-ENTRYFORM-001 to FE-JRN-ENTRYFORM-029: the journey entry form logic behind both
// the desktop editor dialog and the phone entry sheet.
import { act, renderHook, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { journeyApi, mapsApi, weatherApi } from '../../api/client';
import { getCurrentPositionOnce } from '../../hooks/useGeolocation';
import type { GalleryPhoto, JourneyEntry, JourneyPhoto } from '../../store/journeyStore';
import { useJourneyEntryForm, type JourneyEntryFormOptions } from './useJourneyEntryForm';

vi.mock('../../i18n', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k),
    language: 'en',
  }),
}));
vi.mock('../../hooks/usePlaceLanguage', () => ({ usePlaceLanguage: () => 'en' }));
vi.mock('../../hooks/useGeolocation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../hooks/useGeolocation')>()),
  getCurrentPositionOnce: vi.fn(),
}));
vi.mock('../../utils/convertHeic', () => ({ normalizeJourneyPhotos: (files: File[]) => Promise.resolve([...files]) }));
vi.mock('./useJourneyTripSuggestion', () => ({
  useJourneyTripSuggestion: () => ({ trip: null, link: vi.fn(), linking: false, dismiss: vi.fn() }),
}));
vi.mock('./useEntryPhotoOrder', () => ({ useEntryPhotoOrder: () => ({ makeFirst: vi.fn() }) }));

const locate = getCurrentPositionOnce as unknown as Mock;
let addToast: Mock<NonNullable<Window['__addToast']>>;

function entry(over: Partial<JourneyEntry> = {}): JourneyEntry {
  return {
    id: 4,
    journey_id: 3,
    title: 'Colosseum',
    story: 'Old stones',
    entry_date: '2026-05-01',
    entry_time: '10:30:00',
    location_name: 'Rome',
    location_lat: 41.89,
    location_lng: 12.49,
    mood: 'good',
    weather: 'sunny',
    tags: ['rome'],
    pros_cons: { pros: ['Big'], cons: [] },
    photos: [],
    ...over,
  } as JourneyEntry;
}

function setup(over: Partial<JourneyEntryFormOptions> = {}) {
  const props: JourneyEntryFormOptions = {
    entry: entry(),
    journeyId: 3,
    trips: [],
    galleryPhotos: [],
    onSave: vi.fn().mockResolvedValue(4),
    onUploadPhotos: vi.fn().mockResolvedValue({ ok: [], failed: [] }),
    onDone: vi.fn(),
    ...over,
  };
  const hook = renderHook((p: JourneyEntryFormOptions) => useJourneyEntryForm(p), { initialProps: props });
  return { ...hook, props };
}

const photo = (id: number, over: Record<string, unknown> = {}) =>
  ({ id, photo_id: id, ...over }) as unknown as JourneyPhoto;

beforeEach(() => {
  addToast = vi.fn<NonNullable<Window['__addToast']>>();
  window.__addToast = addToast;
  locate.mockReset();
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});

const { createObjectURL, revokeObjectURL } = URL;

afterEach(() => {
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete window.__addToast;
});

describe('useJourneyEntryForm', () => {
  it('FE-JRN-ENTRYFORM-001: seeds every field from the entry', () => {
    const { result } = setup();
    expect(result.current.title).toBe('Colosseum');
    expect(result.current.entryTime).toBe('10:30');
    expect(result.current.locationLat).toBe(41.89);
    expect(result.current.pros).toEqual(['Big']);
    expect(result.current.cons).toEqual([]);
    expect(result.current.isDirty).toBe(false);
    expect(result.current.offersStatsToggle).toBe(true);
    expect(result.current.contextLocation).toEqual({ lat: 41.89, lng: 12.49, name: 'Rome' });
  });

  it('FE-JRN-ENTRYFORM-002: the desktop dialog starts an empty verdict list with one blank row', () => {
    const { result } = setup({ blankVerdictRow: true });
    expect(result.current.pros).toEqual(['Big']);
    expect(result.current.cons).toEqual(['']);
    expect(result.current.isDirty).toBe(false);
  });

  it('FE-JRN-ENTRYFORM-003: a moved point is dirty only for the desktop dialog, tags only for the sheet', () => {
    const desktop = setup({ dirtyOnCoordinates: true });
    act(() => desktop.result.current.pickLocation({ name: 'Rome', lat: 1, lng: 2 }));
    expect(desktop.result.current.isDirty).toBe(true);
    const sheet = setup();
    act(() => sheet.result.current.pickLocation({ name: 'Rome', lat: 1, lng: 2 }));
    expect(sheet.result.current.isDirty).toBe(false);

    act(() => sheet.result.current.setTags(['rome', 'food']));
    expect(sheet.result.current.isDirty).toBe(false);
    const tagged = setup({ withTags: true });
    act(() => tagged.result.current.setTags(['rome', 'food']));
    expect(tagged.result.current.isDirty).toBe(true);
  });

  it('FE-JRN-ENTRYFORM-004: saves the fields, with tags only for the sheet, and turns a suggestion into an entry', async () => {
    const plain = setup({ entry: entry({ type: 'skeleton' } as Partial<JourneyEntry>) });
    await act(() => plain.result.current.handleSave());
    expect(plain.props.onSave).toHaveBeenCalledWith(
      {
        title: 'Colosseum',
        story: 'Old stones',
        entry_date: '2026-05-01',
        entry_time: '10:30',
        location_name: 'Rome',
        location_lat: 41.89,
        location_lng: 12.49,
        stats_excluded: false,
        is_draft: false,
        mood: 'good',
        weather: 'sunny',
        pros_cons: { pros: ['Big'], cons: [] },
        type: 'entry',
      },
      4
    );
    expect(plain.props.onDone).toHaveBeenCalledTimes(1);

    const tagged = setup({ withTags: true });
    act(() => tagged.result.current.setTags(['rome', ' ']));
    await act(() => tagged.result.current.handleSave());
    expect((tagged.props.onSave as Mock).mock.calls[0][0]).toMatchObject({ tags: ['rome'], type: undefined });
  });

  it('FE-JRN-ENTRYFORM-005: a new entry keeps the id its first save created for the retry', async () => {
    const onSave = vi.fn().mockResolvedValue(77);
    const onAddProviderPhotos = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue(undefined);
    const { result, props } = setup({ entry: entry({ id: 0 }), onSave, onAddProviderPhotos });
    act(() => result.current.setPendingProviderGroups([{ provider: 'immich', assetIds: ['a'] } as never]));
    await act(() => result.current.handleSave());
    expect(onSave).toHaveBeenLastCalledWith(expect.any(Object), undefined);
    expect(addToast).toHaveBeenCalledWith(
      'journey.editor.externalPhotosPartialFailed:{"failed":"1","total":"1"}',
      'error',
      undefined
    );
    expect(props.onDone).not.toHaveBeenCalled();
    expect(result.current.pendingProviderGroups).toHaveLength(1);

    await act(() => result.current.handleSave());
    expect(onSave).toHaveBeenLastCalledWith(expect.any(Object), 77);
    expect(result.current.pendingProviderGroups).toEqual([]);
    expect(props.onDone).toHaveBeenCalledTimes(1);
  });

  it('FE-JRN-ENTRYFORM-006: uploads the queued files after the save and keeps the failed ones', async () => {
    const a = new File(['a'], 'a.jpg');
    const b = new File(['b'], 'b.jpg');
    const onUploadPhotos = vi.fn(
      async (_id: number, _files: File[], cbs?: { onProgress?: (p: { done: number; total: number }) => void }) => {
        cbs?.onProgress?.({ done: 1, total: 2 });
        return { ok: [], failed: [b] };
      }
    );
    const { result } = setup({
      onUploadPhotos: onUploadPhotos as unknown as JourneyEntryFormOptions['onUploadPhotos'],
    });
    await act(() =>
      result.current.handleFileChange({ target: { files: [a, b] } } as unknown as React.ChangeEvent<HTMLInputElement>)
    );
    expect(result.current.pendingFiles).toEqual([a, b]);
    expect(result.current.pendingPreviews).toEqual(['blob:x', 'blob:x']);
    await act(() => result.current.handleSave());
    expect(onUploadPhotos.mock.calls[0][1]).toEqual([a, b]);
    expect(result.current.pendingFiles).toEqual([b]);
    expect(result.current.uploadProgress).toBeNull();
    expect(addToast).toHaveBeenCalledWith(
      'journey.editor.uploadPartialFailed:{"failed":"1","total":"2"}',
      'error',
      undefined
    );
  });

  it('FE-JRN-ENTRYFORM-007: a failed save toasts for the desktop dialog and the sheet alike', async () => {
    const onSave = vi.fn().mockRejectedValue({ response: { data: { error: 'Locked' } } });
    const desktop = setup({ onSave, blankVerdictRow: true, dirtyOnCoordinates: true });
    await act(() => desktop.result.current.handleSave());
    expect(addToast).toHaveBeenCalledWith('Locked', 'error', undefined);
    expect(desktop.result.current.saving).toBe(false);

    const sheet = setup({ onSave });
    let rejected = false;
    await act(() => sheet.result.current.handleSave().catch(() => void (rejected = true)));
    expect(rejected).toBe(false);
    expect(sheet.result.current.saving).toBe(false);
    expect(addToast).toHaveBeenCalledTimes(2);
  });

  it('FE-JRN-ENTRYFORM-008: links gallery photos picked before the first save', async () => {
    const link = vi.spyOn(journeyApi, 'linkPhoto').mockResolvedValue({});
    const gp = photo(9) as unknown as GalleryPhoto;
    const { result } = setup({ entry: entry({ id: 0 }), galleryPhotos: [gp] });
    expect(result.current.availableGalleryPhotos).toEqual([gp]);
    await act(() => result.current.pickGalleryPhoto(gp));
    expect(link).not.toHaveBeenCalled();
    expect(result.current.availableGalleryPhotos).toEqual([]);
    await act(() => result.current.handleSave());
    expect(link).toHaveBeenCalledWith(4, 9);
  });

  it('FE-JRN-ENTRYFORM-009: a saved entry links and unlinks gallery photos at once', async () => {
    const link = vi.spyOn(journeyApi, 'linkPhoto').mockResolvedValue(photo(20));
    const unlink = vi.spyOn(journeyApi, 'unlinkPhoto').mockResolvedValue({});
    const { result } = setup();
    await act(() => result.current.pickGalleryPhoto(photo(9) as unknown as GalleryPhoto));
    expect(link).toHaveBeenCalledWith(4, 9);
    expect(result.current.photos.map((p) => p.id)).toEqual([20]);
    await act(() => result.current.removePhoto(photo(20)));
    expect(unlink).toHaveBeenCalledWith(4, 20);
    expect(result.current.photos).toEqual([]);
  });

  it('FE-JRN-ENTRYFORM-010: knows which provider assets are already on the entry or queued', () => {
    const { result } = setup({
      entry: entry({
        photos: [photo(1, { provider: 'immich', asset_id: 'a' }), photo(2, { provider: 'synology', asset_id: 'b' })],
      }),
    });
    act(() => result.current.setPendingProviderGroups([{ provider: 'immich', assetIds: ['c', 'd'] } as never]));
    expect([...result.current.providerAssetIds('immich')].sort()).toEqual(['a', 'c', 'd']);
    expect(result.current.providerAssetIds(null).size).toBe(0);
    expect(result.current.queuedProviderPhotos).toBe(2);
  });

  it('FE-JRN-ENTRYFORM-011: Enter in a verdict row opens the next one below it and hands it the caret', () => {
    const { result, rerender, props } = setup({ entry: entry({ pros_cons: { pros: ['A', 'B'], cons: [] } }) });
    act(() => result.current.addVerdictRow('pros', 0));
    expect(result.current.pros).toEqual(['A', '', 'B']);
    rerender(props);
    const input = { focus: vi.fn() } as unknown as HTMLInputElement;
    result.current.verdictRowRef('pros-2')(input);
    expect(input.focus).not.toHaveBeenCalled();
    result.current.verdictRowRef('pros-1')(input);
    expect(input.focus).toHaveBeenCalledTimes(1);
    result.current.verdictRowRef('pros-1')(input);
    expect(input.focus).toHaveBeenCalledTimes(1);
  });

  it('FE-JRN-ENTRYFORM-012: a tag drops trailing commas and is added once', () => {
    const { result } = setup({ withTags: true });
    act(() => result.current.setTagInput(' food,,, '));
    act(() => result.current.addTag());
    expect(result.current.tags).toEqual(['rome', 'food']);
    expect(result.current.tagInput).toBe('');
    act(() => result.current.setTagInput('food'));
    act(() => result.current.addTag());
    expect(result.current.tags).toEqual(['rome', 'food']);
    act(() => result.current.setTagInput(',,'));
    act(() => result.current.addTag());
    expect(result.current.tagInput).toBe(',,');
  });

  it('FE-JRN-ENTRYFORM-013: the location search waits 400 ms, needs two letters and keeps six results', async () => {
    vi.useFakeTimers();
    const places = Array.from({ length: 8 }, (_, i) => ({ name: `P${i}`, lat: String(i), lng: '1' }));
    const search = vi.spyOn(mapsApi, 'search').mockResolvedValue({ places } as never);
    // No suggestions: the full search answers.
    vi.spyOn(mapsApi, 'autocomplete').mockResolvedValue({ suggestions: [], source: 'none' } as never);
    const { result } = setup();
    act(() => result.current.searchLocation('R'));
    expect(result.current.showLocationResults).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(search).not.toHaveBeenCalled();

    act(() => result.current.searchLocation('Ro'));
    act(() => result.current.searchLocation('Rom'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith('Rom', 'en');
    expect(result.current.locationResults).toHaveLength(6);
    expect(result.current.locationResults[1]).toEqual({ name: 'P1', address: undefined, lat: 1, lng: 1 });
    expect(result.current.locationSearching).toBe(false);

    act(() => result.current.pickLocation(result.current.locationResults[1]));
    expect(result.current.locationName).toBe('P1');
    expect(result.current.locationResults).toEqual([]);
    expect(result.current.showLocationResults).toBe(false);
  });

  it('FE-JRN-ENTRYFORM-013b: suggestions come first, as in the planner, and a pick fetches its point (#3003)', async () => {
    vi.useFakeTimers();
    const suggest = vi.spyOn(mapsApi, 'autocomplete').mockResolvedValue({
      suggestions: [{ placeId: 'g1', mainText: 'Hotel Keihan Temmabashi', secondaryText: 'Osaka, Japan' }],
      source: 'google',
    } as never);
    const search = vi.spyOn(mapsApi, 'search');
    const details = vi.spyOn(mapsApi, 'details').mockResolvedValue({ place: { lat: 34.69, lng: 135.51 } } as never);
    const { result } = setup();
    act(() => result.current.searchLocation('Hotel Keihan'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(suggest).toHaveBeenCalledWith('Hotel Keihan', 'en', undefined, expect.any(AbortSignal), expect.any(String));
    expect(search).not.toHaveBeenCalled();
    expect(result.current.locationResults).toEqual([
      { name: 'Hotel Keihan Temmabashi', address: 'Osaka, Japan', lat: null, lng: null, placeId: 'g1' },
    ]);

    await act(async () => {
      result.current.pickLocation(result.current.locationResults[0]);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(details).toHaveBeenCalledWith('g1', 'en', expect.any(String));
    expect(result.current.locationName).toBe('Hotel Keihan Temmabashi');
    expect(result.current.locationLat).toBe(34.69);
    expect(result.current.locationLng).toBe(135.51);
  });

  it('FE-JRN-ENTRYFORM-014: "use my location" fills the point, then the place name', async () => {
    locate.mockResolvedValue({ lat: 1.234567, lng: 2.345678 });
    vi.spyOn(mapsApi, 'reverse').mockResolvedValue({ name: 'Here' } as never);
    const { result } = setup();
    await act(() => result.current.handleUseCurrentLocation());
    expect(result.current.locationLat).toBe(1.234567);
    expect(result.current.locationName).toBe('Here');
    expect(result.current.locating).toBe(false);
  });

  it('FE-JRN-ENTRYFORM-015: a refused location shows under the field on the phone and as a toast on desktop', async () => {
    locate.mockRejectedValue(new Error('denied'));
    const sheet = setup({ inlineLocateError: true });
    await act(() => sheet.result.current.handleUseCurrentLocation());
    expect(sheet.result.current.locationError).not.toBe('');
    expect(addToast).not.toHaveBeenCalled();

    const desktop = setup();
    await act(() => desktop.result.current.handleUseCurrentLocation());
    expect(desktop.result.current.locationError).toBe('');
    expect(addToast).toHaveBeenCalledTimes(1);
  });

  it('FE-JRN-ENTRYFORM-016: the desktop dialog fills an empty weather from the forecast once per place and day', async () => {
    const get = vi.spyOn(weatherApi, 'get').mockResolvedValue({ main: 'Rain', description: 'light rain' } as never);
    const { result } = setup({ entry: entry({ weather: '' }), autoFillWeather: true });
    await waitFor(() => expect(result.current.weather).toBe('rainy'));
    expect(get).toHaveBeenCalledWith(41.89, 12.49, '2026-05-01', 'en');
    act(() => result.current.setWeather(''));
    expect(get).toHaveBeenCalledTimes(1);

    setup({ entry: entry({ weather: '' }) });
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('FE-JRN-ENTRYFORM-016b: the weather it fills in is a suggestion, so an untouched entry closes without asking', async () => {
    vi.spyOn(weatherApi, 'get').mockResolvedValue({ main: 'Rain', description: 'light rain' } as never);
    const { result } = setup({ entry: entry({ weather: '' }), autoFillWeather: true });
    await waitFor(() => expect(result.current.weather).toBe('rainy'));
    // 5.0.0-pre.1 feedback: Cancel asked about unsaved changes nobody made.
    expect(result.current.isDirty).toBe(false);

    act(() => result.current.setWeather('sunny'));
    expect(result.current.isDirty).toBe(true);
    act(() => result.current.setWeather(''));
    expect(result.current.isDirty).toBe(false);
    act(() => result.current.setWeather('rainy'));
    expect(result.current.isDirty).toBe(false);
  });

  it('FE-JRN-ENTRYFORM-016d: an icon picked while the forecast is out, then cleared, stays cleared', async () => {
    let answer: (value: unknown) => void = () => {};
    const get = vi
      .spyOn(weatherApi, 'get')
      .mockImplementation(() => new Promise((resolve) => (answer = resolve)) as never);
    const { result } = setup({ entry: entry({ weather: '' }), autoFillWeather: true });
    act(() => result.current.setWeather('sunny'));
    await act(async () => answer({ main: 'Rain', description: 'light rain' }));
    act(() => result.current.setWeather(''));
    expect(result.current.weather).toBe('');
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("FE-JRN-ENTRYFORM-016c: StrictMode's double mount does not swallow the weather", async () => {
    vi.spyOn(weatherApi, 'get').mockResolvedValue({ main: 'Rain', description: 'light rain' } as never);
    const props: JourneyEntryFormOptions = {
      entry: entry({ weather: '' }),
      journeyId: 3,
      trips: [],
      galleryPhotos: [],
      onSave: vi.fn().mockResolvedValue(4),
      onUploadPhotos: vi.fn().mockResolvedValue({ ok: [], failed: [] }),
      onDone: vi.fn(),
      autoFillWeather: true,
    };
    // The first mount's answer is dropped by its cleanup; the second mount has to ask again.
    const { result } = renderHook(() => useJourneyEntryForm(props), { wrapper: React.StrictMode });
    await waitFor(() => expect(result.current.weather).toBe('rainy'));
  });

  it('FE-JRN-ENTRYFORM-017: quick capture locates the traveller and names the place and the weather', async () => {
    locate.mockResolvedValue({ lat: 5, lng: 6 });
    vi.spyOn(mapsApi, 'reverse').mockResolvedValue({ name: '', address: 'Main St' } as never);
    vi.spyOn(weatherApi, 'getCurrent').mockResolvedValue({ main: 'Clear', description: 'clear sky' } as never);
    const { result } = setup({
      quickCapture: true,
      entry: entry({ id: 0, location_lat: null, location_lng: null, location_name: '', weather: '' }),
    });
    await waitFor(() => expect(result.current.locating).toBe(false));
    expect(result.current.locationLat).toBe(5);
    expect(result.current.locationName).toBe('Main St');
    expect(result.current.weather).toBe('sunny');
  });

  it('FE-JRN-ENTRYFORM-018: quick capture leaves a located entry and a reader alone', () => {
    setup({ quickCapture: true });
    setup({ quickCapture: true, readOnly: true, entry: entry({ location_lat: null, location_lng: null }) });
    expect(locate).not.toHaveBeenCalled();
  });

  it('FE-JRN-ENTRYFORM-019: a quick capture without a position says why', async () => {
    locate.mockRejectedValue(new Error('timeout'));
    const { result } = setup({ quickCapture: true, entry: entry({ location_lat: null, location_lng: null }) });
    await waitFor(() => expect(result.current.locating).toBe(false));
    expect(result.current.locationError).not.toBe('');
  });

  it('FE-JRN-ENTRYFORM-020: no route switch for a new entry or one that never had a point', () => {
    expect(setup({ entry: entry({ id: 0 }) }).result.current.offersStatsToggle).toBe(false);
    expect(setup({ entry: entry({ location_lat: null, location_lng: null }) }).result.current.offersStatsToggle).toBe(
      false
    );
    expect(
      setup({ entry: entry({ location_lat: null, location_lng: null, stats_excluded: true }) }).result.current
        .offersStatsToggle
    ).toBe(true);
  });

  it('FE-JRN-ENTRYFORM-021: a failed save on the phone sheet toasts and keeps the form open', async () => {
    const onSave = vi.fn().mockRejectedValue({ response: { data: { error: 'Locked' } } });
    const onDone = vi.fn();
    const sheet = setup({ onSave, onDone, withTags: true });
    await act(() => sheet.result.current.handleSave());
    expect(addToast).toHaveBeenCalledWith('Locked', 'error', undefined);
    expect(onDone).not.toHaveBeenCalled();
    expect(sheet.result.current.saving).toBe(false);
  });

  it('FE-JRN-ENTRYFORM-022: emptying the location field removes the location and saves it as gone (#2615)', async () => {
    const { result, props } = setup();
    act(() => result.current.searchLocation('Rom'));
    act(() => result.current.searchLocation(''));
    expect(result.current.locationQuery).toBe('');
    expect(result.current.locationName).toBe('');
    expect(result.current.locationLat).toBeNull();
    expect(result.current.locationLng).toBeNull();
    expect(result.current.showLocationResults).toBe(false);
    expect(result.current.isDirty).toBe(true);

    await act(() => result.current.handleSave());
    expect(props.onSave).toHaveBeenCalledWith(
      expect.objectContaining({ location_name: null, location_lat: null, location_lng: null }),
      4
    );
  });

  it('FE-JRN-ENTRYFORM-023: a search still on its way when the field is emptied does not bring its results back', async () => {
    vi.useFakeTimers();
    let answer: (v: unknown) => void = () => {};
    vi.spyOn(mapsApi, 'search').mockReturnValue(new Promise((resolve) => (answer = resolve)) as never);
    const { result } = setup();
    act(() => result.current.searchLocation('Par'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(result.current.locationSearching).toBe(true);

    act(() => result.current.searchLocation(''));
    expect(result.current.locationSearching).toBe(false);
    await act(async () => {
      answer({ places: [{ name: 'Paris', lat: '48.85', lng: '2.35' }] });
    });
    expect(result.current.locationResults).toEqual([]);
    expect(result.current.locationSearching).toBe(false);
  });

  it('FE-JRN-ENTRYFORM-024: typed text without a picked result keeps the stored location', async () => {
    const { result, props } = setup();
    act(() => result.current.searchLocation('Mil'));
    expect(result.current.locationName).toBe('Rome');
    expect(result.current.locationLat).toBe(41.89);

    await act(() => result.current.handleSave());
    expect(props.onSave).toHaveBeenCalledWith(
      expect.objectContaining({ location_name: 'Rome', location_lat: 41.89, location_lng: 12.49 }),
      4
    );
  });

  it('FE-JRN-ENTRYFORM-025: a typed coordinate pair is the location itself, as in the planner (#3324)', async () => {
    vi.useFakeTimers();
    const suggest = vi.spyOn(mapsApi, 'autocomplete');
    const search = vi.spyOn(mapsApi, 'search');
    const { result, props } = setup({ dirtyOnCoordinates: true });
    for (const [typed, lat, lng] of [
      ['48.8584, 2.2945', 48.8584, 2.2945],
      [' -33.86;151.2 ', -33.86, 151.2],
      ['35.68 139.77', 35.68, 139.77],
    ] as const) {
      act(() => result.current.searchLocation(typed));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(400);
      });
      expect(result.current.locationQuery).toBe(typed);
      expect(result.current.locationLat).toBe(lat);
      expect(result.current.locationLng).toBe(lng);
      expect(result.current.locationName).toBe(`${lat}, ${lng}`);
      expect(result.current.showLocationResults).toBe(false);
      expect(result.current.locationResults).toEqual([]);
    }
    expect(suggest).not.toHaveBeenCalled();
    expect(search).not.toHaveBeenCalled();
    expect(result.current.isDirty).toBe(true);

    await act(() => result.current.handleSave());
    expect(props.onSave).toHaveBeenCalledWith(
      expect.objectContaining({ location_name: '35.68, 139.77', location_lat: 35.68, location_lng: 139.77 }),
      4
    );
  });

  it('FE-JRN-ENTRYFORM-026: a pair outside the globe is searched as text and keeps the stored location', async () => {
    vi.useFakeTimers();
    vi.spyOn(mapsApi, 'autocomplete').mockResolvedValue({ suggestions: [], source: 'none' } as never);
    const search = vi.spyOn(mapsApi, 'search').mockResolvedValue({ places: [] } as never);
    const { result } = setup();
    act(() => result.current.searchLocation('95, 200'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(search).toHaveBeenCalledWith('95, 200', 'en');
    expect(result.current.locationName).toBe('Rome');
    expect(result.current.locationLat).toBe(41.89);
    expect(result.current.locationLng).toBe(12.49);
  });

  it('FE-JRN-ENTRYFORM-027: a pair passed on the way to an address never becomes the place', async () => {
    vi.useFakeTimers();
    vi.spyOn(mapsApi, 'autocomplete').mockResolvedValue({ suggestions: [], source: 'none' } as never);
    vi.spyOn(mapsApi, 'search').mockResolvedValue({ places: [] } as never);
    const { result, props } = setup();
    // Typed in one go: "12 5" is a pair for a keystroke, then the address goes on.
    for (const typed of ['1', '12', '12 ', '12 5', '12 5t', '12 5th Avenue']) {
      act(() => result.current.searchLocation(typed));
    }
    // Paused on "12 5" first, then typed on: the earlier place comes back.
    act(() => result.current.searchLocation('12 5'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(result.current.locationLat).toBe(12);
    act(() => result.current.searchLocation('12 5th Avenue'));
    expect(result.current.locationName).toBe('Rome');
    expect(result.current.locationLat).toBe(41.89);
    expect(result.current.locationLng).toBe(12.49);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });

    await act(() => result.current.handleSave());
    expect(props.onSave).toHaveBeenCalledWith(
      expect.objectContaining({ location_name: 'Rome', location_lat: 41.89, location_lng: 12.49 }),
      4
    );
  });

  it('FE-JRN-ENTRYFORM-028: the weather is asked for the finished pair only', async () => {
    vi.useFakeTimers();
    const get = vi.spyOn(weatherApi, 'get').mockResolvedValue({ main: 'Rain', description: 'light rain' } as never);
    const { result } = setup({
      entry: entry({ weather: '', location_lat: null, location_lng: null }),
      autoFillWeather: true,
    });
    const typed = '-33.86;151.2';
    for (let i = 1; i <= typed.length; i++) {
      act(() => result.current.searchLocation(typed.slice(0, i)));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(50);
      });
    }
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith(-33.86, 151.2, '2026-05-01', 'en');
    expect(result.current.weather).toBe('rainy');
  });

  it('FE-JRN-ENTRYFORM-029: a pair saved before typing pauses is saved as the place', async () => {
    vi.useFakeTimers();
    const { result, props } = setup();
    act(() => result.current.searchLocation('48.8584, 2.2945'));
    await act(() => result.current.handleSave());
    expect(props.onSave).toHaveBeenCalledWith(
      expect.objectContaining({ location_name: '48.8584, 2.2945', location_lat: 48.8584, location_lng: 2.2945 }),
      4
    );
  });
});
