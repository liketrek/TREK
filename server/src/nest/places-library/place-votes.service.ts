import { ADDON_IDS } from '../../addons';
import type { PlaceWithTagsRow } from '../../db/repositories/Places.repository';
import { PlacesLibraryDetailsRepository } from '../../db/repositories/PlacesLibraryDetails.repository';
import { AddonsService } from '../addons/addons.service';
import { logError } from '../audit/audit-log.logger';
import { CollectionsService } from '../collections/collections.service';
import { DomainError } from '../common/domain-error';
import { inOrder } from '../common/in-order';
import { UnitOfWork } from '../database/unit-of-work';
import { PlacesService } from '../places/places.service';
import { TripMembershipService } from '../trip-membership/trip-membership.service';
import { votesToCarry, voteTargetsOf, type CarriedVote, type VoteCopies } from './place-votes.helpers';
import { anchorOfKey, fromListOf } from './places-library.helpers';
import { PlacesLibraryService, placeNotFound } from './places-library.service';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { CollectionPlace, PlacesLibraryKind, PlacesLibraryRateResponse } from '@trek/shared';

/**
 * How the changes of a vote go out after the commit, and how far the vote
 * reaches. `trip` sends a trip place's `place:updated` the way the surface
 * does (REST skips the caller's socket, MCP none); `socketId` is the caller's
 * socket, skipped only on the copy the vote was cast on, so the caller's other
 * open lists and trips still hear about theirs. `reach` names the kinds of the
 * person's other copies the vote may land on: MCP narrows it to what the
 * token may write (a token holding `places:write` alone never writes a list
 * vote), REST leaves it out (both kinds).
 */
export interface VoteEvents {
  trip: (tripId: number, place: PlaceWithTagsRow, voted: boolean) => void;
  socketId?: string;
  reach?: { trips: boolean; lists: boolean };
}

/** The list or trip somebody joined. */
interface CarryInto {
  kind: 'trip' | 'list';
  id: number;
}

/** What one vote changed: the trip places as they read now and the lists whose saved places it touched. */
interface VoteWrites {
  trips: { tripId: number; place: PlaceWithTagsRow; voted: boolean }[];
  lists: { collectionId: number; voted: boolean }[];
}

/**
 * One vote of a person on a place, the same wherever the place is: a vote
 * belongs to its person and counts alike in all their lists and trips. The
 * copies of a place are the uses All places shows the person as one entry
 * (PlacesLibraryService: a saved place grouped with the trip place it came
 * from, and the person's own places with their links). A vote cast or taken
 * back on one copy is cast or taken back on each of its other copies the
 * person may vote on, in one transaction: every list they belong to (any
 * role, as a vote on a saved place asks today) and every trip they can open
 * (owner or member, as a vote on a trip place asks today). Each copy is
 * written under its own check, through its owner's service. Each list and
 * trip keeps showing its own members' votes only, so a vote never reaches a
 * list or trip its person is not on.
 */
@Injectable()
export class PlaceVotesService implements OnModuleInit {
  constructor(
    private readonly library: PlacesLibraryService,
    private readonly collections: CollectionsService,
    private readonly places: PlacesService,
    private readonly uow: UnitOfWork,
    private readonly details: PlacesLibraryDetailsRepository,
    private readonly addons: AddonsService,
    private readonly membership: TripMembershipService,
  ) {}

  /**
   * The vote on the trip place `placeId` of `tripId` and on the other copies of
   * it. Null when the trip holds no such place (the caller answers 404); the
   * caller has checked that the user reaches the trip.
   */
  async voteOnTripPlace(
    userId: number,
    tripId: string,
    placeId: string,
    rating: number | null,
    events: VoteEvents,
  ): Promise<PlaceWithTagsRow | null> {
    const writes = await this.uow.transactional(async () => {
      const place = await this.places.rate(tripId, placeId, userId, rating);
      if (!place) return null;
      const others = await this.otherCopies(userId, 'trip', place.id, events);
      const rest = await this.write(userId, rating, others);
      return { place, rest: { ...rest, trips: [{ tripId: place.trip_id, place, voted: true }, ...rest.trips] } };
    });
    if (!writes) return null;
    await this.announce(writes.rest, events);
    return writes.place;
  }

  /** The vote on the saved place `placeId` and on the other copies of it; refuses as the list's own vote route does. */
  async voteOnSavedPlace(
    userId: number,
    placeId: number,
    rating: number | null,
    events: VoteEvents,
  ): Promise<CollectionPlace> {
    const writes = await this.uow.transactional(async () => {
      const collectionId = await this.collections.writeRating(userId, placeId, rating);
      const rest = await this.write(userId, rating, await this.otherCopies(userId, 'list', placeId, events));
      return { ...rest, lists: [{ collectionId, voted: true }, ...rest.lists] };
    });
    await this.announce(writes, events);
    return this.collections.getPlaceById(placeId);
  }

  /**
   * The vote on every copy of the entry `key` of All places the user may vote
   * on. 404 'Place not found' for a key that names no entry the user reaches.
   * Answers the entry's votes as one after the change.
   */
  async voteOnEntry(
    userId: number,
    key: string,
    rating: number | null,
    events: VoteEvents,
  ): Promise<PlacesLibraryRateResponse> {
    const anchor = anchorOfKey(key);
    if (anchor === null) throw placeNotFound();
    const { writes, rows } = await this.uow.transactional(async () => {
      const reach = await this.library.reach(userId);
      const entry = (await this.library.rows(reach, [anchor]))[0];
      if (!entry) throw placeNotFound();
      const copies = await this.within(voteTargetsOf(entry, null), events);
      return { writes: await this.write(userId, rating, copies), rows: entry };
    });
    await this.announce(writes, events);
    const [after] = await this.library.ratingsOf(userId, [rows]);
    return { key, rating: after ?? { average: null, count: 0, mine: null, votes: [] } };
  }

  /**
   * The copies of the place the use stands for, the use itself left out, as
   * far as the vote reaches (see within); none outside All places.
   */
  async otherCopies(userId: number, kind: PlacesLibraryKind, id: number, events: VoteEvents): Promise<VoteCopies> {
    const reach = await this.library.reach(userId);
    const anchor = await this.library.anchorOfUse(reach, kind, id);
    if (anchor === null) return { trips: [], lists: [] };
    const rows = (await this.library.rows(reach, [anchor]))[0];
    if (!rows) return { trips: [], lists: [] };
    return this.within(voteTargetsOf(rows, { fromList: fromListOf(kind), id }), events);
  }

  /**
   * The copies a vote may land on: the kinds `events.reach` allows, and the
   * saved places only while the Collections addon is on, since every list
   * vote route and tool sits behind it.
   */
  private async within(copies: VoteCopies, events: VoteEvents): Promise<VoteCopies> {
    const trips = events.reach?.trips ?? true;
    const lists = (events.reach?.lists ?? true) && (await this.addons.isAddonEnabled(ADDON_IDS.COLLECTIONS));
    return { trips: trips ? copies.trips : [], lists: lists ? copies.lists : [] };
  }

  /**
   * The vote on each copy, under the copy's own check: a trip place through
   * PlacesService.rate, a saved place through CollectionsService.writeRating.
   * A copy whose check refuses (the person left that list a moment ago) is
   * skipped rather than failing the vote on the others. Inside the caller's
   * transaction.
   */
  async write(userId: number, rating: number | null, copies: VoteCopies): Promise<VoteWrites> {
    const writes: VoteWrites = { trips: [], lists: [] };
    await inOrder(copies.trips, async (copy) => {
      const place = await this.places.rate(String(copy.tripId), String(copy.placeId), userId, rating);
      if (place) writes.trips.push({ tripId: copy.tripId, place, voted: false });
    });
    await inOrder(copies.lists, async (copy) => {
      const collectionId = await refusedAsNull(() => this.collections.writeRating(userId, copy.placeId, rating));
      if (collectionId !== null) writes.lists.push({ collectionId, voted: false });
    });
    return writes;
  }

  /** Up to `limit` people with a vote anywhere, by id, after `after`: the pages of carryOver's pass. */
  async voters(after: number, limit: number): Promise<number[]> {
    return this.details.voterIds(after, limit);
  }

  /**
   * Carries the person's votes over (see votesToCarry): onto each copy of a
   * place they voted on elsewhere and may vote on here, where they have no vote
   * yet. Every carried vote is an insert that leaves a vote already there alone
   * (PlacesService.carryRating, CollectionsService.writeRating with `carry`), so a vote the
   * person casts while the pass runs is never overwritten, and a second run
   * adds nothing the first one added. Each copy keeps its own check, and one
   * that refuses is skipped. Answers how many votes it carried (at most: a vote
   * the person cast on that copy in the same moment counts too, though the
   * insert left it as it was). Nothing is announced: it runs at boot.
   */
  async carryOver(userId: number): Promise<number> {
    return (await this.carry(userId, null)).length;
  }

  /**
   * Somebody joined a list or a trip: their votes come along onto its copies
   * of the places they voted on elsewhere, where they have none yet, as the
   * carry-over at boot does. A trip's room hears of each trip place that got
   * a vote; a list announces the join itself (CollectionsService.acceptInvite),
   * which reads its places anew. A failure is logged, never the join's.
   */
  async joined(into: CarryInto, userId: number): Promise<void> {
    try {
      const carried = await this.carry(userId, into);
      if (into.kind !== 'trip') return;
      await inOrder(carried, async (copy) => {
        const place = await this.places.get(String(into.id), String(copy.useId));
        if (place) this.places.broadcast(String(into.id), 'place:updated', { place }, undefined);
      });
    } catch (err: unknown) {
      logError(
        `Place votes for user ${userId} joining ${into.kind} ${into.id}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * Registers the joins of lists and trips (join-listeners.ts).
   * @txIndependent only registers the listeners; each join carries its votes in a transaction of its own (joined).
   */
  onModuleInit(): void {
    this.collections.joins.add((collectionId, userId) => this.joined({ kind: 'list', id: collectionId }, userId));
    this.membership.joins.add((tripId, userId) => this.joined({ kind: 'trip', id: tripId }, userId));
  }

  /** The carry-over of one person, onto every copy or onto the copies in `into` alone; answers the votes it carried. */
  private async carry(userId: number, into: CarryInto | null): Promise<CarriedVote[]> {
    return this.uow.transactional(async () => {
      const reach = await this.library.reach(userId);
      const uses = await this.library.usesOf(reach, null);
      const carried = votesToCarry(uses, await this.details.votesOfUser(userId));
      if (carried.length === 0) return [];
      const anchorOf = new Map(uses.map((use) => [`${use.from_list}:${use.use_id}`, use.anchor_key]));
      const anchors = new Set(carried.map((vote) => anchorOf.get(`${vote.fromList}:${vote.useId}`) ?? 0));
      const touched = uses.filter((use) => anchors.has(use.anchor_key));
      const rows = await this.library.rows(reach, [...anchors], touched);
      const tripOf = new Map(rows.flatMap((row) => row.trips.map((trip) => [trip.id, trip.trip_id] as const)));
      const listOf = new Map(rows.flatMap((row) => row.saved.map((saved) => [saved.id, saved.collection_id] as const)));
      const added: CarriedVote[] = [];
      await inOrder(
        carried.filter((vote) => into === null || isIn(vote, into, tripOf, listOf)),
        async (vote) => {
          if ((await refusedAsNull(() => this.carryOne(userId, vote, tripOf))) === true) added.push(vote);
        },
      );
      return added;
    });
  }

  /** One carried vote onto its copy; false when the copy is no longer where the pass found it. */
  private async carryOne(userId: number, vote: CarriedVote, tripOf: ReadonlyMap<number, number>): Promise<boolean> {
    if (vote.fromList === 1) {
      await this.collections.writeRating(userId, vote.useId, vote.rating, { at: vote.changedAt });
      return true;
    }
    const tripId = tripOf.get(vote.useId);
    if (tripId === undefined) return false;
    return this.places.carryRating(tripId, vote.useId, userId, vote.rating, vote.changedAt);
  }

  /** After the commit: each trip place once, each list once (the copy voted on first, so it keeps its socket rule). */
  private async announce(writes: VoteWrites, events: VoteEvents): Promise<void> {
    for (const { tripId, place, voted } of writes.trips) events.trip(tripId, place, voted);
    const lists = new Map<number, boolean>();
    for (const { collectionId, voted } of writes.lists)
      lists.set(collectionId, voted || lists.get(collectionId) === true);
    await inOrder([...lists], ([collectionId, voted]) =>
      this.collections.notifyCollectionUsers(collectionId, voted ? events.socketId : undefined),
    );
  }
}

/** Whether a carried vote lands in the list or trip `into`. */
function isIn(
  vote: CarriedVote,
  into: CarryInto,
  tripOf: ReadonlyMap<number, number>,
  listOf: ReadonlyMap<number, number>,
): boolean {
  if (into.kind === 'trip') return vote.fromList === 0 && tripOf.get(vote.useId) === into.id;
  return vote.fromList === 1 && listOf.get(vote.useId) === into.id;
}

/**
 * The write, or null when its check refuses it with a DomainError, which is
 * thrown before the write sends any SQL, so the transaction it runs in stays
 * usable on Postgres too. Any other failure is the vote's own and goes up.
 */
async function refusedAsNull<T>(write: () => Promise<T>): Promise<T | null> {
  try {
    return await write();
  } catch (err: unknown) {
    if (err instanceof DomainError) return null;
    throw err;
  }
}
