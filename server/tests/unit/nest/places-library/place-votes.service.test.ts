/**
 * PlaceVotesService over stand-ins for its collaborators: which copies a vote
 * lands on (the person's reach, the token's kinds, the Collections addon),
 * that a sibling copy whose check refuses is skipped while any other failure
 * fails the vote, how the changes go out after the commit (each trip place
 * and each list once, the caller's socket skipped on the copy voted on only),
 * the vote by entry key and the carry-over's inserts. The SQL behind it and
 * the whole path run in tests/e2e/place-votes.e2e.test.ts.
 */
import { PlacesLibraryDetailsRepository } from '../../../../src/db/repositories/PlacesLibraryDetails.repository';
import { AddonsService } from '../../../../src/nest/addons/addons.service';
import { CollectionsService } from '../../../../src/nest/collections/collections.service';
import { notFound } from '../../../../src/nest/common/domain-error';
import { JoinListeners } from '../../../../src/nest/common/join-listeners';
import { UnitOfWork } from '../../../../src/nest/database/unit-of-work';
import { PlaceVotesService, type VoteEvents } from '../../../../src/nest/places-library/place-votes.service';
import { PlacesLibraryService } from '../../../../src/nest/places-library/places-library.service';
import { PlacesService } from '../../../../src/nest/places/places.service';
import { TripMembershipService } from '../../../../src/nest/trip-membership/trip-membership.service';
import { Test } from '@nestjs/testing';

import { describe, expect, it, vi } from 'vitest';

const ME = 7;

interface Copies {
  trips?: { id: number; trip_id: number }[];
  saved?: { id: number; collection_id: number }[];
}

/** The service with the library answering `copies` as the one entry of every place, and the lists of the saved places. */
async function build(copies: Copies, options: { addonOn?: boolean; uses?: unknown[]; votes?: unknown[] } = {}) {
  const listOf = new Map((copies.saved ?? []).map((row) => [row.id, row.collection_id]));
  const entry = { anchor: 1, identity: null, trips: copies.trips ?? [], saved: copies.saved ?? [], linked: new Set() };
  const library = {
    reach: vi.fn(async () => ({ userId: ME })),
    anchorOfUse: vi.fn(async (): Promise<number | null> => 1),
    rows: vi.fn(async (): Promise<unknown[]> => [entry]),
    usesOf: vi.fn(async () => options.uses ?? []),
    ratingsOf: vi.fn(async () => [{ average: 4, count: 1, mine: 4 }]),
  };
  const places = {
    rate: vi.fn(async (tripId: string, placeId: string) => ({ id: Number(placeId), trip_id: Number(tripId) })),
    carryRating: vi.fn(async () => true),
    get: vi.fn(async (tripId: string, placeId: string) => ({ id: Number(placeId), trip_id: Number(tripId) })),
    broadcast: vi.fn(),
  };
  const collections = {
    writeRating: vi.fn(async (_userId: number, placeId: number) => listOf.get(placeId) ?? 0),
    getPlaceById: vi.fn(async (placeId: number) => ({ id: placeId })),
    notifyCollectionUsers: vi.fn(async () => undefined),
    joins: new JoinListeners(),
  };
  const membership = { joins: new JoinListeners() };
  const uow = { transactional: vi.fn(async <T>(fn: () => Promise<T>) => fn()) };
  const repo = { votesOfUser: vi.fn(async () => options.votes ?? []), voterIds: vi.fn(async () => [1, 2]) };
  const addons = { isAddonEnabled: vi.fn(async () => options.addonOn ?? true) };
  const moduleRef = await Test.createTestingModule({
    providers: [
      PlaceVotesService,
      { provide: PlacesLibraryService, useValue: library },
      { provide: CollectionsService, useValue: collections },
      { provide: PlacesService, useValue: places },
      { provide: UnitOfWork, useValue: uow },
      { provide: PlacesLibraryDetailsRepository, useValue: repo },
      { provide: AddonsService, useValue: addons },
      { provide: TripMembershipService, useValue: membership },
    ],
  }).compile();
  return { votes: moduleRef.get(PlaceVotesService), library, places, collections, uow, repo, addons, membership };
}

function events(extra: Partial<VoteEvents> = {}): VoteEvents & { trip: ReturnType<typeof vi.fn> } {
  return { trip: vi.fn(), socketId: 's1', ...extra } as VoteEvents & { trip: ReturnType<typeof vi.fn> };
}

describe('PlaceVotesService: a vote on one copy', () => {
  it('lands on every other copy and announces each trip place and each list once', async () => {
    const t = await build({
      trips: [
        { id: 3, trip_id: 9 },
        { id: 4, trip_id: 10 },
      ],
      saved: [
        { id: 20, collection_id: 5 },
        { id: 21, collection_id: 5 },
      ],
    });
    const ev = events();
    const place = await t.votes.voteOnTripPlace(ME, '9', '3', 4, ev);
    expect(place).toMatchObject({ id: 3 });
    expect(t.places.rate.mock.calls).toEqual([
      ['9', '3', ME, 4],
      ['10', '4', ME, 4],
    ]);
    expect(t.collections.writeRating.mock.calls.map((call) => call[1])).toEqual([20, 21]);
    expect(t.uow.transactional).toHaveBeenCalledTimes(1);
    // The copy voted on keeps the socket rule, the others reach the caller's other views.
    expect(ev.trip.mock.calls.map((call) => [call[0], call[2]])).toEqual([
      [9, true],
      [10, false],
    ]);
    // Two saved copies in one list: the list hears of it once, its socket not skipped.
    expect(t.collections.notifyCollectionUsers.mock.calls).toEqual([[5, undefined]]);
  });

  it('skips the caller socket only on the list voted on, even when a sibling sits in the same list', async () => {
    const t = await build({
      saved: [
        { id: 20, collection_id: 5 },
        { id: 21, collection_id: 5 },
        { id: 22, collection_id: 6 },
      ],
    });
    expect(await t.votes.voteOnSavedPlace(ME, 20, 2, events())).toEqual({ id: 20 });
    expect(t.collections.writeRating.mock.calls.map((call) => call[1])).toEqual([20, 21, 22]);
    expect(t.collections.notifyCollectionUsers.mock.calls).toEqual([
      [5, 's1'],
      [6, undefined],
    ]);
  });

  it('answers null and writes nothing more when the trip holds no such place', async () => {
    const t = await build({ saved: [{ id: 20, collection_id: 5 }] });
    t.places.rate.mockResolvedValueOnce(null as never);
    expect(await t.votes.voteOnTripPlace(ME, '9', '99', 4, events())).toBeNull();
    expect(t.collections.writeRating).not.toHaveBeenCalled();
  });

  it('reaches only the kinds the token may write, and no list while the Collections addon is off', async () => {
    const copies = { trips: [{ id: 3, trip_id: 9 }], saved: [{ id: 20, collection_id: 5 }] };
    const scoped = await build(copies);
    await scoped.votes.voteOnTripPlace(ME, '9', '3', 4, events({ reach: { trips: true, lists: false } }));
    expect(scoped.collections.writeRating).not.toHaveBeenCalled();

    const listOnly = await build(copies);
    await listOnly.votes.voteOnSavedPlace(ME, 20, 4, events({ reach: { trips: false, lists: true } }));
    expect(listOnly.places.rate).not.toHaveBeenCalled();
    expect(listOnly.collections.writeRating).toHaveBeenCalledTimes(1);

    const off = await build(copies, { addonOn: false });
    await off.votes.voteOnTripPlace(ME, '9', '3', 4, events());
    expect(off.collections.writeRating).not.toHaveBeenCalled();
    expect(off.collections.notifyCollectionUsers).not.toHaveBeenCalled();
  });

  it('skips a sibling copy whose check refuses, and fails the vote on any other error', async () => {
    const copies = {
      trips: [{ id: 3, trip_id: 9 }],
      saved: [
        { id: 20, collection_id: 5 },
        { id: 21, collection_id: 6 },
      ],
    };
    const t = await build(copies);
    t.collections.writeRating.mockRejectedValueOnce(notFound('Collection not found'));
    await t.votes.voteOnTripPlace(ME, '9', '3', 4, events());
    expect(t.collections.writeRating).toHaveBeenCalledTimes(2);
    expect(t.collections.notifyCollectionUsers.mock.calls).toEqual([[6, undefined]]);

    const broken = await build(copies);
    broken.collections.writeRating.mockRejectedValueOnce(new Error('disk full'));
    await expect(broken.votes.voteOnTripPlace(ME, '9', '3', 4, events())).rejects.toThrow('disk full');
    expect(broken.collections.notifyCollectionUsers).not.toHaveBeenCalled();
  });

  it('has no other copy outside All places', async () => {
    const t = await build({ saved: [{ id: 20, collection_id: 5 }] });
    t.library.anchorOfUse.mockResolvedValueOnce(null);
    expect(await t.votes.otherCopies(ME, 'trip', 3, events())).toEqual({ trips: [], lists: [] });
    t.library.rows.mockResolvedValueOnce([]);
    expect(await t.votes.otherCopies(ME, 'trip', 3, events())).toEqual({ trips: [], lists: [] });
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

describe('PlaceVotesService: the carry-over', () => {
  const uses = [
    { anchor_key: 1, from_list: 0, use_id: 3, linked: false },
    { anchor_key: 1, from_list: 1, use_id: 20, linked: false },
    { anchor_key: 1, from_list: 1, use_id: 21, linked: false },
  ];

  it('inserts the last vote where a copy has none, with the time it was changed, and skips a refused copy', async () => {
    const t = await build(
      {
        trips: [{ id: 3, trip_id: 9 }],
        saved: [
          { id: 20, collection_id: 5 },
          { id: 21, collection_id: 6 },
        ],
      },
      { uses, votes: [{ from_list: 1, use_id: 20, rating: 5, changed_at: '2026-02-01 10:00:00', id: 1 }] },
    );
    t.collections.writeRating.mockRejectedValueOnce(notFound('Collection not found'));
    expect(await t.votes.carryOver(ME)).toBe(1);
    expect(t.places.carryRating).toHaveBeenCalledWith(9, 3, ME, 5, '2026-02-01 10:00:00');
    // Only ever as an insert that leaves a vote already there alone, never through the overwriting vote path.
    expect(t.collections.writeRating.mock.calls).toEqual([[ME, 21, 5, { at: '2026-02-01 10:00:00' }]]);
    expect(t.places.rate).not.toHaveBeenCalled();
    expect(t.collections.notifyCollectionUsers).not.toHaveBeenCalled();
  });

  it('counts no trip copy the rows no longer hold, and nothing at all without a gap', async () => {
    const t = await build(
      { trips: [], saved: [{ id: 20, collection_id: 5 }] },
      { uses: uses.slice(0, 2), votes: [{ from_list: 1, use_id: 20, rating: 2, changed_at: null, id: 1 }] },
    );
    expect(await t.votes.carryOver(ME)).toBe(0);
    expect(t.places.carryRating).not.toHaveBeenCalled();

    const none = await build({}, { uses, votes: [] });
    expect(await none.votes.carryOver(ME)).toBe(0);
    expect(none.library.rows).not.toHaveBeenCalled();
  });

  it('pages the voters through the repository', async () => {
    const t = await build({});
    expect(await t.votes.voters(0, 100)).toEqual([1, 2]);
    expect(t.repo.voterIds).toHaveBeenCalledWith(0, 100);
  });
});

describe('PlaceVotesService: somebody joins a list or a trip', () => {
  const uses = [
    { anchor_key: 1, from_list: 0, use_id: 3, linked: false },
    { anchor_key: 1, from_list: 0, use_id: 4, linked: false },
    { anchor_key: 1, from_list: 1, use_id: 20, linked: false },
    { anchor_key: 1, from_list: 1, use_id: 21, linked: false },
  ];
  const copies = {
    trips: [
      { id: 3, trip_id: 9 },
      { id: 4, trip_id: 10 },
    ],
    saved: [
      { id: 20, collection_id: 5 },
      { id: 21, collection_id: 6 },
    ],
  };
  const votes = [{ from_list: 1, use_id: 20, rating: 4, changed_at: '2026-03-01 08:00:00', id: 1 }];

  it('carries their last vote onto the joined trip only and tells its room of each place', async () => {
    const t = await build(copies, { uses, votes });
    t.votes.onModuleInit();
    await t.membership.joins.joined(9, ME);
    expect(t.places.carryRating.mock.calls).toEqual([[9, 3, ME, 4, '2026-03-01 08:00:00']]);
    expect(t.collections.writeRating).not.toHaveBeenCalled();
    expect(t.places.broadcast).toHaveBeenCalledWith('9', 'place:updated', { place: { id: 3, trip_id: 9 } }, undefined);
    expect(t.places.rate).not.toHaveBeenCalled();
  });

  it('carries onto the joined list only, as an insert, and leaves the announcement to the join', async () => {
    const t = await build(copies, { uses, votes: [{ ...votes[0], from_list: 0, use_id: 4 }] });
    t.votes.onModuleInit();
    await t.collections.joins.joined(6, ME);
    expect(t.collections.writeRating.mock.calls).toEqual([[ME, 21, 4, { at: '2026-03-01 08:00:00' }]]);
    expect(t.places.carryRating).not.toHaveBeenCalled();
    expect(t.places.broadcast).not.toHaveBeenCalled();
    expect(t.collections.notifyCollectionUsers).not.toHaveBeenCalled();
  });

  it('adds nothing without a vote, and a failure never fails the join', async () => {
    const none = await build(copies, { uses, votes: [] });
    none.votes.onModuleInit();
    await none.membership.joins.joined(9, ME);
    expect(none.places.carryRating).not.toHaveBeenCalled();

    const broken = await build(copies, { uses, votes });
    broken.votes.onModuleInit();
    broken.places.carryRating.mockRejectedValueOnce(new Error('disk full'));
    await expect(broken.membership.joins.joined(9, ME)).resolves.toBeUndefined();
    expect(broken.places.broadcast).not.toHaveBeenCalled();
  });
});
