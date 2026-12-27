import type {
  Ferrata,
  RoadtripPreferences,
  TourActivity,
  TourDraft,
  TourListItem,
  TourObstacleCheck,
  TourPackingLink,
  TourProvenance,
  TourVisit,
  TourWaypoint,
  TripAddon,
} from '@trek/shared';
import Dexie, { type Table } from 'dexie';
import type {
  Accommodation,
  BudgetItem,
  Category,
  Day,
  PackingItem,
  Place,
  Reservation,
  Settings,
  Tag,
  TodoItem,
  Trip,
  TripFile,
  TripMember,
} from '../types';
import { layWaitingTripEdits, layWaitingWrites, MUTATION_SCHEMA_VERSION, waitingOf } from './waitingWrites';

export { MUTATION_SCHEMA_VERSION };

/** TripMember enriched with tripId so we can index by trip. */
export interface CachedTripMember extends TripMember {
  tripId: number;
}

/**
 * A tour as the Tours list reads it, with the trip it belongs to (the list item
 * carries none) and, once the route editor opened it online, its control
 * points, so the tour still opens offline.
 */
export interface CachedTour extends TourListItem {
  trip_id: number;
  waypoints?: TourWaypoint[];
  /** Where the tour came from, as its detail last said; kept across list refreshes, since it does not change. */
  provenance?: TourProvenance;
  /** A paddle tour's obstacle checklist as its detail last said; its revision tells whether the list's bench still matches. */
  obstacle_check?: TourObstacleCheck;
  /** ACT-01: the recorded tracks its detail last answered, kept while the list names the same ones. */
  activities?: TourActivity[];
  /** P2D-XD-01: the packing list or category the tour points at as last read, null for none; absent while never read. */
  packing_link?: TourPackingLink | null;
}

/**
 * The last settlement the server worked out for a trip, in the display currency
 * it was asked for, so the Costs balances still read offline. The server nets
 * them, so offline they stay as they were when last read.
 */
export interface CachedBudgetSettlement {
  tripId: number;
  base: string;
  settlement: unknown;
}

/**
 * One 0.05 degree tile of the via ferrata layer (see `ferrataGrid` in
 * `@trek/shared`) as last loaded for a trip: the ferratas that reach into it,
 * possibly none. Read straight from OpenStreetMap, not trip data; kept so the
 * layer draws at once and offline, and refreshed after a week.
 */
interface CachedFerrataTile {
  tripId: number;
  /** The tile's key, `<row>:<col>`. */
  tile: string;
  fetchedAt: number;
  ferratas: Ferrata[];
}

/**
 * CW-03: a station of a city walk visited or skipped on one of its days, as the
 * server last said, with the trip it belongs to so it drops with the trip. A
 * mark made offline is not written here: it waits in the queue, and every read
 * lays it over these rows (see repo/tourVisitRepo).
 */
export interface CachedTourStationVisit extends TourVisit {
  trip_id: number;
}

/**
 * The Tours planner's unsaved draft in one trip, as the account last said. A
 * draft written offline is not written here: it waits in the queue, and every
 * read lays the newest queued one over this row (see repo/tourDraftRepo).
 */
interface CachedTourDraft {
  tripId: number;
  draft: TourDraft;
}

/**
 * The tags a trip owns, as the server last listed them: one row per trip, so the
 * place form and the category filter still offer them offline. Not the `tags`
 * table, which holds the signed-in user's personal ones.
 */
interface CachedTripTags {
  tripId: number;
  tags: Tag[];
}

/**
 * The trip addons of one trip as the server last listed them, each on or off for
 * that trip: one row per trip, so a trip opened offline shows the tabs it had.
 */
interface CachedTripAddons {
  tripId: number;
  addons: TripAddon[];
}

/**
 * A road route as the router answered it, kept on the device so a trip opens
 * with its roads drawn instead of asking the router for every leg again (#2794).
 * `key` is RouteCalculator's cache key (profile, unit, waypoints, avoided
 * roads), `route` its answer as it came, `savedAt` when it came: an old answer
 * is asked again, and the oldest give way first.
 */
interface CachedRoute {
  key: string;
  route: unknown;
  savedAt: number;
}

// ── Queue + sync types ────────────────────────────────────────────────────────

// 'conflict' is terminal-until-resolved: the server rejected the replay because
// the entity changed underneath the offline edit (#1135 ask 3). It is surfaced
// to the user for a keep-mine / keep-theirs decision rather than dropped.
export type MutationStatus = 'pending' | 'syncing' | 'failed' | 'conflict';

export interface QueuedMutation {
  /** UUID — also used as X-Idempotency-Key sent to the server */
  id: string;
  tripId: number;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  body: unknown;
  createdAt: number;
  status: MutationStatus;
  attempts: number;
  lastError: string | null;
  /** Dexie table name to write the server response into after flush (e.g. 'places') */
  resource?: string;
  /** For CREATE mutations enqueued offline: the temporary negative id written to Dexie */
  tempId?: number;
  /** For DELETE mutations: the entity id to remove from Dexie on flush */
  entityId?: number;
  /**
   * For PUT/DELETE enqueued offline against a still-unsynced (negative-id) entity:
   * the temp id of the target. The url carries an `{id}` placeholder that the
   * mutation queue rewrites to the real server id once the dependent CREATE flushes.
   */
  tempEntityId?: number;
  /**
   * Optimistic-concurrency token: the entity's `updated_at` at the moment the
   * offline edit was made. Sent as `X-Base-Updated-At` on replay so the server
   * can reject the write (409) if someone else changed the entity in the
   * meantime. Absent for creates and for resources without a token.
   */
  baseUpdatedAt?: string | null;
  /**
   * Set when the replay came back 409: the server's current version of the
   * entity, kept so the conflict resolver can show "theirs" beside "mine"
   * (which is reconstructed from `body`). Only present while status==='conflict'.
   */
  conflictServer?: unknown;
  /** When the conflict was detected (for ordering / display). */
  conflictAt?: number;
  /**
   * When the row was marked 'syncing'. Only meaningful while it is — the flush
   * that set it clears the row on success or moves it off 'syncing' on failure.
   * A stamp that outlives its flush is how a killed tab is recognised on the
   * next one (see mutationQueue's STUCK_SYNCING_MS).
   */
  syncingSince?: number;
  /**
   * Not before this time (ms): set after the server answered with a 5xx, so a
   * write the server keeps failing on is retried with growing gaps rather than
   * on every trigger.
   */
  retryAfter?: number;
  /**
   * MUTATION_SCHEMA_VERSION of the build that queued the row. Optional because
   * rows queued before it existed carry none; those read as format 1.
   */
  schemaVersion?: number;
  /** The UI build that queued the row. For diagnosis only, never compared. */
  buildVersion?: string;
}

/**
 * A write that belongs to the signed-in account rather than to a trip (the
 * Atlas: marks and the bucket list). It waits in a queue of its own,
 * userMutationQueue, so it never needs a trip id it does not have, and a build
 * that only knows the trip queue never sees it. sync/userMutationQueue replays
 * it under the same lock and rules as the trip queue.
 */
export interface UserQueuedMutation {
  /** UUID, also sent as X-Idempotency-Key on replay. */
  id: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /**
   * The path, with a `{name}` placeholder for every entry of `ids`, filled in
   * when the write is sent, so an id learned from an earlier create is used.
   */
  url: string;
  /** The ids the url names, by placeholder. A negative one is a create still waiting in this queue. */
  ids: Record<string, number>;
  body: unknown;
  /** What the write is about, read when its answer is reconciled (e.g. 'atlasCountry'). */
  resource: string;
  /** `<resource>:<id or code>`: the later writes to one entity wait behind a parked one. */
  entity: string;
  /** A create made offline: the temporary (negative) id it stands under until it syncs. */
  tempId?: number;
  createdAt: number;
  status: MutationStatus;
  attempts: number;
  lastError: string | null;
  /** When the row was marked 'syncing', so a killed tab's row is recognised (see QueuedMutation). */
  syncingSince?: number;
  /** Not before this time (ms), after a 5xx. */
  retryAfter?: number;
  /** MUTATION_SCHEMA_VERSION of the build that queued it; every row of this queue carries one. */
  schemaVersion: number;
  /** The UI build that queued the row. For diagnosis only, never compared. */
  buildVersion: string;
}

/** The Atlas reads kept for offline use, one row per read. */
export type AtlasSnapshotPart = 'stats' | 'regions' | 'bucketList' | 'flights';

/**
 * The last answer of one Atlas read as the server gave it. The database is the
 * signed-in user's own (trek-offline-u<id>), so the row needs no user key. A
 * write made offline is not written here: it waits in userMutationQueue, and
 * every read lays it over this answer (see sync/atlasSnapshot).
 */
interface AtlasSnapshotRow {
  part: AtlasSnapshotPart;
  data: unknown;
}

/**
 * The account's settings as the server last answered them, one row. Kept so an
 * offline cold start draws the map provider, style and template the user chose
 * instead of the built-in defaults; the server stays the source of truth and the
 * next answer replaces the row. The database is the signed-in user's own, so the
 * row needs no user key and goes with the database on logout.
 */
interface CachedAccountSettings {
  key: 'account';
  settings: Partial<Settings>;
}

export interface SyncMeta {
  tripId: number;
  lastSyncedAt: number | null;
  /**
   * When that sync had also stored the trip's optional parts (addon list, driving
   * settings, tags, tours). Missing while they are not all here, and on a row
   * from before this was kept.
   */
  completedAt?: number;
  status: 'idle' | 'syncing' | 'error';
  /** Bounding box [minLng, minLat, maxLng, maxLat] of pre-downloaded map tiles */
  tilesBbox: [number, number, number, number] | null;
  /** Non-photo files available offline for this trip after the last sync. */
  filesCachedCount: number;
  /**
   * The rounded bbox the cached area places were fetched for. Compared rather
   * than a timestamp: adding a place inside the area the trip already covers
   * should not re-download it, and moving the trip should.
   *
   * Optional so a row written before this landed still reads.
   */
  areaPlacesKey?: string;
  /** The basemap options `tilesBbox` was completely downloaded with, and when that run ended. */
  tilesKey?: string;
  tilesStoredAt?: number;
  /** Width and height of the window that run widened the area to. */
  tilesScreen?: [number, number];
}

export interface BlobCacheEntry {
  /** Relative URL, e.g. "/api/files/42/download" */
  url: string;
  /**
   * Trip this blob belongs to, so it is evicted together with the trip in
   * clearTripData. Legacy rows cached before v3 carry the sentinel -1.
   */
  tripId: number;
  blob: Blob;
  /** Byte size captured at insert time — Blob.size is not reliably preserved
   *  across IndexedDB round-trips, so the LRU budget reads this instead. */
  bytes: number;
  mime: string;
  cachedAt: number;
}

/**
 * A place from the TREK Places index, cached for the area of one trip.
 *
 * NOT a trip place — those are in `places` and belong to the user. These are
 * candidates: the shops, restaurants and stations that happen to be near where
 * the trip goes, taken once so search still answers on a plane. They are
 * disposable and are re-fetched whenever the trip's area changes.
 *
 * The key is the GERS id, which is stable across index rebuilds; `tripId` is
 * indexed so the whole set can be dropped with the trip.
 */
export interface CachedAreaPlace {
  /** GERS id, without the `gers:` prefix the server puts on `osm_id`. */
  gers: string;
  tripId: number;
  name: string;
  /** Lowercased, diacritics folded — what an offline search actually matches on. */
  searchName: string;
  address: string;
  lat: number | null;
  lng: number | null;
  category: string | null;
  website: string | null;
  phone: string | null;
  cachedAt: number;
}

/** An uploaded booking-import source file, kept so the review flow can attach it to the
 *  created bookings even after a page reload during the (background) parse. Keyed by job. */
export interface ImportSourceFile {
  jobId: string;
  fileName: string;
  blob: Blob;
  createdAt: number;
}

// ── Dexie class ────────────────────────────────────────────────────────────────

/**
 * The offline DB is scoped per user so that one account can never read another
 * account's cached data on a shared device. Anonymous (logged-out) state uses
 * the base name; a logged-in user uses `trek-offline-u<userId>`.
 */
const ANON_DB_NAME = 'trek-offline';

function userDbName(userId: number | string): string {
  return `trek-offline-u${userId}`;
}

/**
 * Best-effort read of the persisted auth snapshot so the very first DB opened on
 * app load (before loadUser resolves) is already the correct per-user one — the
 * PWA can render cached data offline without leaking across users.
 */
function initialDbName(): string {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('trek_auth_snapshot') : null;
    if (!raw) return ANON_DB_NAME;
    const id = JSON.parse(raw)?.state?.user?.id;
    return id != null ? userDbName(id) : ANON_DB_NAME;
  } catch {
    return ANON_DB_NAME;
  }
}

/**
 * Exported for the upgrade tests (tests/unit/db/offlineDb.upgrade.test.ts),
 * which open an older schema and upgrade it with this class. Every new
 * version() needs a case there; a guard in that file fails without one.
 * App code goes through `offlineDb`.
 */
export class TrekOfflineDb extends Dexie {
  roadtripPreferences!: Table<{ tripId: number; preferences: RoadtripPreferences }, number>;
  trips!: Table<Trip, number>;
  days!: Table<Day, number>;
  places!: Table<Place, number>;
  packingItems!: Table<PackingItem, number>;
  todoItems!: Table<TodoItem, number>;
  budgetItems!: Table<BudgetItem, number>;
  reservations!: Table<Reservation, number>;
  tripFiles!: Table<TripFile, number>;
  accommodations!: Table<Accommodation, number>;
  tripMembers!: Table<CachedTripMember, [number, number]>;
  tags!: Table<Tag, number>;
  categories!: Table<Category, number>;
  mutationQueue!: Table<QueuedMutation, string>;
  syncMeta!: Table<SyncMeta, number>;
  blobCache!: Table<BlobCacheEntry, string>;
  importFiles!: Table<ImportSourceFile, [string, string]>;
  areaPlaces!: Table<CachedAreaPlace, [string, number]>;
  tours!: Table<CachedTour, number>;
  budgetSettlements!: Table<CachedBudgetSettlement, number>;
  ferrataTiles!: Table<CachedFerrataTile, [number, string]>;
  tourStationVisits!: Table<CachedTourStationVisit, [number, string]>;
  tourDrafts!: Table<CachedTourDraft, number>;
  routeCache!: Table<CachedRoute, string>;
  tripTags!: Table<CachedTripTags, number>;
  tripAddons!: Table<CachedTripAddons, number>;
  userMutationQueue!: Table<UserQueuedMutation, string>;
  atlasSnapshot!: Table<AtlasSnapshotRow, AtlasSnapshotPart>;
  accountSettings!: Table<CachedAccountSettings, 'account'>;

  constructor(name: string = ANON_DB_NAME) {
    super(name);

    this.version(1).stores({
      trips: 'id',
      days: 'id, trip_id',
      places: 'id, trip_id',
      packingItems: 'id, trip_id',
      todoItems: 'id, trip_id',
      budgetItems: 'id, trip_id',
      reservations: 'id, trip_id',
      tripFiles: 'id, trip_id',
      mutationQueue: 'id, tripId, status, createdAt',
      syncMeta: 'tripId',
      blobCache: 'url, cachedAt',
    });

    this.version(2).stores({
      accommodations: 'id, trip_id',
      tripMembers: '[tripId+id], tripId',
      tags: 'id',
      categories: 'id',
    });

    // v3: scope the blob cache by trip so it can be evicted with the trip and
    // bounded by an LRU budget (see enforceBlobBudget).
    this.version(3)
      .stores({
        blobCache: 'url, cachedAt, tripId',
      })
      .upgrade(async (tx) => {
        await tx
          .table('blobCache')
          .toCollection()
          .modify((row: Partial<BlobCacheEntry>) => {
            if (row.tripId == null) row.tripId = -1;
            if (row.bytes == null) row.bytes = row.blob?.size ?? 0;
          });
      });

    // v4: durable store for booking-import source files (survives a reload mid-parse).
    this.version(4).stores({
      importFiles: '[jobId+fileName], jobId, createdAt',
    });

    // v5: places from the TREK Places index for the trip's area, so search
    // answers offline. `searchName` is indexed because that is what an offline
    // query filters on; `tripId` so the set drops with its trip.
    this.version(6).stores({ roadtripPreferences: 'tripId' });
    this.version(5).stores({
      areaPlaces: 'gers, tripId, searchName',
    });

    // v7/v8: the same place near two trips is two rows now.
    //
    // Keyed on the GERS id alone, one row could only ever name one trip, and a
    // bulkPut for the second trip rewrote the first trip's rows to point at it.
    // Switching the second trip off then deleted the shared set by tripId, and
    // the first trip's areaPlacesKey still matched its bbox, so nothing ever
    // downloaded them again: a trip whose switch read "on" with no offline
    // search behind it. Dexie cannot change a primary key in place, so the
    // table is dropped and rebuilt, and every stored fingerprint is cleared so
    // the next sync refills what the drop took.
    this.version(7).stores({ areaPlaces: null });
    this.version(8)
      .stores({
        areaPlaces: '[gers+tripId], gers, tripId, searchName',
      })
      .upgrade(async (tx) => {
        await tx
          .table('syncMeta')
          .toCollection()
          .modify((row: { areaPlacesKey?: string }) => {
            delete row.areaPlacesKey;
          });
      });

    // v9: the Tours facet, keyed like the place it belongs to, so a Tour still
    // reads as one offline and can be edited there.
    this.version(9).stores({ tours: 'place_id, trip_id' });

    // v10: the Costs settlement, one per trip, so the balances read offline.
    this.version(10).stores({ budgetSettlements: 'tripId' });

    // v11: the via ferrata layer's loaded tiles, per trip, so the lines draw at
    // once and offline; `tripId` so they drop with the trip.
    this.version(11).stores({ ferrataTiles: '[tripId+tile], tripId, fetchedAt' });

    // v12: the visits of the city walks, one row per station and day, so a
    // walk's stops read as checked off offline; `trip_id` so they drop with the
    // trip, `assignment_id` so one day's visits are replaced at once.
    this.version(12).stores({ tourStationVisits: '[assignment_id+station_key], trip_id, assignment_id' });

    // v13: the Tours planner's unsaved draft as the account last said it, one
    // per trip (the database is the signed-in user's own), so it opens offline.
    this.version(13).stores({ tourDrafts: 'tripId' });

    // v14: road routes the router answered, by their cache key, so a trip with its
    // whole route shown opens drawn instead of re-routing every leg (#2794). Not per
    // trip: the same waypoints are the same road in any trip; `savedAt` to prune.
    this.version(14).stores({ routeCache: 'key, savedAt' });

    // v15: the tags a trip owns, one list per trip, so they are offered offline
    // and go with the trip.
    this.version(15).stores({ tripTags: 'tripId' });

    // v16: the trip addons of each trip, on or off for that trip, one list per
    // trip, so the tabs a trip switched off stay hidden offline too.
    this.version(16).stores({ tripAddons: 'tripId' });

    // v17: the globe Atlas offline. `atlasSnapshot` keeps the last answer of
    // each Atlas read; `userMutationQueue` holds the account's own writes, which
    // belong to no trip (`entity` so a write can ask whether an older one to the
    // same thing still waits). Both are new tables: the rows an install already
    // holds, its trip queue among them, stay exactly as they are.
    this.version(17).stores({
      atlasSnapshot: 'part',
      userMutationQueue: 'id, status, createdAt, entity',
    });

    // v18: the account's settings as the server last answered them, one row, so
    // an offline cold start shows the user's map instead of the defaults. A new
    // table: nothing an install already holds is touched.
    this.version(18).stores({ accountSettings: 'key' });
  }
}

// The live instance is swapped on login/logout via reopenForUser/reopenAnonymous.
// A Proxy keeps the exported `offlineDb` binding stable for the ~19 modules that
// import it directly, while every access forwards to the current connection.
let _db = new TrekOfflineDb(initialDbName());

export const offlineDb = new Proxy({} as TrekOfflineDb, {
  get(_target, prop) {
    const value = (_db as unknown as Record<string | symbol, unknown>)[prop];
    return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(_db) : value;
  },
  set(_target, prop, value) {
    (_db as unknown as Record<string | symbol, unknown>)[prop] = value;
    return true;
  },
}) as TrekOfflineDb;

async function switchTo(name: string): Promise<void> {
  if (_db.name === name) {
    if (!_db.isOpen()) await _db.open();
    return;
  }
  if (_db.isOpen()) _db.close();
  _db = new TrekOfflineDb(name);
  await _db.open();
}

/** Point the offline DB at a specific user's scoped database (call on login). */
export async function reopenForUser(userId: number | string): Promise<void> {
  await switchTo(userDbName(userId));
}

/** Point the offline DB at the anonymous database (call on logout). */
export async function reopenAnonymous(): Promise<void> {
  await switchTo(ANON_DB_NAME);
}

/**
 * Whether the open database belongs to a signed-in account. Account data (its
 * settings) is only ever kept there, never in the anonymous database the next
 * person on this device would open.
 */
export function isAccountDb(): boolean {
  return _db.name !== ANON_DB_NAME;
}

/**
 * Delete the current user's scoped database entirely and return to the anonymous
 * DB. Used on logout so no trace of the account's data remains on the device.
 */
export async function deleteCurrentUserDb(): Promise<void> {
  // Already anonymous: there is nothing to delete, and opening a second
  // connection to the same name would leak the current handle for the session.
  if (_db.name === ANON_DB_NAME) {
    await switchTo(ANON_DB_NAME);
    return;
  }
  try {
    await _db.delete();
  } catch {
    /* ignore — fall through to anon */
  }
  _db = new TrekOfflineDb(ANON_DB_NAME);
  await _db.open();
}

// ── Bulk upsert helpers ────────────────────────────────────────────────────────

/** The trip's queued writes that a coming flush will send, oldest first. */
export async function waitingWrites(tripId: number): Promise<QueuedMutation[]> {
  return waitingOf(await offlineDb.mutationQueue.where('tripId').equals(tripId).sortBy('createdAt'));
}

/** The server's trip as this device should show it: with the edits still waiting in the queue. */
export async function withWaitingTripEdits(trip: Trip): Promise<Trip> {
  return layWaitingTripEdits(trip, await waitingWrites(trip.id));
}

export async function upsertTrip(trip: Trip): Promise<void> {
  await offlineDb.trips.put(trip);
  try {
    const own = await withWaitingTripEdits(trip);
    if (own !== trip) await offlineDb.trips.put(own);
  } catch {
    // The trip itself is stored; its waiting edits show again once they are sent.
  }
}

export async function upsertDays(days: Day[]): Promise<void> {
  await offlineDb.days.bulkPut(days);
}

export async function upsertPlaces(places: Place[]): Promise<void> {
  await offlineDb.places.bulkPut(places);
}

export async function upsertPackingItems(items: PackingItem[]): Promise<void> {
  await offlineDb.packingItems.bulkPut(items);
}

export async function upsertTodoItems(items: TodoItem[]): Promise<void> {
  await offlineDb.todoItems.bulkPut(items);
}

export async function upsertBudgetItems(items: BudgetItem[]): Promise<void> {
  await offlineDb.budgetItems.bulkPut(items);
}

export async function upsertReservations(items: Reservation[]): Promise<void> {
  await offlineDb.reservations.bulkPut(items);
}

export async function upsertTripFiles(files: TripFile[]): Promise<void> {
  await offlineDb.tripFiles.bulkPut(files);
}

export async function upsertAccommodations(items: Accommodation[]): Promise<void> {
  await offlineDb.accommodations.bulkPut(items);
}

type TripScopedTable =
  'days' | 'places' | 'packingItems' | 'todoItems' | 'budgetItems' | 'reservations' | 'tripFiles' | 'accommodations';

/**
 * The server's list of a trip's `table` as this device should show it: with its
 * own changes that still wait in the queue, which the server does not have yet.
 */
export async function withWaitingWrites<T extends { id: number }>(
  table: TripScopedTable,
  tripId: number,
  rows: T[]
): Promise<T[]> {
  const waiting = await waitingWrites(tripId);
  if (waiting.length === 0) return rows;
  const stored = offlineDb[table] as unknown as Table<T, number>;
  return layWaitingWrites(table, rows, await stored.where('trip_id').equals(tripId).toArray(), waiting);
}

/**
 * Make one trip's rows in `table` match the server's list: put every row it
 * sent and drop the ones it no longer has, so a place a collaborator deleted
 * while this device was offline does not come back on the next offline read.
 * Rows with a negative (temporary) id were created offline and have not
 * synced yet; they stay, and so does what a waiting write changed.
 */
export async function replaceTripRows<T extends { id: number }>(
  table: TripScopedTable,
  tripId: number,
  rows: T[]
): Promise<void> {
  const target = offlineDb[table] as unknown as Table<T, number>;
  await offlineDb.transaction('rw', target, offlineDb.mutationQueue, async () => {
    const kept = await withWaitingWrites(table, tripId, rows);
    const keep = new Set(kept.map((r) => r.id));
    await target
      .where('trip_id')
      .equals(tripId)
      .filter((row) => row.id > 0 && !keep.has(row.id))
      .delete();
    await target.bulkPut(kept);
  });
}

/** The recorded tracks a cached detail holds, while the list still names the same ones (ACT-01). */
function keptActivities(previous: CachedTour | undefined, tour: TourListItem): Pick<CachedTour, 'activities'> {
  const refs = (item: Pick<TourListItem, 'activity_tracks'>) =>
    (item.activity_tracks ?? []).map((ref) => `${ref.id}:${ref.track_place_id}:${ref.assignment_id}`).join(',');
  return previous?.activities && refs(previous) === refs(tour) ? { activities: previous.activities } : {};
}

/**
 * {@link replaceTripRows} for the Tours facet, which is keyed on `place_id`.
 * A tour's cached control points survive the refresh only while its route
 * reads the same: the list carries no waypoints, and a route edited elsewhere
 * must not open offline with the old ones. A tour changed or deleted here stays
 * that way while the write waits. Answers the list as this device should show
 * it: the tours whose create still waits, newest first, then the server's.
 */
export async function replaceTripTours(tripId: number, tours: TourListItem[]): Promise<CachedTour[]> {
  const toursTable = offlineDb.tours;
  return offlineDb.transaction('rw', toursTable, offlineDb.mutationQueue, async () => {
    const waiting = await waitingWrites(tripId);
    const written = waiting.filter((m) => m.resource === 'tours');
    const edited = new Set(written.map((m) => m.entityId));
    const created = new Set(written.map((m) => m.tempId));
    const deleted = new Set(
      waiting.filter((m) => m.resource === 'places' && m.method === 'DELETE').map((m) => m.entityId)
    );
    const cached = new Map((await toursTable.where('trip_id').equals(tripId).toArray()).map((t) => [t.place_id, t]));
    const keep = new Set(tours.map((t) => t.place_id));
    await toursTable
      .where('trip_id')
      .equals(tripId)
      .filter((t) => t.place_id > 0 && !keep.has(t.place_id))
      .delete();
    const current = tours.filter(
      (t) => !deleted.has(t.place_id) && !(edited.has(t.place_id) && cached.has(t.place_id))
    );
    const fresh = new Map(
      current.map((tour): [number, CachedTour] => {
        const previous = cached.get(tour.place_id);
        const sameRoute =
          previous !== undefined &&
          previous.distance === tour.distance &&
          previous.elevation_gain === tour.elevation_gain &&
          previous.elevation_loss === tour.elevation_loss &&
          previous.has_waypoints === tour.has_waypoints;
        const row = {
          ...tour,
          trip_id: tripId,
          ...(sameRoute && previous.waypoints ? { waypoints: previous.waypoints } : {}),
          ...(previous?.provenance ? { provenance: previous.provenance } : {}),
          ...(previous?.obstacle_check ? { obstacle_check: previous.obstacle_check } : {}),
          ...keptActivities(previous, tour),
          // The list carries no packing link (P2D-XD-01); the one last read stays.
          ...(previous?.packing_link !== undefined ? { packing_link: previous.packing_link } : {}),
        };
        return [tour.place_id, row];
      })
    );
    await toursTable.bulkPut([...fresh.values()]);
    return [
      ...[...cached.values()]
        .filter((t) => created.has(t.place_id) && !deleted.has(t.place_id))
        .sort((a, b) => a.place_id - b.place_id),
      ...tours
        .filter((t) => !deleted.has(t.place_id))
        .flatMap((t) => fresh.get(t.place_id) ?? cached.get(t.place_id) ?? []),
    ];
  });
}

export async function upsertTripMembers(tripId: number, members: TripMember[]): Promise<void> {
  const rows: CachedTripMember[] = members.map((m) => ({ ...m, tripId }));
  const keep = new Set(rows.map((r) => r.id));
  const membersTable = offlineDb.tripMembers;
  await offlineDb.transaction('rw', membersTable, async () => {
    // A member who left the trip leaves the cached list too.
    await membersTable
      .where('tripId')
      .equals(tripId)
      .filter((m) => !keep.has(m.id))
      .delete();
    await membersTable.bulkPut(rows);
  });
}

export async function upsertTags(tags: Tag[]): Promise<void> {
  await offlineDb.tags.bulkPut(tags);
}

export async function upsertCategories(categories: Category[]): Promise<void> {
  await offlineDb.categories.bulkPut(categories);
}

export async function upsertSyncMeta(meta: SyncMeta): Promise<void> {
  await offlineDb.syncMeta.put(meta);
}

/**
 * Read a pre-downloaded file blob for offline use. Returns null when the file
 * was never cached (or on any read error). The stored MIME is reapplied so the
 * caller's inline-vs-download decision stays correct even if the persisted Blob
 * lost its type.
 */
export async function getCachedBlob(url: string): Promise<Blob | null> {
  try {
    const entry = await offlineDb.blobCache.get(url);
    if (!entry) return null;
    return entry.blob.type ? entry.blob : new Blob([entry.blob], { type: entry.mime || 'application/octet-stream' });
  } catch {
    return null;
  }
}

// ── Booking-import source files ─────────────────────────────────────────────

/** Abandoned import files (never reviewed) are pruned after this long. */
const IMPORT_FILE_TTL_MS = 60 * 60_000;

/**
 * Persist the uploaded source files for a background import job so the per-item review can
 * attach each document to its booking even if the page reloads during the parse. Best-effort.
 */
export async function saveImportFiles(jobId: string, files: File[]): Promise<void> {
  try {
    const now = Date.now();
    await offlineDb.importFiles.bulkPut(files.map((f) => ({ jobId, fileName: f.name, blob: f, createdAt: now })));
    // Prune leftovers from imports that were never reviewed.
    await offlineDb.importFiles
      .where('createdAt')
      .below(now - IMPORT_FILE_TTL_MS)
      .delete();
  } catch {
    /* the in-memory copy still serves the no-reload path */
  }
}

/** A job's stored source files, rebuilt as File objects (name + type preserved for upload). */
export async function getImportFiles(jobId: string): Promise<File[]> {
  try {
    const rows = await offlineDb.importFiles.where('jobId').equals(jobId).toArray();
    return rows.map((r) => new File([r.blob], r.fileName, { type: r.blob.type || 'application/octet-stream' }));
  } catch {
    return [];
  }
}

/** Drop a job's stored source files once they've been handed to the review flow. */
export async function deleteImportFiles(jobId: string): Promise<void> {
  try {
    await offlineDb.importFiles.where('jobId').equals(jobId).delete();
  } catch {
    /* ignore */
  }
}

// ── Blob-cache budget ───────────────────────────────────────────────────────

/**
 * Upper bounds for the offline file-blob cache. Kept conservative so trip
 * documents never starve the map-tile cache (sized at MAX_TILES in
 * sync/tileBudget.ts) for the origin's storage quota.
 */
export const BLOB_CACHE_MAX_ENTRIES = 200;
export const BLOB_CACHE_MAX_BYTES = 100 * 1024 * 1024; // 100 MB

/**
 * Evict oldest-by-cachedAt blobs until the cache is under both the entry-count
 * and byte budget. Call after inserting new blobs. LRU on insertion time, which
 * is a reasonable proxy for access for write-once document blobs.
 */
export async function enforceBlobBudget(
  maxCount = BLOB_CACHE_MAX_ENTRIES,
  maxBytes = BLOB_CACHE_MAX_BYTES
): Promise<void> {
  const blobCache = offlineDb.blobCache;
  const entries = await blobCache.orderBy('cachedAt').toArray();
  let count = entries.length;
  let totalBytes = entries.reduce((sum, e) => sum + (e.bytes ?? 0), 0);
  if (count <= maxCount && totalBytes <= maxBytes) return;

  const toDelete: string[] = [];
  for (const e of entries) {
    if (count <= maxCount && totalBytes <= maxBytes) break;
    toDelete.push(e.url);
    totalBytes -= e.bytes ?? 0;
    count -= 1;
  }
  if (toDelete.length) await blobCache.bulkDelete(toDelete);
}

// ── Eviction / cleanup ────────────────────────────────────────────────────────

/**
 * Delete one trip's cached READ data (eviction, per-trip opt-out, a trip the
 * server no longer lists). The offline write queue is left alone entirely: a
 * trip can be evicted for being stale, turned off in the storage settings, or
 * deleted elsewhere while it still holds unsynced offline edits (pending/syncing),
 * unresolved conflicts or parked 'failed' changes. Those must survive so the
 * user's work is not silently lost (#1135); a parked change only goes when the
 * user discards it in Settings > Offline. The replay only needs the queued REST
 * request, not the cached entities, and a successful flush re-adds the
 * canonical row. The full "Clear cache" wipe goes through clearAll(), which
 * intentionally drops everything.
 */
export async function clearTripData(tripId: number): Promise<void> {
  const db = _db;
  await db.transaction(
    'rw',
    [
      db.days,
      db.places,
      db.packingItems,
      db.todoItems,
      db.budgetItems,
      db.reservations,
      db.tripFiles,
      db.accommodations,
      db.tripMembers,
      db.syncMeta,
      db.blobCache,
      db.areaPlaces,
      db.roadtripPreferences,
      db.tours,
      db.budgetSettlements,
      db.ferrataTiles,
      db.tourStationVisits,
      db.tourDrafts,
      db.tripTags,
      db.tripAddons,
    ],
    async () => {
      await db.roadtripPreferences.delete(tripId);
      await db.tourDrafts.delete(tripId);
      await db.tripTags.delete(tripId);
      await db.tripAddons.delete(tripId);
      await db.budgetSettlements.delete(tripId);
      await db.days.where('trip_id').equals(tripId).delete();
      await db.places.where('trip_id').equals(tripId).delete();
      await db.packingItems.where('trip_id').equals(tripId).delete();
      await db.todoItems.where('trip_id').equals(tripId).delete();
      await db.budgetItems.where('trip_id').equals(tripId).delete();
      await db.reservations.where('trip_id').equals(tripId).delete();
      await db.tripFiles.where('trip_id').equals(tripId).delete();
      await db.accommodations.where('trip_id').equals(tripId).delete();
      await db.tours.where('trip_id').equals(tripId).delete();
      await db.tourStationVisits.where('trip_id').equals(tripId).delete();
      await db.tripMembers.where('tripId').equals(tripId).delete();
      await db.syncMeta.where('tripId').equals(tripId).delete();
      await db.blobCache.where('tripId').equals(tripId).delete();
      // The cached places around this trip's area go with it. They are searched
      // across every trip, so leaving them behind kept a switched-off trip
      // answering offline searches — and nothing else ever deleted them, so they
      // accumulated for the life of the install.
      await db.areaPlaces.where('tripId').equals(tripId).delete();
      await db.ferrataTiles.where('tripId').equals(tripId).delete();
    }
  );
  // Remove the trip row itself outside the transaction since it's a separate table
  await db.trips.delete(tripId);
}

/** Wipe the entire offline database (called on logout). */
export async function clearAll(): Promise<void> {
  await offlineDb.delete();
  // Re-open so subsequent operations don't fail
  await offlineDb.open();
}
