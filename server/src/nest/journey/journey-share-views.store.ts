/**
 * Which readers already opened a public journey link today, so the owner's view
 * count goes up once per reader and day rather than on every reload.
 *
 * A port, like RateLimitStore: in this process's memory today, which is right
 * while TREK runs as one process. A restart forgets who was seen, so a reader
 * who comes back the same day is counted again; the count is a quiet hint for
 * the owner, not an audit, and that is the price of keeping nobody's address
 * on disk. The method returns a promise because a shared store would live in
 * the database or on the network.
 */
export abstract class JourneyShareViewStore {
  /**
   * True the first time `key` (a link and a reader, already hashed) is seen on
   * the UTC day of `now`, false every time after that on the same day.
   */
  abstract firstToday(key: string, now: Date): Promise<boolean>;
}

export class InMemoryJourneyShareViewStore extends JourneyShareViewStore {
  private day = '';
  private readonly seen = new Set<string>();

  /**
   * `cap` is the most readers one day keeps. Past it the day starts over, which
   * counts a few readers twice instead of letting a crawler grow the set without end.
   */
  constructor(private readonly cap = 50_000) {
    super();
  }

  firstToday(key: string, now: Date): Promise<boolean> {
    return Promise.resolve(this.mark(key, now.toISOString().slice(0, 10)));
  }

  /** How many readers today holds; only the tests look. */
  size(): number {
    return this.seen.size;
  }

  /** The day check and the mark, in one synchronous step so two readers cannot interleave. */
  private mark(key: string, day: string): boolean {
    if (day !== this.day) {
      this.day = day;
      this.seen.clear();
    }
    if (this.seen.has(key)) return false;
    if (this.seen.size >= this.cap) this.seen.clear();
    this.seen.add(key);
    return true;
  }
}
