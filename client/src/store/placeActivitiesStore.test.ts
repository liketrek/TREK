// FE-STORE-PLACEACTIVITIES-001 to FE-STORE-PLACEACTIVITIES-004: the bookings and tours of a
// place, read per account, linked and unlinked, and read again on a push.
import { waitFor } from '@testing-library/react';
import type { PlaceActivity, PlaceLibraryActivitySource } from '@trek/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildUser } from '../../tests/helpers/factories';
import { resetAllStores, seedStore } from '../../tests/helpers/store';
import { addListener } from '../api/websocket';
import { placeActivitiesRepo } from '../repo/placeActivitiesRepo';
import { useAuthStore } from './authStore';
import {
  placeActivitiesEntry,
  usePlaceActivitiesStore,
  watchPlaceActivities,
  type PlaceActivitiesEntry,
  type PlaceActivitiesTarget,
} from './placeActivitiesStore';

const booking: PlaceActivity = {
  key: 'reservation:9',
  type: 'booking',
  origin: { kind: 'trip', trip_id: 4, trip_title: 'Rome' },
  target: { kind: 'reservation', trip_id: 4, reservation_id: 9 },
  source: { kind: 'trip', trip_id: 4, place_id: 7 },
  title: 'Guided tour',
  booking_type: 'tour',
  booking_status: 'confirmed',
  tour_type: null,
  starts_at: null,
  ends_at: null,
  date: null,
  day_number: null,
  explicit: true,
  implicit_via: null,
  can_unlink: true,
};
const kept: PlaceActivity = {
  ...booking,
  key: 'collection_tour:5',
  type: 'tour',
  origin: { kind: 'list', collection_id: 2, collection_name: 'Hikes' },
  target: { kind: 'collection_tour', collection_id: 2, collection_tour_id: 5 },
  source: { kind: 'list', collection_id: 2, collection_place_id: 8 },
};
const tripOrigin: PlaceLibraryActivitySource = {
  source: { kind: 'trip', trip_id: 4, place_id: 7 },
  origin: { kind: 'trip', trip_id: 4, trip_title: 'Rome' },
  can_link: true,
};
const trip = { kind: 'trip', tripId: 4, placeId: 7 } as const;
const saved = { kind: 'list', collectionPlaceId: 8 } as const;
const entryTarget = { kind: 'entry', entryKind: 'trip', id: 7 } as const;
const entry = (target: PlaceActivitiesTarget): PlaceActivitiesEntry | undefined =>
  placeActivitiesEntry(usePlaceActivitiesStore.getState(), target);

beforeEach(() => {
  resetAllStores();
  vi.restoreAllMocks();
  vi.mocked(addListener).mockClear();
  usePlaceActivitiesStore.setState({ entries: {} });
  seedStore(useAuthStore, { user: buildUser({ id: 1 }), isAuthenticated: true });
});

describe('placeActivitiesStore', () => {
  it('FE-STORE-PLACEACTIVITIES-001: reads a trip place, a saved place and an entry for the signed-in account', async () => {
    vi.spyOn(placeActivitiesRepo, 'tripPlace').mockResolvedValue({ activities: [booking], can_link: true });
    vi.spyOn(placeActivitiesRepo, 'savedPlace').mockResolvedValue({ activities: [kept], can_link: false });
    vi.spyOn(placeActivitiesRepo, 'libraryEntry').mockResolvedValue({ activities: [booking], sources: [tripOrigin] });
    const store = usePlaceActivitiesStore.getState();
    await store.load(trip);
    await store.load(saved);
    await store.load(entryTarget);
    expect(entry(trip)).toEqual({ activities: [booking], canLink: true, sources: [] });
    expect(entry(saved)).toEqual({ activities: [kept], canLink: false, sources: [] });
    expect(entry(entryTarget)).toEqual({ activities: [booking], canLink: true, sources: [tripOrigin] });
    seedStore(useAuthStore, { user: buildUser({ id: 2 }) });
    expect(entry(trip)).toBeUndefined();
  });

  it('FE-STORE-PLACEACTIVITIES-002: links and unlinks, reading held entries of All places with that origin again', async () => {
    vi.spyOn(placeActivitiesRepo, 'libraryEntry').mockResolvedValue({ activities: [], sources: [tripOrigin] });
    await usePlaceActivitiesStore.getState().load(entryTarget);
    const linkTrip = vi
      .spyOn(placeActivitiesRepo, 'linkTrip')
      .mockResolvedValue({ activities: [booking], can_link: true });
    const again = vi
      .spyOn(placeActivitiesRepo, 'libraryEntry')
      .mockResolvedValue({ activities: [booking], sources: [tripOrigin] });
    await usePlaceActivitiesStore.getState().linkTrip(4, 7, { reservation_id: 9 });
    expect(linkTrip).toHaveBeenCalledWith(4, 7, { reservation_id: 9 });
    expect(entry(trip)?.activities).toEqual([booking]);
    expect(again).toHaveBeenCalledWith('trip', 7);
    expect(entry(entryTarget)?.activities).toEqual([booking]);

    vi.spyOn(placeActivitiesRepo, 'unlink').mockResolvedValue({ activities: [], can_link: true });
    await usePlaceActivitiesStore.getState().unlink(booking);
    expect(entry(trip)?.activities).toEqual([]);

    vi.spyOn(placeActivitiesRepo, 'linkSaved').mockResolvedValue({ activities: [kept], can_link: true });
    await usePlaceActivitiesStore.getState().linkSaved(8, 5);
    expect(entry(saved)?.activities).toEqual([kept]);
  });

  it('FE-STORE-PLACEACTIVITIES-003: a trip push reads the held place and the entries it is an origin of', async () => {
    usePlaceActivitiesStore.setState({
      entries: {
        '1:trip:4:7': { activities: [], canLink: true, sources: [] },
        '1:trip:4:99': { activities: [], canLink: true, sources: [] },
        '1:entry:trip:7': { activities: [], canLink: true, sources: [tripOrigin] },
        '2:trip:4:7': { activities: [], canLink: true, sources: [] },
      },
    });
    const tripPlace = vi
      .spyOn(placeActivitiesRepo, 'tripPlace')
      .mockResolvedValue({ activities: [booking], can_link: true });
    const library = vi
      .spyOn(placeActivitiesRepo, 'libraryEntry')
      .mockResolvedValue({ activities: [booking], sources: [tripOrigin] });
    const stop = watchPlaceActivities();
    const listener = vi.mocked(addListener).mock.calls[0][0] as (event: Record<string, unknown>) => void;
    listener({ type: 'placeActivities:changed', placeId: 'x' });
    listener({ type: 'tripAddons:changed', placeId: 7 });
    expect(tripPlace).not.toHaveBeenCalled();
    listener({ type: 'placeActivities:changed', tripId: 4, placeId: 7 });
    await waitFor(() => expect(entry(trip)?.activities).toEqual([booking]));
    await waitFor(() => expect(entry(entryTarget)?.activities).toEqual([booking]));
    expect(tripPlace).toHaveBeenCalledTimes(1);
    expect(library).toHaveBeenCalledTimes(1);
    stop();
  });

  it('FE-STORE-PLACEACTIVITIES-004: a list push reads its saved places and the ones not known yet, a failure keeps the last answer', async () => {
    usePlaceActivitiesStore.setState({
      entries: {
        '1:list:8': { activities: [kept], canLink: true, sources: [] },
        '1:list:12': { activities: [], canLink: true, sources: [] },
        '1:list:13': {
          activities: [{ ...kept, source: { kind: 'list', collection_id: 3, collection_place_id: 13 } }],
          canLink: true,
          sources: [],
        },
      },
    });
    const savedPlace = vi.spyOn(placeActivitiesRepo, 'savedPlace').mockRejectedValue(new Error('offline'));
    const stop = watchPlaceActivities();
    const listener = vi.mocked(addListener).mock.calls[0][0] as (event: Record<string, unknown>) => void;
    listener({ type: 'collections:updated', collectionId: 2 });
    await waitFor(() => expect(savedPlace).toHaveBeenCalledTimes(2));
    expect(savedPlace).toHaveBeenCalledWith(8);
    expect(savedPlace).toHaveBeenCalledWith(12);
    expect(entry(saved)?.activities).toEqual([kept]);
    stop();
  });
});
