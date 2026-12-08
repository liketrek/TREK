/**
 * A trip copy takes along what other domains keep on the trip's places,
 * bookings and tours. Those domains register here at boot, so the trips
 * domain copies them without depending on them (the same shape as
 * place-copies.port.ts).
 */

/** Old row id to the id of its copy. */
export type CopyMap = ReadonlyMap<number, number>;

/** What a trip copy made of the source trip's rows. */
export interface TripCopyMaps {
  places: CopyMap;
  reservations: CopyMap;
  tours: CopyMap;
}

/** A domain whose rows of a trip follow the trip into its copy, inside the copy's transaction. */
export interface TripCopyFollower {
  copyTripLinks(maps: TripCopyMaps, linkedBy: number): Promise<void>;
}

/** Where TripsService keeps the follower that registered, and how a copy asks it. */
export class TripCopySlot {
  private follower: TripCopyFollower | null = null;

  /** Registered once at boot (PlaceActivityCopyService). */
  register(follower: TripCopyFollower): void {
    this.follower = follower;
  }

  async copy(maps: TripCopyMaps, linkedBy: number): Promise<void> {
    if (this.follower) await this.follower.copyTripLinks(maps, linkedBy);
  }
}
