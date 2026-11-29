import { beforeEach, describe, expect, it, vi } from 'vitest';
import { placeActivitiesApi } from '../api/placeActivities';
import { OnlineOnlyError } from './onlineOnly';
import { placeActivitiesRepo } from './placeActivitiesRepo';

// FE-REPO-PLACE-ACTIVITIES-001 to FE-REPO-PLACE-ACTIVITIES-003

const network = vi.hoisted(() => ({ offline: false }));
vi.mock('../sync/networkMode', () => ({ isEffectivelyOffline: () => network.offline }));

const response = { activities: [], can_link: true };
const tripSource = { kind: 'trip', trip_id: 4, place_id: 7 } as const;
const listSource = { kind: 'list', collection_id: 2, collection_place_id: 8 } as const;

beforeEach(() => {
  network.offline = false;
  vi.restoreAllMocks();
});

describe('placeActivitiesRepo', () => {
  it('FE-REPO-PLACE-ACTIVITIES-001: reads and writes only online', async () => {
    network.offline = true;
    const read = vi.spyOn(placeActivitiesApi, 'tripPlace');
    await expect(placeActivitiesRepo.tripPlace(4, 7)).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(placeActivitiesRepo.tripCandidates(4, 7)).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(placeActivitiesRepo.linkTrip(4, 7, { tour_id: 11 })).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(placeActivitiesRepo.savedPlace(8)).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(placeActivitiesRepo.savedCandidates(8)).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(placeActivitiesRepo.linkSaved(8, 5)).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(
      placeActivitiesRepo.unlink({ source: tripSource, target: { kind: 'tour', trip_id: 4, tour_id: 11 } })
    ).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(placeActivitiesRepo.libraryEntry('trip', 7)).rejects.toBeInstanceOf(OnlineOnlyError);
    expect(read).not.toHaveBeenCalled();
  });

  it('FE-REPO-PLACE-ACTIVITIES-002: passes each read and link on', async () => {
    const signal = new AbortController().signal;
    const tripPlace = vi.spyOn(placeActivitiesApi, 'tripPlace').mockResolvedValue(response);
    const tripCandidates = vi.spyOn(placeActivitiesApi, 'tripCandidates').mockResolvedValue({ candidates: [] });
    const linkTrip = vi.spyOn(placeActivitiesApi, 'linkTrip').mockResolvedValue(response);
    const savedPlace = vi.spyOn(placeActivitiesApi, 'savedPlace').mockResolvedValue(response);
    const savedCandidates = vi.spyOn(placeActivitiesApi, 'savedCandidates').mockResolvedValue({ candidates: [] });
    const linkSaved = vi.spyOn(placeActivitiesApi, 'linkSaved').mockResolvedValue(response);
    const entry = vi.spyOn(placeActivitiesApi, 'libraryEntry').mockResolvedValue({ activities: [], sources: [] });
    expect(await placeActivitiesRepo.tripPlace(4, 7, signal)).toBe(response);
    expect(await placeActivitiesRepo.tripCandidates(4, 7, signal)).toEqual({ candidates: [] });
    expect(await placeActivitiesRepo.linkTrip(4, 7, { reservation_id: 9 })).toBe(response);
    expect(await placeActivitiesRepo.savedPlace(8, signal)).toBe(response);
    expect(await placeActivitiesRepo.savedCandidates(8, signal)).toEqual({ candidates: [] });
    expect(await placeActivitiesRepo.linkSaved(8, 5)).toBe(response);
    expect(await placeActivitiesRepo.libraryEntry('list', 8, signal)).toEqual({ activities: [], sources: [] });
    expect(tripPlace).toHaveBeenCalledWith(4, 7, signal);
    expect(tripCandidates).toHaveBeenCalledWith(4, 7, signal);
    expect(linkTrip).toHaveBeenCalledWith(4, 7, { reservation_id: 9 });
    expect(savedPlace).toHaveBeenCalledWith(8, signal);
    expect(savedCandidates).toHaveBeenCalledWith(8, signal);
    expect(linkSaved).toHaveBeenCalledWith(8, 5);
    expect(entry).toHaveBeenCalledWith('list', 8, signal);
  });

  it('FE-REPO-PLACE-ACTIVITIES-003: unlinks through the route the source and target name', async () => {
    const booking = vi.spyOn(placeActivitiesApi, 'unlinkTripBooking').mockResolvedValue(response);
    const tour = vi.spyOn(placeActivitiesApi, 'unlinkTripTour').mockResolvedValue(response);
    const kept = vi.spyOn(placeActivitiesApi, 'unlinkSaved').mockResolvedValue(response);
    await placeActivitiesRepo.unlink({
      source: tripSource,
      target: { kind: 'reservation', trip_id: 4, reservation_id: 9 },
    });
    await placeActivitiesRepo.unlink({ source: tripSource, target: { kind: 'tour', trip_id: 4, tour_id: 11 } });
    await placeActivitiesRepo.unlink({
      source: listSource,
      target: { kind: 'collection_tour', collection_id: 2, collection_tour_id: 5 },
    });
    expect(booking).toHaveBeenCalledWith(4, 7, 9);
    expect(tour).toHaveBeenCalledWith(4, 7, 11);
    expect(kept).toHaveBeenCalledWith(8, 5);
    await expect(
      placeActivitiesRepo.unlink({
        source: listSource,
        target: { kind: 'tour', trip_id: 4, tour_id: 11 },
      })
    ).rejects.toThrow('A saved place only links kept tours');
    await expect(
      placeActivitiesRepo.unlink({
        source: tripSource,
        target: { kind: 'collection_tour', collection_id: 2, collection_tour_id: 5 },
      })
    ).rejects.toThrow('A trip place only links bookings and tours of its trip');
  });
});
