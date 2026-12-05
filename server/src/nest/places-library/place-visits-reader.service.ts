import { PlaceVisitContextRepository, type PlannedVisitRow } from '../../db/repositories/PlaceVisitContext.repository';
import { PlaceVisitsClock } from './place-visits.clock';
import {
  collapseVisits,
  participantsOf,
  summaryOf,
  uniqueIds,
  visitsOfEntry,
  wireVisit,
  type DerivedVisit,
  type VisitSummary,
} from './place-visits.helpers';
import { groupBy, readInChunks, type EntryRows } from './places-library.helpers';
import { Injectable } from '@nestjs/common';
import type { PlaceVisit } from '@trek/shared';

/** The trips a reader reaches, as the library resolved them. */
interface VisitReach {
  userId: number;
  tripIds: readonly number[];
}

/**
 * D7: visits are never entered, they are read from the trips. A place counts
 * as visited by a reader on a day when a trip the reader owns or is a member
 * of has it planned on a day with a date up to today (UTC), and the stop
 * names no one or names the reader among who takes part. A day without a
 * date counts nothing, a coming day neither. Each place counts once per
 * calendar day, however many stops have it that day. Losing access to a
 * trip takes its visits with it, since only reached trips are read.
 */
@Injectable()
export class PlaceVisitsReaderService {
  constructor(
    private readonly context: PlaceVisitContextRepository,
    private readonly clock: PlaceVisitsClock,
  ) {}

  /** The planned rows that count for the reader at the trip places `placeIds`, of reached trips only. */
  async plannedAt(reach: VisitReach, placeIds: readonly number[]): Promise<PlannedVisitRow[]> {
    const today = this.clock.today();
    const trips = new Set(reach.tripIds);
    const rows = await readInChunks(uniqueIds(placeIds), (chunk) =>
      this.context.plannedAtPlaces(reach.userId, today, chunk),
    );
    return rows.filter((row) => trips.has(row.trip_id));
  }

  /** The planned rows that count for the reader on the trips `tripIds`. */
  async plannedOn(reach: VisitReach, tripIds: readonly number[]): Promise<PlannedVisitRow[]> {
    const today = this.clock.today();
    const reached = new Set(reach.tripIds);
    const wanted = uniqueIds(tripIds).filter((id) => reached.has(id));
    return readInChunks(wanted, (chunk) => this.context.plannedOnTrips(reach.userId, today, chunk));
  }

  /** The visit count and latest visit of each entry, in the entries' order, from one read. */
  async summaries(reach: VisitReach, entries: readonly EntryRows[]): Promise<VisitSummary[]> {
    const placeIds = entries.flatMap((rows) => rows.trips.map((row) => row.id));
    const planned = placeIds.length > 0 ? await this.plannedAt(reach, placeIds) : [];
    return entries.map((rows) => summaryOf(visitsOfEntry(rows, planned)));
  }

  /** The visits of one entry of All places, newest first. */
  async ofEntry(reach: VisitReach, rows: EntryRows): Promise<DerivedVisit[]> {
    const placeIds = rows.trips.map((row) => row.id);
    if (placeIds.length === 0) return [];
    return visitsOfEntry(rows, await this.plannedAt(reach, placeIds));
  }

  /** The visits on the trips, one per group and day, newest first. */
  async onTrips(
    reach: VisitReach,
    tripIds: readonly number[],
    groupOf: (row: PlannedVisitRow) => string,
  ): Promise<DerivedVisit[]> {
    return collapseVisits(await this.plannedOn(reach, tripIds), groupOf);
  }

  /** The visits as the contract sends them, with who each counts for, read in two blocks of statements. */
  async wire(visits: readonly DerivedVisit[]): Promise<PlaceVisit[]> {
    if (visits.length === 0) return [];
    const assignmentIds = uniqueIds(visits.flatMap((visit) => visit.assignment_ids));
    const named = await readInChunks(assignmentIds, (chunk) => this.context.assignmentPeople(chunk));
    const byAssignment = groupBy(named, (row) => row.assignment_id);
    const tripIds = uniqueIds(
      visits.filter((visit) => visit.assignment_ids.some((id) => !byAssignment.has(id))).map((visit) => visit.trip_id),
    );
    const roster = await readInChunks(tripIds, (chunk) => this.context.tripPeople(chunk));
    const byTrip = groupBy(roster, (row) => row.trip_id);
    return visits.map((visit) => wireVisit(visit, participantsOf(visit, byAssignment, byTrip)));
  }
}
