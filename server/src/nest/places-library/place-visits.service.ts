import { PlaceVisitContextRepository } from '../../db/repositories/PlaceVisitContext.repository';
import { tripNotFound } from '../common/trip-writer';
import { TripAccessService } from '../trip-membership/trip-access.service';
import { PlaceVisitsReaderService } from './place-visits-reader.service';
import { collapseVisits, uniqueIds, visitsOfEntry } from './place-visits.helpers';
import { entryKey, type EntryRows } from './places-library.helpers';
import {
  PlacesLibraryService,
  placeNotFound,
  type LibraryReach,
  type LibrarySources,
  type LibraryUser,
} from './places-library.service';
import { Injectable } from '@nestjs/common';
import {
  PLACE_VISITS_PAGE_DEFAULT,
  type PlaceVisitsForPlaceResponse,
  type PlaceVisitsListQuery,
  type PlaceVisitsListResponse,
  type PlaceVisitTripVisitedResponse,
  type PlacesLibraryKind,
} from '@trek/shared';

/**
 * D7/PLC-10, PLC-23: the visits of a reader, read from the trips they reach
 * (`PlaceVisitsReaderService` has the rule). Nothing here writes: a visit
 * comes from planning a place on a day and goes with that plan or with the
 * access to its trip. What counts as one place is what All places shows as
 * one entry, so a place grouped with others or on several trips counts once
 * per day.
 */
@Injectable()
export class PlaceVisitsService {
  constructor(
    private readonly library: PlacesLibraryService,
    private readonly reader: PlaceVisitsReaderService,
    private readonly context: PlaceVisitContextRepository,
    private readonly trips: TripAccessService,
  ) {}

  /**
   * The reader's visits at one place of All places, opened from a trip place
   * or a saved place: every day at one of the entry's trip places, newest
   * first, the same ones the entry counts.
   */
  async forPlace(
    user: LibraryUser,
    kind: PlacesLibraryKind,
    id: number,
    sources?: LibrarySources,
  ): Promise<PlaceVisitsForPlaceResponse> {
    const reach = await this.library.reach(user.id, sources);
    const anchor = await this.library.anchorOfUse(reach, kind, id);
    if (anchor === null) throw placeNotFound();
    const [rows] = await this.library.rows(reach, [anchor]);
    if (!rows) throw placeNotFound();
    const visits = await this.reader.ofEntry(reach, rows);
    return {
      visits: await this.reader.wire(visits),
      visit_count: visits.length,
      last_visit: visits[0]?.visited_on ?? null,
    };
  }

  /** The reader's visits, newest day first, of one trip or of all, paged. */
  async list(
    user: LibraryUser,
    query: PlaceVisitsListQuery,
    sources?: LibrarySources,
  ): Promise<PlaceVisitsListResponse> {
    const reach = await this.library.reach(user.id, sources);
    const tripIds = query.trip_id === undefined ? reach.tripIds : [query.trip_id];
    const entryOf = await this.entryKeys(reach);
    const visits = await this.reader.onTrips(
      reach,
      tripIds,
      (row) => entryOf.get(row.place_id) ?? `trip:${row.place_id}`,
    );
    const offset = query.offset ?? 0;
    const page = visits.slice(offset, offset + (query.limit ?? PLACE_VISITS_PAGE_DEFAULT));
    return { visits: await this.reader.wire(page), total: visits.length };
  }

  /**
   * The trip's places the reader visited, for the filter of the trip's list
   * and map: every place with a visit at it or at the same place elsewhere
   * (the same entry of All places), with how many days and the latest.
   */
  async tripVisited(tripId: number, user: LibraryUser): Promise<PlaceVisitTripVisitedResponse> {
    if (!(await this.trips.findAccessible(tripId, user.id))) throw tripNotFound();
    const placeIds = await this.context.tripPlaceIds(tripId);
    if (placeIds.length === 0) return { place_ids: [], places: [] };
    const reach = await this.library.reach(user.id);
    const entries = await this.entriesOfPlaces(reach, placeIds);
    const entryPlaces = uniqueIds([
      ...placeIds,
      ...[...entries.values()].flatMap((rows) => rows.trips.map((row) => row.id)),
    ]);
    const planned = await this.reader.plannedAt(reach, entryPlaces);
    if (planned.length === 0) return { place_ids: [], places: [] };
    const places = placeIds.flatMap((placeId) => {
      const rows = entries.get(placeId);
      const visits = rows
        ? visitsOfEntry(rows, planned)
        : collapseVisits(
            planned.filter((row) => row.place_id === placeId),
            () => 'place',
          );
      const last = visits[0]?.visited_on;
      return last === undefined ? [] : [{ place_id: placeId, visit_count: visits.length, last_visit: last }];
    });
    return { place_ids: places.map((place) => place.place_id), places };
  }

  /** The entry of All places each trip place the reader reaches stands for, by its key. */
  private async entryKeys(reach: LibraryReach): Promise<Map<number, string>> {
    const uses = await this.library.usesOf(reach, null);
    return new Map(uses.filter((use) => use.from_list === 0).map((use) => [use.use_id, entryKey(use.anchor_key)]));
  }

  /** The entry of All places each trip place stands for, by trip place id. */
  private async entriesOfPlaces(reach: LibraryReach, placeIds: readonly number[]): Promise<Map<number, EntryRows>> {
    const wanted = new Set(placeIds);
    const uses = (await this.library.usesOf(reach, null)).filter(
      (use) => use.from_list === 0 && wanted.has(use.use_id),
    );
    const anchors = uniqueIds(uses.map((use) => use.anchor_key));
    const rows = new Map((await this.library.rows(reach, anchors)).map((row) => [row.anchor, row]));
    const byPlace = new Map<number, EntryRows>();
    for (const use of uses) {
      const row = rows.get(use.anchor_key);
      if (row) byPlace.set(use.use_id, row);
    }
    return byPlace;
  }
}
