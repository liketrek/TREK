import { inOrder } from './in-order';

/** Told that somebody joined a list or a trip: its id and theirs. */
export type JoinListener = (containerId: number, userId: number) => Promise<void>;

/**
 * Who wants to hear that somebody joined a list or a trip, kept by the service
 * that makes the join and filled once at boot by a domain above it (the
 * places library carries the joiner's votes in, PlaceVotesService), so the
 * join does not depend on that domain. A listener contains its own failures:
 * the join never fails for one.
 */
export class JoinListeners {
  private readonly listeners: JoinListener[] = [];

  add(listener: JoinListener): void {
    this.listeners.push(listener);
  }

  async joined(containerId: number, userId: number): Promise<void> {
    await inOrder(this.listeners, (listener) => listener(containerId, userId));
  }
}
