// FE-COMP-PLACEVISITS-001 to FE-COMP-PLACEVISITS-007: a place's visits, read through its first origin.
import { renderHook, waitFor } from '@testing-library/react';
import type { PlaceVisitsForPlaceResponse } from '@trek/shared';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import { libraryEntry, listOrigin, tripOrigin } from '../../../tests/helpers/placesLibrary';
import { placeVisitsRepo } from '../../repo/placeVisitsRepo';
import { tripPlaceEntry, usePlaceVisits } from './usePlaceVisits';

const VISITS: PlaceVisitsForPlaceResponse = {
  visits: [
    {
      visited_on: '2026-07-02',
      visited_time: '10:00',
      trip: { id: 5, title: 'Rome 2026' },
      place_id: 42,
      day_id: 3,
      day_number: 2,
      name: 'Colosseum',
      participants: [],
    },
  ],
  visit_count: 1,
  last_visit: '2026-07-02',
};

let forPlace: MockInstance<typeof placeVisitsRepo.forPlace>;

beforeEach(() => {
  forPlace = vi.spyOn(placeVisitsRepo, 'forPlace').mockResolvedValue(VISITS);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('tripPlaceEntry', () => {
  it('FE-COMP-PLACEVISITS-001: a trip place becomes a one-origin entry keyed by the trip place', () => {
    const entry = tripPlaceEntry(
      { id: 5, title: 'Rome 2026', start_date: '2026-07-01', end_date: '2026-07-05' },
      { id: 42, name: 'Colosseum', address: 'Piazza', lat: 41.9, lng: 12.5 }
    );
    expect(entry).toMatchObject({ key: 'trip:42', name: 'Colosseum', address: 'Piazza', lat: 41.9, lng: 12.5 });
    expect(entry.origins).toEqual([
      {
        kind: 'trip',
        trip_id: 5,
        trip_title: 'Rome 2026',
        trip_start: '2026-07-01',
        trip_end: '2026-07-05',
        place_id: 42,
        can_edit: true,
        read_only: false,
      },
    ]);
  });

  it('FE-COMP-PLACEVISITS-002: missing place facts and trip dates turn into nulls', () => {
    const entry = tripPlaceEntry({ id: 5, title: 'Rome' }, { id: 42, name: 'Colosseum' });
    expect(entry).toMatchObject({ address: null, lat: null, lng: null, category: null, image_url: null });
    expect(entry.origins[0]).toMatchObject({ trip_start: null, trip_end: null });
  });
});

describe('usePlaceVisits', () => {
  it('FE-COMP-PLACEVISITS-003: without an entry nothing is read and nothing loads', () => {
    const { result } = renderHook(() => usePlaceVisits({ entry: null }));
    expect(result.current).toEqual({ visits: [], count: 0, lastVisit: null, loading: false });
    expect(forPlace).not.toHaveBeenCalled();
  });

  it('FE-COMP-PLACEVISITS-004: reads a trip origin by its trip place and hands back the visits', async () => {
    const { result } = renderHook(() => usePlaceVisits({ entry: libraryEntry() }));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(forPlace).toHaveBeenCalledWith('trip', 42, expect.any(AbortSignal));
    expect(result.current.visits).toEqual(VISITS.visits);
    expect(result.current.count).toBe(1);
    expect(result.current.lastVisit).toBe('2026-07-02');
  });

  it('FE-COMP-PLACEVISITS-005: reads a list origin by its saved place', async () => {
    const entry = libraryEntry({ key: 'list:900', origins: [listOrigin()] });
    const { result } = renderHook(() => usePlaceVisits({ entry }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(forPlace).toHaveBeenCalledWith('list', 900, expect.any(AbortSignal));
  });

  it('FE-COMP-PLACEVISITS-006: a failed read shows no visits rather than loading forever', async () => {
    forPlace.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => usePlaceVisits({ entry: libraryEntry() }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current).toEqual({ visits: [], count: 0, lastVisit: null, loading: false });
  });

  it('FE-COMP-PLACEVISITS-007: another entry does not show the last one visits and aborts the old read', async () => {
    const { result, rerender } = renderHook(({ entry }) => usePlaceVisits({ entry }), {
      initialProps: { entry: libraryEntry() },
    });
    await waitFor(() => expect(result.current.count).toBe(1));
    const firstSignal = forPlace.mock.calls[0][2] as AbortSignal;
    let resolveSecond: (r: PlaceVisitsForPlaceResponse) => void = () => undefined;
    forPlace.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSecond = resolve;
      })
    );
    rerender({ entry: libraryEntry({ key: 'trip:7', origins: [tripOrigin({ place_id: 7 })] }) });
    expect(firstSignal.aborted).toBe(true);
    expect(result.current).toEqual({ visits: [], count: 0, lastVisit: null, loading: true });
    resolveSecond({ visits: [], visit_count: 3, last_visit: '2025-01-01' });
    await waitFor(() => expect(result.current.count).toBe(3));
    expect(forPlace).toHaveBeenLastCalledWith('trip', 7, expect.any(AbortSignal));
  });
});
