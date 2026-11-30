import type { LibraryUseRow } from '../../db/repositories/PlacesLibrary.repository';
import type { LibraryOwnVoteRow } from '../../db/repositories/PlacesLibraryDetails.repository';
import { castAfter, type EntryRows } from './places-library.helpers';

/** The copies of a place a vote lands on: trip places with their trip, and saved places. */
export interface VoteCopies {
  trips: { tripId: number; placeId: number }[];
  lists: { placeId: number }[];
}

/** The copies of one entry, but the use `except` (from_list 0: a trip place, 1: a saved place). */
export function voteTargetsOf(rows: EntryRows, except: { fromList: number; id: number } | null): VoteCopies {
  const skip = (fromList: number, id: number) => except !== null && except.fromList === fromList && except.id === id;
  return {
    trips: rows.trips.filter((row) => !skip(0, row.id)).map((row) => ({ tripId: row.trip_id, placeId: row.id })),
    lists: rows.saved.filter((row) => !skip(1, row.id)).map((row) => ({ placeId: row.id })),
  };
}

/** A vote to carry onto a copy that has none: the use, by kind and id, its stars and when it was last changed. */
export interface CarriedVote {
  fromList: number;
  useId: number;
  rating: number;
  changedAt: string | null;
}

/**
 * What carrying a person's votes over adds: for each place they have a vote
 * on at least one copy of, the vote they changed last, on each copy of it where
 * they have none. A copy with a vote keeps it, also one that differs from the
 * person's vote elsewhere. Run again, it adds nothing it added before.
 */
export function votesToCarry(uses: readonly LibraryUseRow[], votes: readonly LibraryOwnVoteRow[]): CarriedVote[] {
  const voteOf = new Map(votes.map((vote) => [`${vote.from_list}:${vote.use_id}`, vote]));
  const byAnchor = new Map<number, LibraryUseRow[]>();
  for (const use of uses) byAnchor.set(use.anchor_key, [...(byAnchor.get(use.anchor_key) ?? []), use]);
  const carried: CarriedVote[] = [];
  for (const copies of byAnchor.values()) {
    if (copies.length < 2) continue;
    let last: LibraryOwnVoteRow | undefined;
    for (const copy of copies) {
      const vote = voteOf.get(`${copy.from_list}:${copy.use_id}`);
      if (vote && (last === undefined || castAfter(vote, last))) last = vote;
    }
    if (last === undefined) continue;
    for (const copy of copies) {
      if (!voteOf.has(`${copy.from_list}:${copy.use_id}`)) {
        carried.push({ fromList: copy.from_list, useId: copy.use_id, rating: last.rating, changedAt: last.changed_at });
      }
    }
  }
  return carried;
}
