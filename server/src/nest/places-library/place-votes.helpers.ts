import type { EntryRows } from './places-library.helpers';

/** The copies of a place a vote lands on: trip places with their trip, and saved places. */
export interface VoteCopies {
  trips: { tripId: number; placeId: number }[];
  lists: { placeId: number }[];
}

/** The copies of one entry. */
export function voteTargetsOf(rows: EntryRows): VoteCopies {
  return {
    trips: rows.trips.map((row) => ({ tripId: row.trip_id, placeId: row.id })),
    lists: rows.saved.map((row) => ({ placeId: row.id })),
  };
}
