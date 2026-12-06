import { ADDON_IDS } from '../../addons';
import type { PlaceWithTagsRow } from '../../db/repositories/Places.repository';
import { AddonsService } from '../addons/addons.service';
import { CollectionsService } from '../collections/collections.service';
import { DomainError } from '../common/domain-error';
import { inOrder } from '../common/in-order';
import { UnitOfWork } from '../database/unit-of-work';
import { PlacesService } from '../places/places.service';
import { voteTargetsOf, type VoteCopies } from './place-votes.helpers';
import { anchorOfKey } from './places-library.helpers';
import { PlacesLibraryService, placeNotFound } from './places-library.service';
import { Injectable } from '@nestjs/common';
import type { CollectionPlace, PlacesLibraryRateResponse } from '@trek/shared';

/**
 * How the changes of a vote go out after the commit, and how far the vote
 * reaches. `trip` sends a trip place's `place:updated` the way the surface
 * does (REST skips the caller's socket, MCP none); `socketId` is the caller's
 * socket. For an All places vote, every affected list or trip receives an
 * update. `reach` narrows that vote to what the MCP token may write.
 */
export interface VoteEvents {
  trip: (tripId: number, place: PlaceWithTagsRow, voted: boolean) => void;
  socketId?: string;
  reach?: { trips: boolean; lists: boolean };
}

/** What one vote changed: the trip places as they read now and the lists whose saved places it touched. */
interface VoteWrites {
  trips: { tripId: number; place: PlaceWithTagsRow; voted: boolean }[];
  lists: { collectionId: number; voted: boolean }[];
}

/** Local votes stay on their origin. All places also offers an explicit vote across the visible copies. */
@Injectable()
export class PlaceVotesService {
  constructor(
    private readonly library: PlacesLibraryService,
    private readonly collections: CollectionsService,
    private readonly places: PlacesService,
    private readonly uow: UnitOfWork,
    private readonly addons: AddonsService,
  ) {}

  /**
   * The vote on the trip place `placeId` of `tripId`. Null when the trip holds no such place (the caller answers 404); the
   * caller has checked that the user reaches the trip.
   */
  async voteOnTripPlace(
    userId: number,
    tripId: string,
    placeId: string,
    rating: number | null,
    events: VoteEvents,
  ): Promise<PlaceWithTagsRow | null> {
    const place = await this.uow.transactional(() => this.places.rate(tripId, placeId, userId, rating));
    if (place) events.trip(place.trip_id, place, true);
    return place;
  }

  /** The vote on the saved place, with the list's own membership check. */
  async voteOnSavedPlace(
    userId: number,
    placeId: number,
    rating: number | null,
    events: VoteEvents,
  ): Promise<CollectionPlace> {
    const collectionId = await this.uow.transactional(() => this.collections.writeRating(userId, placeId, rating));
    await this.collections.notifyCollectionUsers(collectionId, events.socketId);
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
      const copies = await this.within(voteTargetsOf(entry), events);
      return { writes: await this.write(userId, rating, copies), rows: entry };
    });
    await this.announce(writes, events);
    const [after] = await this.library.ratingsOf(userId, [rows]);
    return { key, rating: after ?? { average: null, count: 0, mine: null, votes: [] } };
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
