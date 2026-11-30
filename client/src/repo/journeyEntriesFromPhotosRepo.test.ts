import { beforeEach, describe, expect, it, vi } from 'vitest';
import { journeyEntriesFromPhotosApi } from '../api/journeyEntriesFromPhotos';
import { journeyEntriesFromPhotosRepo } from './journeyEntriesFromPhotosRepo';
import { OnlineOnlyError } from './onlineOnly';

// FE-REPO-JOURNEY-FROM-PHOTOS-001 to FE-REPO-JOURNEY-FROM-PHOTOS-003

const network = vi.hoisted(() => ({ offline: false }));
vi.mock('../sync/networkMode', () => ({ isEffectivelyOffline: () => network.offline }));

const CLUSTER = {
  date: '2026-05-14',
  startTime: '09:00',
  endTime: '10:00',
  timezone: 'Europe/Rome',
  lat: 45.43,
  lng: 12.33,
  countryCode: 'IT',
  locationName: 'Venezia',
  suggestedTitle: 'Venezia',
  titleSource: 'place' as const,
  photoIds: [4, 5],
  photoCount: 2,
  coverPhotoId: 4,
};

beforeEach(() => {
  network.offline = false;
  vi.restoreAllMocks();
});

describe('journeyEntriesFromPhotosRepo', () => {
  it('FE-REPO-JOURNEY-FROM-PHOTOS-001: asks nothing offline', async () => {
    network.offline = true;
    const preview = vi.spyOn(journeyEntriesFromPhotosApi, 'preview');
    const create = vi.spyOn(journeyEntriesFromPhotosApi, 'create');
    await expect(journeyEntriesFromPhotosRepo.preview(7, {})).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(journeyEntriesFromPhotosRepo.create(7, { groups: [{ photoIds: [4] }] })).rejects.toBeInstanceOf(
      OnlineOnlyError
    );
    expect(preview).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('FE-REPO-JOURNEY-FROM-PHOTOS-002: answers what the contract describes', async () => {
    const preview = { clusters: [CLUSTER], withoutCaptureTime: 1, maxGapMinutes: 180, maxDistanceKm: 20 };
    vi.spyOn(journeyEntriesFromPhotosApi, 'preview').mockResolvedValue(preview);
    vi.spyOn(journeyEntriesFromPhotosApi, 'create').mockResolvedValue({
      entries: [{ id: 9, title: 'Venezia', entry_date: '2026-05-14', entry_time: '09:00', photoCount: 2 }],
      skippedPhotoIds: [],
    });
    const controller = new AbortController();
    expect(await journeyEntriesFromPhotosRepo.preview(7, { lang: 'it' }, controller.signal)).toEqual(preview);
    expect(journeyEntriesFromPhotosApi.preview).toHaveBeenCalledWith(7, { lang: 'it' }, controller.signal);
    expect((await journeyEntriesFromPhotosRepo.create(7, { groups: [{ photoIds: [4, 5] }] })).entries[0]?.id).toBe(9);
  });

  it('FE-REPO-JOURNEY-FROM-PHOTOS-003: refuses an answer the contract does not describe', async () => {
    vi.spyOn(journeyEntriesFromPhotosApi, 'preview').mockResolvedValue({ clusters: 'none' } as never);
    vi.spyOn(journeyEntriesFromPhotosApi, 'create').mockResolvedValue({ entries: [{ id: 'x' }] } as never);
    await expect(journeyEntriesFromPhotosRepo.preview(7, {})).rejects.toThrow();
    await expect(journeyEntriesFromPhotosRepo.create(7, { groups: [{ photoIds: [4] }] })).rejects.toThrow();
  });
});
