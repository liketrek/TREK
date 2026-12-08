/**
 * Copies of a place stay in step: an edit of the general facts of a place in
 * one list or trip (its name, description, address, position, category,
 * picture, website and phone) is made on every other copy of that place the
 * editor may edit, in the same transaction. Which copies are one place is the
 * places library's grouping (All places), which sits above the lists and the
 * trips; this port is how their services hand an edit up to it without
 * depending on it. The library registers the one follower at boot
 * (`PlaceCopiesService`); a service without one, or an edit that names no
 * follow, changes its own copy only.
 */

/** Who edits, as the permission checks read them. */
interface CopyEditor {
  id: number;
  role: string;
}

/**
 * The kinds of the editor's other copies an edit may reach: REST reaches both,
 * an MCP token only the kinds it holds write scope for (`places:write` the
 * trip places, `collections:write` the saved places).
 */
export interface CopyReach {
  trips: boolean;
  lists: boolean;
}

/** An edit that the other copies follow, and who makes it. */
export interface FollowCopies {
  editor: CopyEditor;
  reach?: CopyReach;
}

/** The copy an edit starts from: a trip place or a saved place. */
export interface CopyOrigin {
  kind: 'trip' | 'list';
  id: number;
}

/** The facts of a place that follow from one copy to the others; any other field stays each copy's own. */
export interface PlaceCopyFacts {
  name: string;
  description: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  category_id: number | null;
  image_url: string | null;
  website: string | null;
  phone: string | null;
}

/** The facts that follow from one copy to the others, in the order the port names them. */
export const PLACE_COPY_FACT_KEYS = [
  'name',
  'description',
  'address',
  'lat',
  'lng',
  'category_id',
  'image_url',
  'website',
  'phone',
] as const satisfies readonly (keyof PlaceCopyFacts)[];

/** Whether an edit sets a fact the other copies follow; one that sets none leaves them as they are. */
export function setsCopyFacts(body: object): boolean {
  return PLACE_COPY_FACT_KEYS.some((key) => (body as Partial<Record<string, unknown>>)[key] !== undefined);
}

/** The facts an edit changed, to write on a copy. */
export type PlaceCopyChanges = Partial<PlaceCopyFacts>;

/** One other copy as the edit found it, before it changed anything. */
export interface CopyTarget {
  kind: 'trip' | 'list';
  /** The trip of a trip place, the list of a saved place. */
  containerId: number;
  placeId: number;
  facts: PlaceCopyFacts;
}

/**
 * What following an edit needs, read before the edit writes anything: the
 * grouping decides by name and position too, so it is read while the copies
 * still agree. The copies are the ones the editor may edit, of the kinds the
 * edit may reach.
 */
export interface CopiesPlan {
  origin: CopyOrigin;
  editorId: number;
  before: PlaceCopyFacts;
  targets: CopyTarget[];
  /** The trips and lists the editor reached when the plan was read, to read the origin again in. */
  tripIds: number[];
  collectionIds: number[];
}

/** The copies an edit changed, for the announcements after the commit, and the pictures it replaced on them. */
export interface FollowedCopies {
  trips: { tripId: number; placeId: number }[];
  lists: { collectionId: number; placeId: number }[];
  previousImages: (string | null | undefined)[];
}

/** No copy changed. */
export const NO_FOLLOWED_COPIES: FollowedCopies = { trips: [], lists: [], previousImages: [] };

/** Two edits' changed copies as one, for a write that edits several places in one transaction. */
export function mergeFollowed(a: FollowedCopies, b: FollowedCopies): FollowedCopies {
  return {
    trips: [...a.trips, ...b.trips],
    lists: [...a.lists, ...b.lists],
    previousImages: [...a.previousImages, ...b.previousImages],
  };
}

/**
 * The library's side of the port. `plan` and `apply` run inside the edit's
 * transaction (`plan` before the edit writes, `apply` after it), `announce`
 * after the commit.
 */
export interface PlaceCopiesFollower {
  plan(follow: FollowCopies, origin: CopyOrigin): Promise<CopiesPlan | null>;
  apply(plan: CopiesPlan): Promise<FollowedCopies>;
  announce(followed: FollowedCopies): Promise<void>;
}

/**
 * Where the lists' and the trips' services keep the follower the library
 * registered, and how an edit asks it: `plan` inside the edit's transaction
 * before it writes, which answers the step to run after the write (null when
 * no copy follows), and `announce` after the commit.
 */
export class PlaceCopiesSlot {
  private follower: PlaceCopiesFollower | null = null;

  /** Registered once at boot by the places library (PlaceCopiesService). */
  register(follower: PlaceCopiesFollower): void {
    this.follower = follower;
  }

  async plan(follow: FollowCopies | null, origin: CopyOrigin): Promise<(() => Promise<FollowedCopies>) | null> {
    const follower = this.follower;
    if (follow === null || follower === null) return null;
    const plan = await follower.plan(follow, origin);
    return plan === null ? null : () => follower.apply(plan);
  }

  async announce(followed: FollowedCopies | null | undefined): Promise<void> {
    if (followed && this.follower) await this.follower.announce(followed);
  }
}
