import {
  PlacesLibraryRepository,
  type LibraryArms,
  type LibraryCollectionPlaceRow,
  type LibraryMatch,
  type LibrarySort,
  type LibraryTripPlaceRow,
  type LibraryUseRow,
} from '../../db/repositories/PlacesLibrary.repository';
import { PlacesLibraryDetailsRepository } from '../../db/repositories/PlacesLibraryDetails.repository';
import { CollectionsService } from '../collections/collections.service';
import { badRequest, notFound } from '../common/domain-error';
import { PermissionsService } from '../permissions/permissions.service';
import { TripMembershipService } from '../trip-membership/trip-membership.service';
import { entryTagsOf, foldTagNames, offeredTags, tagOf, tagsByOwner } from './library-tags.helpers';
import { PlaceVisitsReaderService } from './place-visits-reader.service';
import {
  decodeLibraryCursor,
  encodeLibraryCursor,
  entryKey,
  entryOf,
  fromListOf,
  readInChunks,
  groupBy,
  identityOfAnchor,
  infoOf,
  ratingOf,
  rowsByAnchor,
  unifiedRatingOf,
  type EntryRows,
  type OriginAccess,
} from './places-library.helpers';
import { Injectable } from '@nestjs/common';
import {
  PLACES_LIBRARY_PAGE_DEFAULT,
  type PlacesLibraryDetail,
  type PlacesLibraryDetailResponse,
  type PlacesLibraryEntry,
  type PlacesLibraryKind,
  type PlacesLibraryPageResponse,
  type PlacesLibraryQuery,
  type PlacesLibraryEntryTag,
  type PlacesLibraryRating,
} from '@trek/shared';

/** Who asks, as the permission check reads them. */
export interface LibraryUser {
  id: number;
  role: string;
}

/** What the user reaches right now, read anew for every call. */
export interface LibraryReach {
  userId: number;
  tripIds: number[];
  collectionIds: number[];
}

export interface LibrarySources {
  trips: boolean;
  lists: boolean;
}

interface LibraryListOptions {
  /** End a page early once its entries run this long as JSON (the assistant cuts long tool answers). */
  maxChars?: number;
  sources?: LibrarySources;
}

export const placeNotFound = () => notFound('Place not found');

/** Everything the user reaches, as the repository reads it. */
function armsOfReach(reach: LibraryReach): LibraryArms {
  return {
    userId: reach.userId,
    tripIds: reach.tripIds,
    collectionIds: reach.collectionIds,
    reachableTripIds: reach.tripIds,
  };
}

/**
 * PLC-07/PLC-08 "All places": the saved places of every list the user can
 * open and the places of every trip they can open, read only and paged, and
 * one entry in detail with what each of its origins keeps. Who sees what is
 * the existing checks, asked anew for every call: the lists of
 * `CollectionsService.accessibleCollectionIds`, the trips of
 * `TripMembershipService.listAccessibleTripIds`, the list roles for editing a
 * saved place and the trip's 'place_edit' for editing a trip place. A list or
 * trip out of reach is not found, never hinted at.
 *
 * Uses the user put together as one place of their own (D5) are one entry,
 * named and placed as that own place; only the uses the user reaches today
 * belong to it.
 *
 * Every entry carries the user's visits to it (D7/PLC-10), read from the
 * plans of the trips they reach (`PlaceVisitsReaderService`): each day once
 * per entry, the same ones the visit history of the place lists.
 *
 * And the tags of the lists and trips it is in (PLC-21): each list's labels on
 * its saved place and each trip's tags on its trip place, shared with everyone
 * on the list or the trip. The detail names them per origin, with every tag of
 * that list or trip and whether the user may change them there; the writes
 * are the list's and the trip's own (the saved place's label_ids, the trip
 * place's tags), under their own permission checks.
 */
@Injectable()
export class PlacesLibraryService {
  constructor(
    private readonly repo: PlacesLibraryRepository,
    private readonly kept: PlacesLibraryDetailsRepository, // what each entry keeps beside its facts
    private readonly collections: CollectionsService,
    private readonly membership: TripMembershipService,
    private readonly permissions: PermissionsService,
    private readonly visits: PlaceVisitsReaderService,
  ) {}

  async list(
    user: LibraryUser,
    query: PlacesLibraryQuery,
    options: LibraryListOptions = {},
  ): Promise<PlacesLibraryPageResponse> {
    const sort: LibrarySort = query.sort ?? 'name';
    const after = query.cursor === undefined ? null : decodeLibraryCursor(sort, query.cursor);
    if (query.cursor !== undefined && after === null) {
      throw badRequest('Invalid cursor: pass the next_cursor of the page before');
    }
    const reach = await this.reach(user.id, options.sources);
    const arms = armsFor(reach, query);
    const match: LibraryMatch = {
      search: query.q ? query.q : null,
      categoryId: query.category_id ?? null,
      status: query.status ?? null,
      // PLC-21: a tag on any use the user reaches counts, whatever the page's other filters leave out.
      tags: query.tags === undefined ? null : { foldedNames: foldTagNames(query.tags), reach: armsOfReach(reach) },
      // The votes of every copy the user reaches count, as in the entry's rating, whatever the page's other filters leave out.
      rating:
        query.min_rating === undefined && sort !== 'rating'
          ? null
          : { min: query.min_rating ?? null, reach: armsOfReach(reach) },
    };

    const counts = await this.repo.countEntries(armsOfReach(reach), { ...match, status: null });
    const narrowed =
      query.kind !== undefined ||
      query.collection_id !== undefined ||
      query.trip_id !== undefined ||
      query.status !== undefined;
    const total = narrowed ? (await this.repo.countEntries(arms, match)).all : counts.all;

    const limit = query.limit ?? PLACES_LIBRARY_PAGE_DEFAULT;
    // One entry more than the page holds says whether another page follows.
    const anchors = await this.repo.pageEntries(arms, match, sort, after, limit + 1);
    const candidates = anchors.slice(0, limit);
    const entries = fitPage(
      await this.entries(
        user,
        reach,
        candidates.map((anchor) => anchor.anchor_key),
      ),
      options.maxChars,
    );
    // The page goes on after its last entry; a place deleted between the reads leaves no gap in the order.
    const lastKey = entries[entries.length - 1]?.key;
    const last =
      lastKey === undefined
        ? candidates[candidates.length - 1]
        : candidates.find((anchor) => entryKey(anchor.anchor_key) === lastKey);
    const more = anchors.length > limit || (last !== undefined && last !== candidates[candidates.length - 1]);
    return {
      entries,
      total,
      counts,
      next_cursor: more && last ? encodeLibraryCursor(sort, last) : null,
    };
  }

  /** One entry, opened from the trip place or the saved place `id`, with what each origin keeps. */
  async detail(
    user: LibraryUser,
    kind: PlacesLibraryKind,
    id: number,
    options: { sources?: LibrarySources; bookings?: boolean } = {},
  ): Promise<PlacesLibraryDetailResponse> {
    const reach = await this.reach(user.id, options.sources);
    const anchor = await this.repo.anchorOfUse(armsOfReach(reach), fromListOf(kind), id);
    if (anchor === null) throw placeNotFound();
    const rows = (await this.rows(reach, [anchor]))[0];
    if (!rows) throw placeNotFound();
    const access = await this.access(user, rows.trips, rows.saved);
    const entry = entryOf(rows, access);
    const [summary] = await this.visits.summaries(reach, [rows]);
    const [tags] = await this.tagsOf([rows]);
    const [rating] = await this.ratingsOf(user.id, [rows]);
    return {
      entry: { ...entry, ...summary, tags: tags ?? [], rating },
      details: await this.details(user.id, rows, access, options.bookings ?? true),
    };
  }

  /** The trips and lists the user reaches right now. */
  async reach(userId: number, sources: LibrarySources = { trips: true, lists: true }): Promise<LibraryReach> {
    const tripIds = sources.trips ? await this.membership.listAccessibleTripIds(userId) : [];
    const collectionIds = sources.lists ? await this.collections.accessibleCollectionIds(userId) : [];
    return { userId, tripIds, collectionIds };
  }

  /** The entry a use stands for, or null when the user does not reach it. */
  async anchorOfUse(reach: LibraryReach, kind: PlacesLibraryKind, id: number): Promise<number | null> {
    return this.repo.anchorOfUse(armsOfReach(reach), fromListOf(kind), id);
  }

  /** Which of `uses` the user reaches, each with the entry it stands for. */
  async reachedUses(
    reach: LibraryReach,
    uses: readonly { kind: PlacesLibraryKind; id: number }[],
  ): Promise<LibraryUseRow[]> {
    const wanted = uses.map((use) => ({ fromList: fromListOf(use.kind), useId: use.id }));
    return readInChunks(wanted, (chunk) => this.repo.reachedUses(armsOfReach(reach), chunk));
  }

  /** The uses the user reaches, of the entries `anchors` or of all of them. */
  async usesOf(reach: LibraryReach, anchors: number[] | null): Promise<LibraryUseRow[]> {
    return this.repo.usesOf(armsOfReach(reach), anchors);
  }

  /** The rows of the entries `anchors`, in their order, from the uses read for them (or read here). */
  async rows(reach: LibraryReach, anchors: number[], uses?: LibraryUseRow[]): Promise<EntryRows[]> {
    if (anchors.length === 0) return [];
    const own = uses ?? (await this.usesOf(reach, anchors));
    const tripPlaceIds = own.filter((use) => use.from_list === 0).map((use) => use.use_id);
    const savedIds = own.filter((use) => use.from_list === 1).map((use) => use.use_id);
    const identityIds = anchors.flatMap((anchor): number[] => {
      const id = identityOfAnchor(anchor);
      return id === null ? [] : [id];
    });
    // In blocks, so a large library stays under the engines' limits on bound parameters.
    const trips = await readInChunks(tripPlaceIds, (chunk) => this.repo.tripPlaces(chunk, reach.tripIds));
    const saved = await readInChunks(savedIds, (chunk) => this.repo.savedPlaces(reach.collectionIds, chunk));
    const identities = await readInChunks(identityIds, (chunk) => this.repo.identities(reach.userId, chunk));
    return rowsByAnchor(anchors, own, trips, saved, identities);
  }

  /** The entries `anchors` as the list shows them, in their order. */
  async entries(user: LibraryUser, reach: LibraryReach, anchors: number[]): Promise<PlacesLibraryEntry[]> {
    const rows = await this.rows(reach, anchors);
    const access = await this.access(
      user,
      rows.flatMap((row) => row.trips),
      rows.flatMap((row) => row.saved),
    );
    const summaries = await this.visits.summaries(reach, rows);
    const tags = await this.tagsOf(rows);
    const ratings = await this.ratingsOf(user.id, rows);
    return rows.map((row, index) => ({
      ...entryOf(row, access),
      ...summaries[index],
      tags: tags[index] ?? [],
      rating: ratings[index],
    }));
  }

  /**
   * The votes on each entry as one, in the entries' order: the votes on all of
   * its copies the user reaches (each list and trip holds its own members'
   * votes), every person once with the vote they cast last.
   */
  async ratingsOf(userId: number, rows: readonly EntryRows[]): Promise<PlacesLibraryRating[]> {
    const placeIds = rows.flatMap((row) => row.trips.map((trip) => trip.id));
    const savedIds = rows.flatMap((row) => row.saved.map((saved) => saved.id));
    const onTrips = groupBy(
      await readInChunks(placeIds, (chunk) => this.kept.tripPlaceRatings(chunk)),
      (vote) => vote.target_id,
    );
    const onLists = groupBy(
      await readInChunks(savedIds, (chunk) => this.kept.savedPlaceRatings(chunk)),
      (vote) => vote.target_id,
    );
    return rows.map((row) =>
      unifiedRatingOf(
        [
          ...row.trips.flatMap((trip) => onTrips.get(trip.id) ?? []),
          ...row.saved.flatMap((saved) => onLists.get(saved.id) ?? []),
        ],
        userId,
      ),
    );
  }

  /** PLC-21: the tags of the lists and trips of each entry, in the entries' order. */
  private async tagsOf(rows: readonly EntryRows[]): Promise<PlacesLibraryEntryTag[][]> {
    const placeIds = rows.flatMap((row) => row.trips.map((trip) => trip.id));
    const savedIds = rows.flatMap((row) => row.saved.map((saved) => saved.id));
    const tripTags = await readInChunks(placeIds, (chunk) => this.kept.tripPlaceTags(chunk));
    const labels = await readInChunks(savedIds, (chunk) => this.kept.savedPlaceLabels(chunk));
    return entryTagsOf(rows, tripTags, labels);
  }

  /** One entry, or null when it has no use the user reaches. */
  async entry(user: LibraryUser, anchor: number | null): Promise<PlacesLibraryEntry | null> {
    if (anchor === null) return null;
    return (await this.entries(user, await this.reach(user.id), [anchor]))[0] ?? null;
  }

  /**
   * Whether the user may change each origin: a saved place with any list role
   * but viewer (assertCanEdit's rule), a trip place with 'place_edit', which
   * reads the same for every trip the user owns and for every one they are a
   * member of, so it is asked once for each.
   */
  async access(
    user: LibraryUser,
    trips: readonly LibraryTripPlaceRow[],
    saved: readonly LibraryCollectionPlaceRow[],
  ): Promise<OriginAccess> {
    const listIds = [...new Set(saved.map((row) => row.collection_id))];
    const roles = listIds.length > 0 ? await this.kept.collectionRoles(user.id, listIds) : [];
    const editableLists = new Set(roles.filter((role) => role.role !== 'viewer').map((role) => role.id));
    const asOwner = trips.some((row) => row.trip_owner_id === user.id)
      ? await this.permissions.checkPermission('place_edit', user.role, user.id, user.id, false)
      : false;
    const asMember = trips.some((row) => row.trip_owner_id !== user.id)
      ? await this.permissions.checkPermission('place_edit', user.role, null, user.id, true)
      : false;
    return {
      canEditTrip: (row) => (row.trip_owner_id === user.id ? asOwner : asMember),
      canEditList: (row) => editableLists.has(row.collection_id),
    };
  }

  /**
   * What each origin keeps, in the entry's origin order: the trip places first,
   * then the saved places. Who may change an origin's tags is who may change
   * the origin: the trip's place_edit, a list role but viewer. A trip offers its
   * own tags plus any older personal tag the place still carries.
   */
  private async details(
    userId: number,
    rows: EntryRows,
    access: OriginAccess,
    bookings: boolean,
  ): Promise<PlacesLibraryDetail[]> {
    const details: PlacesLibraryDetail[] = [];
    if (rows.trips.length > 0) {
      const placeIds = rows.trips.map((row) => row.id);
      const notes = new Map((await this.kept.tripPlaceNotes(placeIds)).map((row) => [row.id, row.notes]));
      const ratings = groupBy(await this.kept.tripPlaceRatings(placeIds), (row) => row.target_id);
      const days = groupBy(await this.kept.plannedDays(placeIds), (row) => row.place_id);
      const booked = bookings ? await this.kept.bookedPlaces(placeIds) : { stays: [], bookings: [] };
      const tags = groupBy(await this.kept.tripPlaceTags(placeIds), (row) => row.place_id);
      const tripTags = tagsByOwner(await this.kept.tripTags([...new Set(rows.trips.map((row) => row.trip_id))]));
      for (const row of rows.trips) {
        const assigned = (tags.get(row.id) ?? []).map(tagOf);
        details.push({
          kind: 'trip',
          place_id: row.id,
          info: infoOf(row),
          notes: notes.get(row.id) ?? null,
          tags: assigned,
          available_tags: offeredTags(tripTags.get(row.trip_id) ?? [], assigned),
          can_edit_tags: access.canEditTrip(row),
          rating: ratingOf(ratings.get(row.id) ?? [], userId),
          days: (days.get(row.id) ?? []).map((day) => ({
            day_id: day.day_id,
            day_number: day.day_number,
            date: day.date,
            title: day.title,
            time: day.time,
            end_time: day.end_time,
          })),
          has_accommodation: booked.stays.includes(row.id),
          has_reservation: booked.bookings.includes(row.id),
        });
      }
    }
    if (rows.saved.length > 0) {
      const savedIds = rows.saved.map((row) => row.id);
      const notes = new Map((await this.kept.savedPlaceNotes(savedIds)).map((row) => [row.id, row.notes]));
      const labels = groupBy(await this.kept.savedPlaceLabels(savedIds), (row) => row.collection_place_id);
      const ratings = groupBy(await this.kept.savedPlaceRatings(savedIds), (row) => row.target_id);
      const listTags = tagsByOwner(
        await this.kept.listLabels([...new Set(rows.saved.map((row) => row.collection_id))]),
      );
      for (const row of rows.saved) {
        const assigned = (labels.get(row.id) ?? []).map(tagOf);
        details.push({
          kind: 'list',
          collection_place_id: row.id,
          info: infoOf(row),
          notes: notes.get(row.id) ?? null,
          labels: assigned,
          tags: assigned,
          available_tags: listTags.get(row.collection_id) ?? [],
          can_edit_tags: access.canEditList(row),
          rating: ratingOf(ratings.get(row.id) ?? [], userId),
        });
      }
    }
    return details;
  }
}

/**
 * Which trips and lists the page reads. A filter on a list (its kind, one
 * list, a status) leaves the trips out, a filter on a trip the lists; a list
 * or trip out of reach reads as none, so it answers like an empty one.
 */
function armsFor(reach: LibraryReach, query: PlacesLibraryQuery): LibraryArms {
  const listsOnly = query.kind === 'list' || query.collection_id !== undefined || query.status !== undefined;
  const tripsOnly = query.kind === 'trip' || query.trip_id !== undefined;
  if (listsOnly && tripsOnly) throw badRequest('Filter by a trip or by a list, not both');
  const only = (ids: number[], id: number | undefined) =>
    id === undefined ? ids : ids.filter((reachable) => reachable === id);
  return {
    userId: reach.userId,
    tripIds: listsOnly ? [] : only(reach.tripIds, query.trip_id),
    collectionIds: tripsOnly ? [] : only(reach.collectionIds, query.collection_id),
    reachableTripIds: reach.tripIds,
  };
}

/** The entries in order until their JSON would pass `maxChars`; always at least one. */
function fitPage(entries: PlacesLibraryEntry[], maxChars: number | undefined): PlacesLibraryEntry[] {
  if (maxChars === undefined) return entries;
  const page: PlacesLibraryEntry[] = [];
  let chars = 0;
  for (const entry of entries) {
    chars += JSON.stringify(entry).length + 1;
    if (page.length > 0 && chars > maxChars) break;
    page.push(entry);
  }
  return page;
}
