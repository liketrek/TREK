// FE-JRN-FROMPHOTOS-001 to FE-JRN-FROMPHOTOS-005
//
// #1920: journal entries made from gallery photos, for the desktop dialog and
// the phone sheet alike. Nothing is written before submit; a failed create
// reads the gallery again and keeps what was chosen.
import type { JourneyEntriesFromPhotosCluster } from '@trek/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '../../../tests/helpers/render';
import { TranslationProvider } from '../../i18n/TranslationContext';
import { useJourneyEntriesFromPhotos } from './useJourneyEntriesFromPhotos';

const repo = vi.hoisted(() => ({ preview: vi.fn(), create: vi.fn() }));
vi.mock('../../repo/journeyEntriesFromPhotosRepo', () => ({ journeyEntriesFromPhotosRepo: repo }));

const toast = { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() };
vi.mock('../shared/Toast', () => ({ useToast: () => toast }));

function cluster(
  photoIds: number[],
  over: Partial<JourneyEntriesFromPhotosCluster> = {}
): JourneyEntriesFromPhotosCluster {
  return {
    date: '2026-05-14',
    startTime: '09:00',
    endTime: '10:00',
    timezone: 'Europe/Rome',
    lat: 45.43,
    lng: 12.33,
    countryCode: 'IT',
    locationName: 'Venezia',
    suggestedTitle: 'Venezia',
    titleSource: 'place',
    photoIds,
    photoCount: photoIds.length,
    coverPhotoId: photoIds[0] ?? 1,
    ...over,
  };
}

const VENICE = cluster([4, 5]);
const VERONA = cluster([6], { suggestedTitle: 'Italy', titleSource: 'country', locationName: null });
const PREVIEW = { clusters: [VENICE, VERONA], withoutCaptureTime: 2, maxGapMinutes: 180, maxDistanceKm: 20 };

function setup() {
  const onCreated = vi.fn();
  const onClose = vi.fn();
  const view = renderHook(() => useJourneyEntriesFromPhotos({ journeyId: 7, onCreated, onClose }), {
    wrapper: TranslationProvider,
  });
  return { ...view, onCreated, onClose };
}

beforeEach(() => {
  for (const fn of [...Object.values(repo), ...Object.values(toast)]) fn.mockReset();
  repo.preview.mockResolvedValue(PREVIEW);
  repo.create.mockResolvedValue({
    entries: [
      { id: 11, title: 'San Marco', entry_date: '2026-05-14', entry_time: '09:00', photoCount: 2 },
      { id: 12, title: 'Italy', entry_date: '2026-05-14', entry_time: '12:00', photoCount: 1 },
    ],
    skippedPhotoIds: [],
  });
});

describe('useJourneyEntriesFromPhotos', () => {
  it('FE-JRN-FROMPHOTOS-001: reads the groups in the app language and chooses all of them, writing nothing', async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(repo.preview).toHaveBeenCalledWith(7, expect.objectContaining({ lang: 'en-US' }), expect.any(AbortSignal));
    expect(result.current.clusters).toEqual([VENICE, VERONA]);
    expect(result.current.withoutCaptureTime).toBe(2);
    expect(result.current.maxGapMinutes).toBe(180);
    expect(result.current.selectedCount).toBe(2);
    expect(result.current.isSelected(VERONA)).toBe(true);
    expect(result.current.canSubmit).toBe(true);
    expect(result.current.error).toBeNull();
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('FE-JRN-FROMPHOTOS-002: writes the chosen groups under their titles, then reloads the journey and closes', async () => {
    const { result, onCreated, onClose } = setup();
    await waitFor(() => expect(result.current.selectedCount).toBe(2));

    act(() => result.current.rename(VENICE, ''));
    expect(result.current.titleOf(VENICE)).toBe('');
    act(() => result.current.rename(VENICE, 'San '));
    expect(result.current.titleOf(VENICE)).toBe('San ');
    act(() => result.current.rename(VENICE, 'San Marco '));
    await act(async () => result.current.submit());

    expect(repo.create).toHaveBeenCalledWith(
      7,
      expect.objectContaining({
        groups: [
          { photoIds: [4, 5], title: 'San Marco', locationName: 'Venezia' },
          { photoIds: [6], title: 'Italy' },
        ],
        lang: 'en-US',
      })
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onCreated).toHaveBeenCalledOnce();
    expect(toast.success).toHaveBeenCalledWith('2 draft entries created from your photos');
    expect(toast.info).not.toHaveBeenCalled();
  });

  it('FE-JRN-FROMPHOTOS-003: says which photos were left out, and that nothing was written when every photo was taken meanwhile', async () => {
    repo.create.mockResolvedValue({ entries: [], skippedPhotoIds: [6] });
    const { result, onCreated, onClose } = setup();
    await waitFor(() => expect(result.current.selectedCount).toBe(2));

    act(() => result.current.toggle(VENICE));
    expect(result.current.selectedCount).toBe(1);
    await act(async () => result.current.submit());

    expect(repo.create).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ groups: [{ photoIds: [6], title: 'Italy' }] })
    );
    expect(toast.info).toHaveBeenCalledWith('None of these photos could become an entry. Nothing was created.');
    expect(toast.info).toHaveBeenCalledWith(
      '1 photo was left out: it is on an entry already or no longer in the gallery.'
    );
    expect(onCreated).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('FE-JRN-FROMPHOTOS-004: a failed create keeps the dialog and the choice, says so and reads the gallery again', async () => {
    repo.create.mockRejectedValue(new Error('500'));
    const { result, onClose } = setup();
    await waitFor(() => expect(result.current.selectedCount).toBe(2));
    act(() => result.current.toggle(VERONA));

    await act(async () => result.current.submit());

    expect(toast.error).toHaveBeenCalledWith('No entries were created. Nothing was written, try again.');
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(repo.preview).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isSelected(VERONA)).toBe(false);
    expect(result.current.isSelected(VENICE)).toBe(true);
    expect(result.current.busy).toBe(false);
  });

  it('FE-JRN-FROMPHOTOS-005: a failed preview says so and retries; nothing chosen means nothing to send; a new gap reads again', async () => {
    repo.preview.mockRejectedValueOnce(new Error('offline'));
    const { result } = setup();
    await waitFor(() => expect(result.current.error).toBe('The photos could not be grouped. Try again.'));
    expect(result.current.canSubmit).toBe(false);

    act(() => result.current.retry());
    await waitFor(() => expect(result.current.clusters).toHaveLength(2));
    expect(result.current.error).toBeNull();

    act(() => result.current.selectAll(false));
    expect(result.current.canSubmit).toBe(false);
    await act(async () => result.current.submit());
    expect(repo.create).not.toHaveBeenCalled();
    act(() => result.current.selectAll(true));
    expect(result.current.selectedCount).toBe(2);

    repo.preview.mockRejectedValueOnce(new Error('offline again'));
    act(() => result.current.setMaxGapMinutes(60));
    expect(result.current.canSubmit).toBe(false);
    await waitFor(() =>
      expect(repo.preview).toHaveBeenLastCalledWith(
        7,
        expect.objectContaining({ maxGapMinutes: 60 }),
        expect.any(AbortSignal)
      )
    );
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.canSubmit).toBe(false);
    await act(async () => result.current.submit());
    expect(repo.create).not.toHaveBeenCalled();
  });
});
