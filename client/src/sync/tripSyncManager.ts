/**
 * Trip sync manager — seeds Dexie with trip data for offline use.
 *
 * Cache scope: trips where end_date >= today OR end_date is null/empty.
 * Eviction: trips where end_date < today - 7 days.
 * File blobs: all non-photo files (MIME type != image/*) for cached trips.
 *
 * syncAll() runs on:
 *   - every sign-in and the session restored on app start (authStore, once per session;
 *     the restored one skips the trips synced within the last hour)
 *   - the network coming back or work-offline being lifted (syncTriggers)
 *   - Re-sync and switching a trip on in the offline settings
 */
import { apiClient, tripsApi, tagsApi, categoriesApi, toursApi } from '../api/client'
import { tourVisitsApi } from '../api/tourVisits'
import { tripAddonsApi } from '../api/tripAddons'
import { tripTagsApi } from '../api/tripTags'
import { cacheTourAnswer } from '../db/cacheTour'
import { replaceTripVisits } from '../db/cacheTourVisits'
import { cacheTripTags } from '../db/cacheTripTags'
import {
  offlineDb,
  upsertTrip,
  replaceTripRows,
  replaceTripTours,
  upsertTripMembers,
  upsertTags,
  upsertCategories,
  upsertSyncMeta,
  clearTripData,
  enforceBlobBudget,
} from '../db/offlineDb'
import { prefetchPlacesForTrip } from './placePrefetcher'
import { prefetchTilesForTrip } from './tilePrefetcher'
import { isAuthed, trackSyncSession } from './authGate'
import { isMeteredConnection } from './meteredConnection'
import { mutationQueue } from './mutationQueue'
import { isRetryableStatus } from './queuePolicy'
import { isEffectivelyOffline } from './networkMode'
import { getOfflinePrefs, isTripOfflineEnabled, isTripPinned, setTripOfflineEnabled, setTripPinned } from './offlinePrefs'
import { keepOfflineShellFresh } from '../native/offlineShell'
import { isNativeIos } from '../native/platform'
import { useSettingsStore } from '../store/settingsStore'
import { useAddonStore } from '../store/addonStore'
import { cachedTripAddons, tripAddonsRepo } from '../repo/tripAddonsRepo'
import { tripAddonsEntry, useTripAddonsStore } from '../store/tripAddonsStore'
import { tripAddonEnabled } from '../utils/tripAddons'
import { roadtripPreferencesResponseSchema, tripAddonsResponseSchema, type TripAddon } from '@trek/shared'
import type { Trip, Day, Place, PackingItem, TodoItem, BudgetItem, Reservation, TripFile, Accommodation, TripMember } from '../types'

// ── Types ─────────────────────────────────────────────────────────────────────

interface TripBundle {
  trip: Trip
  days: Day[]
  places: Place[]
  packingItems: PackingItem[]
  todoItems: TodoItem[]
  budgetItems: BudgetItem[]
  reservations: Reservation[]
  files: TripFile[]
  accommodations: Accommodation[]
  members: TripMember[]
}

// ── Helpers ───────────────────────────────────────────────────────────────────

// Trip dates are plain local calendar dates, so format ours the same way.
// toISOString() would hand back the UTC day and drop an ongoing trip a day
// early west of UTC (and keep a finished one a day too long east of it).
function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function todayStr(): string {
  return ymd(new Date())
}

/**
 * Run work once the browser has nothing better to do, with a ceiling so it
 * still happens on browsers without requestIdleCallback (Safari) or in a tab
 * that never goes idle.
 */
function whenIdle(fn: () => void | Promise<void>): void {
  const run = () => { void Promise.resolve(fn()).catch(console.error) }
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 10_000 })
  else setTimeout(run, 2_000)
}

/**
 * Would the date rule keep this trip on its own? Exported so the offline
 * settings screen can show the honest state of a trip's switch: a finished trip
 * is not stored unless the user pins it, and a switch that reads "on" while
 * nothing is stored is what made "Download for offline use" look broken (#2228).
 */
export function isDateEligible(trip: Trip): boolean {
  if (!trip.end_date) return true            // no end date → cache forever
  return trip.end_date >= todayStr()          // ongoing or future
}

function shouldCache(trip: Trip): boolean {
  return isTripPinned(trip.id) || isDateEligible(trip)
}

function isStale(trip: Trip): boolean {
  if (!trip.end_date) return false
  if (isTripPinned(trip.id)) return false     // the user asked for it, keep it
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - 7)
  return trip.end_date < ymd(cutoff)
}

function isPhoto(file: TripFile): boolean {
  return file.mime_type.startsWith('image/')
}

// Videos can be hundreds of MB — never prefetch them into the bounded offline
// blob cache, or a single clip would evict the trip's real documents (#823).
function isVideo(file: TripFile): boolean {
  return file.mime_type.startsWith('video/')
}

// ── Core logic ────────────────────────────────────────────────────────────────

// Trips to download again once their own writes, queued during the last sync, were sent.
const _leftOut = new Set<number>()

/** Whether a failed download may work the next time: the server was not reached, was busy or broke down. */
function mayWorkLater(err: unknown): boolean {
  const status = (err as { response?: { status?: number } } | null)?.response?.status
  return status === undefined || status >= 500 || isRetryableStatus(status)
}

const logFailedTrip = (tripId: number) => (err: unknown) => console.error(`[tripSync] failed for trip ${tripId}:`, err)

/**
 * Fetch bundle + write all entities for one trip into Dexie. A stored trip with
 * queued writes is passed over unless `always` is set, and read again by
 * syncLeftOut once they were sent. Downloaded all the same, the rows those
 * writes changed stay as they are here (see replaceTripRows). A left out trip
 * whose download fails on the way stays left out, so the next call tries again.
 */
async function syncTrip(tripId: number, isCurrent: () => boolean, always = false): Promise<void> {
  const wasLeftOut = _leftOut.delete(tripId)
  if (await mutationQueue.hasWaitingWrites(tripId)) {
    _leftOut.add(tripId)
    if (!always && (await offlineDb.syncMeta.get(tripId))) return
  }
  if (!isCurrent()) return
  const bundle = await (tripsApi.bundle(tripId) as Promise<TripBundle>).catch((err: unknown) => {
    if (wasLeftOut && isCurrent() && mayWorkLater(err)) _leftOut.add(tripId)
    throw err
  })

  // Replace, not merge: deletions made elsewhere while this device was offline
  // reach the cache only through here, since the live events were missed.
  const writes = [
    () => upsertTrip(bundle.trip),
    () => replaceTripRows('days', tripId, bundle.days),
    () => replaceTripRows('places', tripId, bundle.places),
    () => replaceTripRows('packingItems', tripId, bundle.packingItems),
    () => replaceTripRows('todoItems', tripId, bundle.todoItems),
    () => replaceTripRows('budgetItems', tripId, bundle.budgetItems),
    () => replaceTripRows('reservations', tripId, bundle.reservations),
    () => replaceTripRows('tripFiles', tripId, bundle.files),
    () => replaceTripRows('accommodations', tripId, bundle.accommodations || []),
    () => upsertTripMembers(tripId, bundle.members || []),
  ]
  for (const write of writes) {
    if (!isCurrent()) return
    await write()
  }
  if (!isCurrent()) return
  // Merged onto the existing row, not written over it: `put` replaces the whole
  // record, and the row also carries `areaPlacesKey` — the fingerprint that says
  // the cached places for this trip's area are still current. Losing it on every
  // sync meant the prefetch re-downloaded the whole area (megabytes, and a bbox
  // query upstream) on every login, every reconnect and every manual sync, for
  // data that had not changed. The tile fields stay for the same reason: the
  // prefetch itself decides whether that area is still stored.
  const previous = await offlineDb.syncMeta.get(tripId)
  if (!isCurrent()) return
  await upsertSyncMeta({
    ...previous,
    tripId,
    lastSyncedAt: Date.now(),
    completedAt: undefined,
    status: 'idle',
    tilesBbox: previous?.tilesBbox ?? null,
    filesCachedCount: 0,
  })

  // Which addons the trip has on, kept for offline use and decided before the
  // optional caches below. Never fatal: without the list each addon follows the
  // instance switch, as it did before a trip could switch its own.
  if (!isCurrent()) return
  const addonsRead = await isSettled(cacheTripAddons(tripId, isCurrent))
  const tripAddons = await knownTripAddons(tripId)
  if (!isCurrent()) return
  const addonOn = (id: string) => tripAddonEnabled(tripAddons, id, useAddonStore.getState().isEnabled(id))
  const settled = [addonsRead]

  // Last, and never fatal. Driving settings belong to an optional addon: the
  // route answers 404 when it is off. Ahead of the writes and rethrowing, a
  // failed read threw the whole downloaded bundle away for that trip while the
  // run still reported it stored, so Settings said "N trips ready" over an empty
  // database.
  // Asked only while the addon is on, like the tours below: with it off, every
  // trip of a dashboard load spent a request on a 404.
  if (addonOn('roadtrip')) {
    settled.push(await isSettled(cacheDrivingSettings(tripId, isCurrent)))
  }

  if (!isCurrent()) return

  // The trip's own tags. Never fatal either: the places carry the tags they
  // have, so without this list only the unused ones are missing offline.
  settled.push(await isSettled(cacheTags(tripId, isCurrent)))

  if (!isCurrent()) return

  // Tours, the same way: optional, and never fatal. Without them every Tour
  // reads as a plain place offline. Asked only while the addon is on, so a
  // sync of many trips does not spend a refused request on each.
  if (addonOn('tours')) {
    settled.push(await isSettled(cacheTripTours(tripId, isCurrent), err => {
      console.warn(`[sync] tours for trip ${tripId} not cached:`, err)
    }))
  }

  if (isCurrent() && settled.every(Boolean)) await offlineDb.syncMeta.update(tripId, { completedAt: Date.now() })
}

/** Waits for an optional download; false when it left something out that another try may bring. */
async function isSettled(download: Promise<unknown>, onFailure?: (err: unknown) => void): Promise<boolean> {
  try {
    return (await download) !== false
  } catch (err) {
    onFailure?.(err)
    return !mayWorkLater(err)
  }
}

/** Read from the API itself: the repo answers a lost connection with the tags already here. */
async function cacheTags(tripId: number, isCurrent: () => boolean): Promise<void> {
  const { tags } = await tripTagsApi.list(tripId)
  if (isCurrent()) await cacheTripTags(tripId, tags)
}

/** Read from the API itself, like the tags. */
async function cacheDrivingSettings(tripId: number, isCurrent: () => boolean): Promise<void> {
  const { data } = await apiClient.get(`/trips/${tripId}/roadtrip/preferences`)
  const saved = roadtripPreferencesResponseSchema.parse(data)
  if (isCurrent()) await offlineDb.roadtripPreferences.put(saved)
}

/**
 * Reads the trip's addons from the API itself, like the tags, puts them in the
 * store for the open views and keeps them for offline use. A list that reached
 * the store meanwhile, by a push or an open view, stays. Answers false then, as
 * that one may come from the device's older copy.
 */
async function cacheTripAddons(tripId: number, isCurrent: () => boolean): Promise<boolean> {
  const before = heldTripAddons(tripId)
  const { addons } = tripAddonsResponseSchema.parse(await tripAddonsApi.list(tripId))
  if (!isCurrent() || heldTripAddons(tripId) !== before) return false
  useTripAddonsStore.getState().publish(tripId, addons)
  await tripAddonsRepo.remember(tripId, addons)
  return heldTripAddons(tripId) === addons
}

function heldTripAddons(tripId: number): TripAddon[] | null {
  return tripAddonsEntry(useTripAddonsStore.getState(), tripId)?.addons ?? null
}

/** The latest list this device has, from the store or its offline copy; null when it never read one. */
async function knownTripAddons(tripId: number): Promise<TripAddon[] | null> {
  return heldTripAddons(tripId) ?? cachedTripAddons(tripId)
}

/**
 * A trip's tours and, for its city walks, the stops checked off on their days
 * (CW-03), so a walk still shows how far it got offline. A walk whose stops
 * this device never read, one planned on another device, has them read here
 * too, each walk on its own: one that cannot be read leaves the others alone,
 * and offline its card then lists no stops to check off. Answers false when
 * another sync may still bring stops this one could not read.
 */
async function cacheTripTours(tripId: number, isCurrent: () => boolean): Promise<boolean> {
  const { tours } = await toursApi.list(tripId)
  if (!isCurrent()) return false
  await replaceTripTours(tripId, tours)
  if (!isCurrent()) return false
  const walks = tours.filter(tour => tour.tour_type === 'walk')
  const visits = walks.length > 0 ? (await tourVisitsApi.list(tripId)).visits : []
  if (!isCurrent()) return false
  await replaceTripVisits(tripId, visits)
  if (!isCurrent()) return false
  const cached = await offlineDb.tours.bulkGet(walks.map(walk => walk.place_id))
  if (!isCurrent()) return false
  const unread = walks.filter((_walk, index) => !cached[index]?.waypoints?.length)
  const read = await Promise.allSettled(unread.map(walk => cacheWalkStops(tripId, walk.place_id, isCurrent)))
  return read.every(result => result.status === 'fulfilled' || !mayWorkLater(result.reason))
}

async function cacheWalkStops(tripId: number, placeId: number, isCurrent: () => boolean): Promise<void> {
  const answer = await toursApi.detail(tripId, placeId)
  if (isCurrent()) await cacheTourAnswer(tripId, answer)
}

/** Cache non-photo file blobs for a trip. Fire-and-forget safe. */
async function cacheFilesForTrip(tripId: number, files: TripFile[], isCurrent: () => boolean): Promise<void> {
  const nonPhotos = files.filter(f => f.url && !isPhoto(f) && !isVideo(f))
  // `present` is what syncMeta.filesCachedCount reports (files available
  // offline afterwards); `downloaded` only counts what this run actually wrote.
  let present = 0
  let downloaded = 0

  for (const file of nonPhotos) {
    if (!isCurrent()) return
    const existing = await offlineDb.blobCache.get(file.url!)
    if (!isCurrent()) return
    if (existing) { present++; continue }

    try {
      const resp = await fetch(file.url!, { credentials: 'include' })
      if (!isCurrent()) return
      if (!resp.ok) continue
      const blob = await resp.blob()
      if (!isCurrent()) return
      await offlineDb.blobCache.put({ url: file.url!, tripId: file.trip_id, blob, bytes: blob.size, mime: file.mime_type, cachedAt: Date.now() })
      present++
      downloaded++
    } catch {
      // Network failure — skip this file, will retry next sync
    }
  }

  // Keep the blob cache within its size/count budget after adding new files.
  if (!isCurrent()) return
  if (downloaded > 0) await enforceBlobBudget().catch(() => {})

  if (!isCurrent()) return
  const meta = await offlineDb.syncMeta.get(tripId)
  if (meta && isCurrent()) await upsertSyncMeta({ ...meta, filesCachedCount: present })
}

// ── Public API ────────────────────────────────────────────────────────────────

/** Progress callback payload for a {@link tripSyncManager.prepareForOffline} run. */
export interface PrepareProgress {
  /** Current stage. 'done' fires once at the end. */
  phase: 'trips' | 'files' | 'tiles' | 'done'
  /** 1-based index of the trip currently processed in this phase. */
  current: number
  /** Total trips to process in this phase. */
  total: number
  /** Name of the trip currently processed (for the UI). */
  label?: string
}

let _syncing = false

/** The user's archived trips, or null when the list could not be read. */
function archivedTrips(): Promise<Trip[] | null> {
  return (tripsApi.list({ archived: 1 }) as Promise<{ trips: Trip[] }>)
    .then(r => r.trips)
    .catch(() => null)
}

/**
 * Decide which trips to cache and which to drop, honouring both the date rule
 * and the user's per-trip offline choices (#1135 ask 2). Returns the trips to
 * sync; clears Dexie for stale or user-disabled trips as a side effect.
 */
async function reconcileTrips(trips: Trip[], archived: Trip[] | null, isCurrent: () => boolean): Promise<Trip[]> {
  // A cached trip the server lists neither as active nor as archived was
  // deleted, or this user was removed from it. Its data has no business staying
  // on the device. The plain list leaves archived trips out, so without the
  // archived list every archived trip would read as gone; when that list could
  // not be read, nothing is treated as gone this round.
  const cached = await offlineDb.trips.toArray()
  if (!isCurrent()) return []
  if (archived) {
    const listed = new Set([...trips, ...archived].map(t => t.id))
    const gone = cached.filter(t => t.id > 0 && !listed.has(t.id))
    await Promise.all(gone.map(t => clearTripData(t.id).catch(console.error)))
  }

  if (!isCurrent()) return []

  // An archived trip on the device is kept but never synced again, so the date
  // rule and the user's switch are the only things that ever take it off.
  const cachedIds = new Set(cached.map(t => t.id))
  const known = [...trips, ...(archived ?? []).filter(t => cachedIds.has(t.id))]
  const stale = known.filter(isStale)
  // Trips the user turned off explicitly are evicted regardless of date.
  const disabled = known.filter(t => !isTripOfflineEnabled(t.id))
  await Promise.all([...stale, ...disabled].map(t => clearTripData(t.id).catch(console.error)))
  return trips.filter(t => shouldCache(t) && isTripOfflineEnabled(t.id))
}

/** How long a trip's last sync spares it the one on app start. */
const START_SYNC_INTERVAL_MS = 60 * 60 * 1000

/** The trips this device has not completely synced within the interval, the never synced ones included. */
async function withoutRecentlySynced(trips: Trip[]): Promise<Trip[]> {
  const metas = await offlineDb.syncMeta.bulkGet(trips.map(t => t.id))
  const now = Date.now()
  return trips.filter((_trip, index) => {
    const age = now - (metas[index]?.completedAt ?? 0)
    // A negative age is a clock that was set back: nothing to rely on.
    return age < 0 || age >= START_SYNC_INTERVAL_MS
  })
}

/**
 * Why a sync did nothing. The settings screen shows these: a run that never
 * started used to be indistinguishable from a run that stored everything, so
 * "Download for offline use" reported success while the cache stayed at zero
 * and the user had no way to tell (#2228).
 */
export type SyncOutcome =
  | { status: 'done'; trips: number }
  | { status: 'skipped'; reason: 'busy' | 'offline' | 'signed-out' }

const signedOut: SyncOutcome = { status: 'skipped', reason: 'signed-out' }

function skipReason(): SyncOutcome | null {
  if (_syncing) return { status: 'skipped', reason: 'busy' }
  // isEffectivelyOffline, not navigator.onLine: work-offline is a switch the user
  // holds, and it survives a logout. A run started under it downloads over the
  // real connection while every repo read answers from a cache that logging out
  // just deleted, which is a sync that reports trips it did not store.
  if (isEffectivelyOffline()) return { status: 'skipped', reason: 'offline' }
  if (!isAuthed()) return signedOut
  return null
}

export const tripSyncManager = {
  /**
   * Sync all cache-eligible trips.
   * Evicts stale and user-disabled trips. Caches file blobs + map tiles in the
   * background. No-ops when offline. `skipRecent` does not download the trips
   * completely synced within the last hour again, so app starts in a row stay
   * cheap; their files, tiles and places still go on where an earlier start was
   * cut short. Nobody asked for that one, so on mobile data or with data saving
   * on it leaves the map tiles to the next sync.
   */
  async syncAll({ skipRecent = false }: { skipRecent?: boolean } = {}): Promise<SyncOutcome> {
    const skipped = skipReason()
    if (skipped) return skipped
    const isCurrent = trackSyncSession()
    _syncing = true
    try {
      const [{ trips }, archived] = await Promise.all([tripsApi.list() as Promise<{ trips: Trip[] }>, archivedTrips()])
      if (!isCurrent()) return signedOut
      const eligible = await reconcileTrips(trips, archived, isCurrent)
      if (!isCurrent()) return signedOut
      const kept = new Set(eligible.map(t => t.id))
      for (const id of [..._leftOut]) if (!kept.has(id)) _leftOut.delete(id)
      const toSync = skipRecent ? await withoutRecentlySynced(eligible) : eligible
      if (!isCurrent()) return signedOut

      for (const trip of toSync) {
        if (!isCurrent()) return signedOut
        try {
          await syncTrip(trip.id, isCurrent)
        } catch (err) {
          logFailedTrip(trip.id)(err)
        }
      }

      if (!isCurrent()) return signedOut
      // Cache global user data (tags + categories) without blocking syncAll.
      tagsApi.list().then(d => { if (isCurrent()) return upsertTags(d.tags) }).catch(() => {})
      categoriesApi.list().then(d => { if (isCurrent()) return upsertCategories(d.categories) }).catch(() => {})

      // Cache file blobs + map tiles in background (don't block syncAll)
      const tileUrl = useSettingsStore.getState().settings.map_tile_url || undefined
      const cartoKey = useSettingsStore.getState().settings.carto_api_key || undefined
      for (const trip of eligible) {
        if (!isCurrent()) return signedOut
        const files = await offlineDb.tripFiles.where('trip_id').equals(trip.id).toArray()
        cacheFilesForTrip(trip.id, files, isCurrent).catch(console.error)
      }

      if (!isCurrent()) return signedOut

      // Map tiles last, and only once the browser goes idle. syncAll runs right
      // after login, where the app is still mounting the first screen — starting
      // a bulk tile download into that leaves the UI waiting behind our own
      // background traffic.
      // The place cache is not tied to the tile setting. That switch is about
      // map tiles — "off keeps the cache to trip data + documents only" — and it
      // is turned off for space, tens of megabytes of them. A trip's places are
      // about a megabyte, and hanging them off that switch meant somebody who
      // turned it off got an empty offline search with no explanation, while
      // "prepare for offline" still reported success having stored no place at
      // all.
      whenIdle(async () => {
        for (const trip of eligible) {
          if (!isCurrent() || isEffectivelyOffline()) return
          const places = await offlineDb.places.where('trip_id').equals(trip.id).toArray()
          if (!isCurrent()) return
          // Tiles first when they are wanted: they are the bigger win, and the
          // two should not compete for the connection. Read per trip, so turning
          // them off stops the ones still to come.
          if (getOfflinePrefs().cacheTiles && !(skipRecent && isMeteredConnection())) {
            await prefetchTilesForTrip(trip.id, places, tileUrl, undefined, cartoKey).catch(console.error)
          }
          if (!isCurrent() || isEffectivelyOffline()) return
          await prefetchPlacesForTrip(trip.id, places).catch(console.error)
        }
      })
      return { status: 'done', trips: toSync.length }
    } finally {
      _syncing = false
    }
  },

  /**
   * Download the trips an earlier sync found with queued writes, once those
   * were sent. One that still holds some stays for the next call.
   */
  async syncLeftOut(): Promise<void> {
    if (_leftOut.size === 0 || skipReason()) return
    const isCurrent = trackSyncSession()
    for (const tripId of [..._leftOut].filter(isTripOfflineEnabled)) {
      if (!isCurrent()) return
      await syncTrip(tripId, isCurrent).catch(logFailedTrip(tripId))
    }
  },

  /**
   * "Prepare for offline" (#1135 ask 1): a fully-awaited sync the user runs while
   * still online so everything they need is guaranteed on-device before they go
   * offline. Unlike syncAll it awaits the file-blob and map-tile downloads up
   * front instead of deferring them to idle time, reports progress, and forces
   * the tile prefetch to run even for a bbox we believe is already cached.
   *
   * An explicit trip is downloaded by itself and kept on this device after it ends.
   * Returns how many trips were prepared, or why the run never started.
   */
  async prepareForOffline(onProgress?: (p: PrepareProgress) => void, selectedTrip?: Trip): Promise<SyncOutcome> {
    const skipped = skipReason()
    if (skipped) return skipped
    const isCurrent = trackSyncSession()
    _syncing = true
    try {
      // A trip must not gain a sync timestamp or a pin if its iOS UI is unavailable.
      await prepareOfflineUi()
      if (!isCurrent()) return signedOut
      const candidates = await offlineTripCandidates(isCurrent, selectedTrip)
      const total = candidates.length
      const prepared: Trip[] = []

      // 1) Trip bundles (structured data).
      let i = 0
      for (const trip of candidates) {
        if (!isCurrent()) return signedOut
        onProgress?.({ phase: 'trips', current: ++i, total, label: trip.title })
        try {
          if (!(await syncTripForOffline(trip, Boolean(selectedTrip), isCurrent))) return signedOut
          prepared.push(trip)
        } catch (err) {
          if (!isCurrent()) return signedOut
          if (selectedTrip) throw err
          console.error(`[tripSync] prepare failed for trip ${trip.id}:`, err)
        }
      }

      if (!isCurrent()) return signedOut

      // Global user data (tags + categories) — awaited here.
      await Promise.all([
        tagsApi.list().then(d => { if (isCurrent()) return upsertTags(d.tags) }).catch(() => {}),
        categoriesApi.list().then(d => { if (isCurrent()) return upsertCategories(d.categories) }).catch(() => {}),
      ])

      // 2) File blobs — awaited so "prepared" really means downloaded.
      i = 0
      for (const trip of prepared) {
        if (!isCurrent()) return signedOut
        onProgress?.({ phase: 'files', current: ++i, total: prepared.length, label: trip.title })
        const files = await offlineDb.tripFiles.where('trip_id').equals(trip.id).toArray()
        await cacheFilesForTrip(trip.id, files, isCurrent).catch(console.error)
      }

      if (!isCurrent()) return signedOut
      if (!(await prepareOfflineMaps(prepared, isCurrent, onProgress))) return signedOut
      onProgress?.({ phase: 'done', current: prepared.length, total: prepared.length })
      return { status: 'done', trips: prepared.length }
    } finally {
      _syncing = false
    }
  },

  /** Reset syncing flag — useful in tests. */
  _resetSyncing(): void {
    _syncing = false
  },
}

// Download tiles only when requested, but always cache the places needed for offline search.
async function prepareOfflineMaps(
  trips: Trip[], isCurrent: () => boolean, onProgress?: (p: PrepareProgress) => void,
): Promise<boolean> {
  const wantTiles = getOfflinePrefs().cacheTiles
  const tileUrl = useSettingsStore.getState().settings.map_tile_url || undefined
  const cartoKey = useSettingsStore.getState().settings.carto_api_key || undefined
  let i = 0
  for (const trip of trips) {
    if (!isCurrent()) return false
    // Reported only when there is a tile phase to report. The place
    // prefetch rides along quietly, the way it always did — it is a
    // megabyte, not the tens the progress bar exists for.
    if (wantTiles) onProgress?.({ phase: 'tiles', current: ++i, total: trips.length, label: trip.title })
    const places = await offlineDb.places.where('trip_id').equals(trip.id).toArray()
    if (!isCurrent()) return false
    if (wantTiles) {
      await prefetchTilesForTrip(trip.id, places, tileUrl, true, cartoKey).catch(console.error)
    }
    if (!isCurrent()) return false
    await prefetchPlacesForTrip(trip.id, places, true).catch(console.error)
  }
  return isCurrent()
}

async function prepareOfflineUi(): Promise<void> {
  // The trip bundle is unusable on iOS if WebKit cannot load the planner itself.
  if (!isAuthed() || !isNativeIos()) return
  const ready = await keepOfflineShellFresh(fetch, useSettingsStore.getState().settings.language, { verifyAssets: true })
  if (!ready) throw new Error('The offline app could not be cached')
}

async function offlineTripCandidates(isCurrent: () => boolean, selectedTrip?: Trip) {
  if (selectedTrip) return [selectedTrip]
  const [{ trips }, archived] = await Promise.all([tripsApi.list() as Promise<{ trips: Trip[] }>, archivedTrips()])
  return isCurrent() ? reconcileTrips(trips, archived, isCurrent) : []
}

async function syncTripForOffline(trip: Trip, pin: boolean, isCurrent: () => boolean) {
  await syncTrip(trip.id, isCurrent, true)
  if (!isCurrent()) return false
  if (pin) {
    setTripOfflineEnabled(trip.id, true)
    setTripPinned(trip.id, true)
  }
  return true
}
