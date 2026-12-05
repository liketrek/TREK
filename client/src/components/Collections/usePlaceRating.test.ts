// FE-COMP-PLACERATING-001 to FE-COMP-PLACERATING-004: the votes on a place of All places,
// for the desktop dialog and the phone sheet.
import { act, renderHook } from '@testing-library/react';
import type { PlacesLibraryDetailResponse } from '@trek/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { libraryDetail, libraryEntry, tripOrigin } from '../../../tests/helpers/placesLibrary';
import { placesLibraryRepo } from '../../repo/placesLibraryRepo';
import { usePlaceRating, voteOfEntry } from './usePlaceRating';

const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock('../shared/Toast', () => ({ useToast: () => toast }));

const t = (k: string) => k;

function rated(): PlacesLibraryDetailResponse {
  const entry = libraryEntry({
    origins: [tripOrigin()],
    rating: {
      average: 4,
      count: 2,
      mine: 5,
      votes: [
        { user_id: 1, username: 'me', avatar_url: '/uploads/avatars/me.png', rating: 5 },
        { user_id: 2, username: 'ana', avatar_url: null, rating: 3 },
      ],
    },
  });
  return libraryDetail(entry, []);
}

describe('usePlaceRating', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('FE-COMP-PLACERATING-001: hands the voters to the shared rating row', () => {
    const { result } = renderHook(() => usePlaceRating({ data: rated(), onChanged: vi.fn(), t }));
    expect(result.current.rating?.average).toBe(4);
    expect(result.current.votes).toEqual([
      { user_id: 1, username: 'me', avatar: 'me.png', rating: 5 },
      { user_id: 2, username: 'ana', avatar: null, rating: 3 },
    ]);
  });

  it('FE-COMP-PLACERATING-002: keeps a picture from SSO as the URL it is', () => {
    expect(
      voteOfEntry({ user_id: 3, username: 'sso', avatar_url: 'https://idp.example/p.png', rating: 1 }).avatar
    ).toBe('https://idp.example/p.png');
  });

  it('FE-COMP-PLACERATING-003: votes through the repository by the entry key and reloads', async () => {
    const rate = vi.spyOn(placesLibraryRepo, 'rateEntry').mockResolvedValue({
      key: 'trip:1',
      rating: { average: 2, count: 1, mine: 2, votes: [] },
    });
    const onChanged = vi.fn();
    const data = rated();
    const { result } = renderHook(() => usePlaceRating({ data, onChanged, t }));
    await act(() => result.current.rate(2));
    expect(rate).toHaveBeenCalledWith(data.entry.key, 2);
    expect(onChanged).toHaveBeenCalled();
  });

  it('FE-COMP-PLACERATING-004: says what failed and has no rating without an entry', async () => {
    vi.spyOn(placesLibraryRepo, 'rateEntry').mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => usePlaceRating({ data: rated(), onChanged: vi.fn(), t }));
    await act(() => result.current.rate(null));
    expect(toast.error).toHaveBeenCalled();
    const empty = renderHook(() => usePlaceRating({ data: null, onChanged: vi.fn(), t }));
    expect(empty.result.current.rating).toBeNull();
    expect(empty.result.current.votes).toEqual([]);
  });
});
