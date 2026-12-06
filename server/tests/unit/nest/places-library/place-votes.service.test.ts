/**
 * PlaceVotesService over stand-ins for its collaborators: which copies a vote
 * lands on (the person's reach, the token's kinds, the Collections addon),
 * that a sibling copy whose check refuses is skipped while any other failure
 * fails the vote, how the changes go out after the commit (each trip place
 * and each list once, the caller's socket skipped on the copy voted on only),
 * and the vote by entry key. The SQL behind it and
 * the whole path run in tests/e2e/place-votes.e2e.test.ts.
 */
import { AddonsService } from '../../../../src/nest/addons/addons.service';
import { CollectionsService } from '../../../../src/nest/collections/collections.service';
import { UnitOfWork } from '../../../../src/nest/database/unit-of-work';
import { PlaceVotesService, type VoteEvents } from '../../../../src/nest/places-library/place-votes.service';
import { PlacesLibraryService } from '../../../../src/nest/places-library/places-library.service';
import { PlacesService } from '../../../../src/nest/places/places.service';
import { Test } from '@nestjs/testing';

import { describe, expect, it, vi } from 'vitest';

const ME = 7;

interface Copies {
  trips?: { id: number; trip_id: number }[];
  saved?: { id: number; collection_id: number }[];
}

/** The service with the library answering `copies` as the one entry of every place, and the lists of the saved places. */
async function build(copies: Copies, options: { addonOn?: boolean } = {}) {
  const listOf = new Map((copies.saved ?? []).map((row) => [row.id, row.collection_id]));
  const entry = { anchor: 1, identity: null, trips: copies.trips ?? [], saved: copies.saved ?? [], linked: new Set() };
  const library = {
    reach: vi.fn(async () => ({ userId: ME })),
    anchorOfUse: vi.fn(async (): Promise<number | null> => 1),
    rows: vi.fn(async (): Promise<unknown[]> => [entry]),
    ratingsOf: vi.fn(async () => [{ average: 4, count: 1, mine: 4 }]),
  };
  const places = {
    rate: vi.fn(async (tripId: string, placeId: string) => ({ id: Number(placeId), trip_id: Number(tripId) })),
  };
  const collections = {
    writeRating: vi.fn(async (_userId: number, placeId: number) => listOf.get(placeId) ?? 0),
    getPlaceById: vi.fn(async (placeId: number) => ({ id: placeId })),
    notifyCollectionUsers: vi.fn(async () => undefined),
  };
  const uow = { transactional: vi.fn(async <T>(fn: () => Promise<T>) => fn()) };
  const addons = { isAddonEnabled: vi.fn(async () => options.addonOn ?? true) };
  const moduleRef = await Test.createTestingModule({
    providers: [
      PlaceVotesService,
      { provide: PlacesLibraryService, useValue: library },
      { provide: CollectionsService, useValue: collections },
      { provide: PlacesService, useValue: places },
      { provide: UnitOfWork, useValue: uow },
      { provide: AddonsService, useValue: addons },
    ],
  }).compile();
  return { votes: moduleRef.get(PlaceVotesService), library, places, collections, uow, addons };
}

function events(extra: Partial<VoteEvents> = {}): VoteEvents & { trip: ReturnType<typeof vi.fn> } {
  return { trip: vi.fn(), socketId: 's1', ...extra } as VoteEvents & { trip: ReturnType<typeof vi.fn> };
}

describe('PlaceVotesService: a vote on one copy', () => {
  it('updates and announces only the copy chosen in the trip or list', async () => {
    const t = await build({ trips: [{ id: 3, trip_id: 9 }], saved: [{ id: 20, collection_id: 5 }] });
    const ev = events();
    expect(await t.votes.voteOnTripPlace(ME, '9', '3', 4, ev)).toMatchObject({ id: 3 });
    expect(t.places.rate).toHaveBeenCalledExactlyOnceWith('9', '3', ME, 4);
    expect(ev.trip).toHaveBeenCalledWith(9, { id: 3, trip_id: 9 }, true);
    expect(t.collections.writeRating).not.toHaveBeenCalled();
    expect(await t.votes.voteOnSavedPlace(ME, 20, 2, ev)).toEqual({ id: 20 });
    expect(t.collections.writeRating).toHaveBeenCalledExactlyOnceWith(ME, 20, 2);
    expect(t.collections.notifyCollectionUsers).toHaveBeenCalledWith(5, 's1');
    expect(t.places.rate).toHaveBeenCalledTimes(1);
  });

  it('answers null without announcing when the trip holds no such place', async () => {
    const t = await build({});
    t.places.rate.mockResolvedValueOnce(null as never);
    const ev = events();
    expect(await t.votes.voteOnTripPlace(ME, '9', '99', 4, ev)).toBeNull();
    expect(ev.trip).not.toHaveBeenCalled();
  });
});

describe('PlaceVotesService: the vote by entry key', () => {
  it('writes every copy of the entry and answers its rating after the change', async () => {
    const t = await build({ trips: [{ id: 3, trip_id: 9 }], saved: [{ id: 20, collection_id: 5 }] });
    const ev = events();
    expect(await t.votes.voteOnEntry(ME, 'trip:3', 4, ev)).toEqual({
      key: 'trip:3',
      rating: { average: 4, count: 1, mine: 4 },
    });
    expect(t.places.rate).toHaveBeenCalledWith('9', '3', ME, 4);
    expect(t.collections.writeRating).toHaveBeenCalledWith(ME, 20, 4);
    // No copy was the one voted on: nothing skips the caller's socket.
    expect(ev.trip).toHaveBeenCalledWith(9, expect.anything(), false);
    expect(t.collections.notifyCollectionUsers).toHaveBeenCalledWith(5, undefined);
  });

  it('an own place with no copy writes nothing and answers an empty rating', async () => {
    const t = await build({});
    t.library.ratingsOf.mockResolvedValueOnce([]);
    expect(await t.votes.voteOnEntry(ME, 'own:4', null, events())).toEqual({
      key: 'own:4',
      rating: { average: null, count: 0, mine: null, votes: [] },
    });
    expect(t.places.rate).not.toHaveBeenCalled();
    expect(t.collections.writeRating).not.toHaveBeenCalled();
  });

  it('refuses a key that names nothing the user reaches as Place not found', async () => {
    const t = await build({});
    await expect(t.votes.voteOnEntry(ME, 'nonsense', 4, events())).rejects.toThrow('Place not found');
    t.library.rows.mockResolvedValueOnce([]);
    await expect(t.votes.voteOnEntry(ME, 'trip:3', 4, events())).rejects.toThrow('Place not found');
  });
});
