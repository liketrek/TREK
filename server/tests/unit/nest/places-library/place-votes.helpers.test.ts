import type {
  LibraryCollectionPlaceRow,
  LibraryTripPlaceRow,
  LibraryUseRow,
} from '../../../../src/db/repositories/PlacesLibrary.repository';
import type { LibraryOwnVoteRow } from '../../../../src/db/repositories/PlacesLibraryDetails.repository';
import { votesToCarry, voteTargetsOf } from '../../../../src/nest/places-library/place-votes.helpers';
import { castAfter, unifiedRatingOf, type EntryRows } from '../../../../src/nest/places-library/places-library.helpers';

import { describe, expect, it } from 'vitest';

const use = (anchor: number, fromList: number, id: number): LibraryUseRow => ({
  anchor_key: anchor,
  from_list: fromList,
  use_id: id,
  linked: false,
});
const vote = (fromList: number, id: number, rating: number, at: string | null, rowId: number): LibraryOwnVoteRow => ({
  from_list: fromList,
  use_id: id,
  rating,
  changed_at: at,
  id: rowId,
});

describe('castAfter', () => {
  it('orders by the time last changed, then by the row', () => {
    expect(castAfter({ changed_at: '2026-02-01 00:00:00', id: 1 }, { changed_at: '2026-01-01 00:00:00', id: 9 })).toBe(
      true,
    );
    expect(castAfter({ changed_at: '2026-01-01 00:00:00', id: 2 }, { changed_at: '2026-01-01 00:00:00', id: 1 })).toBe(
      true,
    );
    expect(castAfter({ changed_at: null, id: 5 }, { changed_at: '2026-01-01 00:00:00', id: 1 })).toBe(false);
    expect(castAfter({}, {})).toBe(false);
  });
});

describe('unifiedRatingOf', () => {
  it('counts each person once with the vote they cast last, and the reader as mine', () => {
    const rating = unifiedRatingOf(
      [
        { target_id: 1, user_id: 7, rating: 5, changed_at: '2026-01-01 10:00:00', id: 1, username: 'me' },
        { target_id: 2, user_id: 7, rating: 1, changed_at: '2026-03-01 10:00:00', id: 1, username: 'me' },
        {
          target_id: 1,
          user_id: 8,
          rating: 4,
          changed_at: '2026-01-01 10:00:00',
          id: 2,
          username: 'ana',
          avatar: 'a.png',
        },
      ],
      7,
    );
    // The votes name each person once, with the vote that counts, in the order they were cast.
    expect(rating).toEqual({
      average: 2.5,
      count: 2,
      mine: 1,
      votes: [
        { user_id: 8, username: 'ana', avatar_url: '/uploads/avatars/a.png', rating: 4 },
        { user_id: 7, username: 'me', avatar_url: null, rating: 1 },
      ],
    });
  });

  it('answers no votes as an empty rating', () => {
    expect(unifiedRatingOf([], 7)).toEqual({ average: null, count: 0, mine: null, votes: [] });
  });
});

describe('voteTargetsOf', () => {
  const rows = {
    anchor: 5,
    identity: null,
    trips: [{ id: 10, trip_id: 1 } as LibraryTripPlaceRow, { id: 11, trip_id: 2 } as LibraryTripPlaceRow],
    saved: [{ id: 20, collection_id: 3 } as LibraryCollectionPlaceRow],
    linked: new Set<string>(),
  } satisfies EntryRows;

  it('names every copy of the entry, but the one voted on', () => {
    expect(voteTargetsOf(rows, { fromList: 0, id: 10 })).toEqual({
      trips: [{ tripId: 2, placeId: 11 }],
      lists: [{ placeId: 20 }],
    });
    expect(voteTargetsOf(rows, { fromList: 1, id: 20 }).lists).toEqual([]);
    expect(voteTargetsOf(rows, null).trips).toHaveLength(2);
  });

  it('keeps a saved place whose id a trip place shares', () => {
    expect(
      voteTargetsOf(
        { ...rows, saved: [{ id: 10, collection_id: 3 } as LibraryCollectionPlaceRow] },
        { fromList: 0, id: 10 },
      ).lists,
    ).toEqual([{ placeId: 10 }]);
  });
});

describe('votesToCarry', () => {
  const uses = [use(1, 0, 10), use(1, 1, 20), use(1, 1, 21), use(2, 0, 30), use(3, 0, 40), use(3, 1, 41)];

  it("carries the person's last vote onto each copy without one", () => {
    const votes = [vote(0, 10, 2, '2026-01-01 00:00:00', 1), vote(1, 20, 5, '2026-02-01 00:00:00', 1)];
    expect(votesToCarry(uses, votes)).toEqual([
      { fromList: 1, useId: 21, rating: 5, changedAt: '2026-02-01 00:00:00' },
    ]);
  });

  it('leaves a place alone with one copy, with no vote, or with a vote on every copy', () => {
    expect(votesToCarry(uses, [vote(0, 30, 4, null, 1)])).toEqual([]);
    expect(votesToCarry(uses, [])).toEqual([]);
    expect(votesToCarry(uses, [vote(0, 40, 1, null, 1), vote(1, 41, 5, null, 2)])).toEqual([]);
  });

  it('adds nothing a second time: run over what it added, it finds no gap', () => {
    const votes = [vote(0, 40, 3, null, 1)];
    const first = votesToCarry(uses, votes);
    expect(first).toEqual([{ fromList: 1, useId: 41, rating: 3, changedAt: null }]);
    const after = [
      ...votes,
      ...first.map((carried, index) => vote(carried.fromList, carried.useId, carried.rating, null, 9 + index)),
    ];
    expect(votesToCarry(uses, after)).toEqual([]);
  });
});
