import {
  PlacesLibraryRepository,
  type LibraryArms,
  type LibraryCollectionPlaceRow,
  type LibraryMatch,
  type LibrarySort,
  type LibraryTripPlaceRow,
  type LibraryUseRow,
} from '../../db/repositories/PlacesLibrary.repository';
import { CollectionsService } from '../collections/collections.service';
import { badRequest, notFound } from '../common/domain-error';
import { PermissionsService } from '../permissions/permissions.service';
import { TripMembershipService } from '../trip-membership/trip-membership.service';
import { tagsByEntry, tagTargetsOf } from './place-tags.helpers';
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
  type PlacesLibraryTag,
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

interface LibraryListOptions {
  /** End a page early once its entries run this long as JSON (the assistant cuts long tool answers). */
  maxChars?: number;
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
 */
@Injectable()
export class PlacesLibraryService {
  constructor(
    private readonly repo: PlacesLibraryRepository,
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
    const reach = await this.reach(user.id);
    const arms = armsFor(reach, query);
    const match: LibraryMatch = {
      search: query.q ? query.q : null,
      categoryId: query.category_id ?? null,
      status: query.status ?? null,
      // PLC-21: a tag on any use the user reaches counts, whatever the page's other filters leave out.
      tags: query.tag_ids === undefined ? null : { tagIds: query.tag_ids, reach: armsOfReach(reach) },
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
  async detail(user: LibraryUser, kind: PlacesLibraryKind, id: number): Promise<PlacesLibraryDetailResponse> {
    const reach = await this.reach(user.id);
    const anchor = await this.repo.anchorOfUse(armsOfReach(reach), fromListOf(kind), id);
    if (anchor === null) throw placeNotFound();
    const rows = (await this.rows(reach, [anchor]))[0];
    if (!rows) throw placeNotFound();
    const entry = entryOf(rows, await this.access(user, rows.trips, rows.saved));
    const [summary] = await this.visits.summaries(reach, [rows]);
    const [tags] = await this.tagsOf(user.id, [rows]);
    return {
      entry: { ...entry, ...summary, tags: tags ?? [] },
      details: await this.details(user.id, rows),
    };
  }

  /** The trips and lists the user reaches right now. */
  async reach(userId: number): Promise<LibraryReach> {
    const tripIds = await this.membership.listAccessibleTripIds(userId);
    const collectionIds = await this.collections.accessibleCollectionIds(userId);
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
    const tags = await this.tagsOf(user.id, rows);
    return rows.map((row, index) => ({ ...entryOf(row, access), ...summaries[index], tags: tags[index] ?? [] }));
  }

  /** PLC-21: the user's own personal tags of each entry, in the entries' order. */
  private async tagsOf(userId: number, rows: readonly EntryRows[]): Promise<PlacesLibraryTag[][]> {
    const tagRows = await readInChunks(rows, (chunk) => this.repo.entryTags(userId, tagTargetsOf(chunk)));
    return tagsByEntry(rows, tagRows);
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
    const roles = listIds.length > 0 ? await this.repo.collectionRoles(user.id, listIds) : [];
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

  /** What each origin keeps, in the entry's origin order: the trip places first, then the saved places. */
  private async details(userId: number, rows: EntryRows): Promise<PlacesLibraryDetail[]> {
    const details: PlacesLibraryDetail[] = [];
    if (rows.trips.length > 0) {
      const placeIds = rows.trips.map((row) => row.id);
      const notes = new Map((await this.repo.tripPlaceNotes(placeIds)).map((row) => [row.id, row.notes]));
      const ratings = groupBy(await this.repo.tripPlaceRatings(placeIds), (row) => row.target_id);
      const days = groupBy(await this.repo.plannedDays(placeIds), (row) => row.place_id);
      const booked = await this.repo.bookedPlaces(placeIds);
      for (const row of rows.trips) {
        details.push({
          kind: 'trip',
          place_id: row.id,
          info: infoOf(row),
          notes: notes.get(row.id) ?? null,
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
      const notes = new Map((await this.repo.savedPlaceNotes(savedIds)).map((row) => [row.id, row.notes]));
      const labels = groupBy(await this.repo.savedPlaceLabels(savedIds), (row) => row.collection_place_id);
      const ratings = groupBy(await this.repo.savedPlaceRatings(savedIds), (row) => row.target_id);
      for (const row of rows.saved) {
        details.push({
          kind: 'list',
          collection_place_id: row.id,
          info: infoOf(row),
          notes: notes.get(row.id) ?? null,
          labels: (labels.get(row.id) ?? []).map(({ id, name, color }) => ({ id, name, color })),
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
