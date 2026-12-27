/**
 * Map tile prefetcher — warms the Workbox 'map-tiles' cache for a trip's
 * bounding box so maps render offline.
 *
 * Algorithm:
 *   1. Compute bbox from trip's place coordinates + padding.
 *   2. For zooms 0–16, enumerate tile XYZ coordinates within bbox. The low
 *      zooms cost next to nothing (a handful of tiles) but are what the trip
 *      map actually opens at for a multi-city bbox — a z10 floor left the
 *      fitBounds view empty offline (#2180). The rectangle is widened to the
 *      screen that view fills, or the map opens with grey either side of the
 *      places.
 *   3. Stop when cumulative tile estimate exceeds MAX_TILES (~50 MB).
 *   4. Fetch each tile URL so the Service Worker CacheFirst handler caches it,
 *      at most TILE_CONCURRENCY at a time.
 *
 * The throttle is the important part: a wide trip enumerates thousands of
 * tiles, and dispatching them all at once buries every request the app itself
 * makes behind them in the Service Worker's fetch queue — the UI then sits on
 * a blank screen until the burst drains.
 *
 * Tile URL template format: Leaflet-compatible {z}/{x}/{y} with optional
 * {s} (subdomain) and {r} (retina suffix).
 */

import type { Place } from '../types'
import { offlineDb, upsertSyncMeta, type SyncMeta } from '../db/offlineDb'
import { trackSyncSession } from './authGate'
import { isEffectivelyOffline } from './networkMode'
import { isStoragePersisted } from './persistentStorage'
import { isOfflineForbiddenTemplate, isVectorStyle, normalizeTileUrl, resolveTileUrl, withTileApiKey } from '../utils/tileUrl'
import { OFM_DARK, OFM_POSITRON } from '../constants/mapDefaults'
import { clearVectorCache, isGone, prefetchStyleAssets, prefetchVectorForPlaces } from './glPrefetcher'
import { isNativeIos } from '../native/platform'
import { isIosDevice } from '../utils/iosDevice'
import { openCacheStorage } from './openCacheStorage'
import { GL_TILE_CACHE, hasGlRasterCache } from './glTileCache'
import { MAX_TILES } from './tileBudget'
import { useSettingsStore } from '../store/settingsStore'
import { MAPLIBRE_FROM_TEMPLATE } from '@trek/shared'

// ── Constants ─────────────────────────────────────────────────────────────────

/**
 * The tile budget on an iPhone or iPad. WebKit reads the origin's Cache Storage
 * before the service worker can answer the app's first request, and that read
 * grows with the number of entries: a full cache of 12,288 tiles held a home
 * screen app on a black screen for about 8 s on every cold start, about 0.7 ms
 * an entry (#3008). 2,048 keeps that near a second and still covers the zooms a
 * trip map opens at.
 */
export const IOS_MAX_TILES = 2048

/** How many tiles a prefetch may hold here: the iOS budget in Safari and its home screen apps. */
export function tileBudget(): number {
  return isIosDevice() && !isNativeIos() ? IOS_MAX_TILES : MAX_TILES
}

/**
 * Tile requests in flight at once.
 *
 * Low on purpose: these are background downloads competing with the live app
 * for the Service Worker's fetch handler, the connection pool and the origin's
 * IndexedDB queue (Workbox writes an expiration record per cached tile).
 */
export const TILE_CONCURRENCY = 6

/**
 * Deepest zoom prefetched when the browser refused persistent storage. Keeps the
 * padded quota cost of one trip in the low hundreds of megabytes rather than the
 * tens of gigabytes a full z16 run bills (#2228).
 */
export const UNPERSISTED_MAX_ZOOM = 12

/**
 * How long a completely downloaded area counts as stored. The caches drop tiles
 * on their own (30 days, or once they are full), so the area is walked again
 * well before an offline map runs empty.
 */
const TILES_FRESH_MS = 7 * 24 * 60 * 60 * 1000

/** Name of the Workbox runtime cache holding map tiles (see vite.config.js). */
const TILE_CACHE = 'map-tiles'

/** Leaflet draws raster tiles at 256 px, which is what makes a screen N tiles wide. */
const TILE_PX = 256

/** Map size to assume where there is no window (SSR, plain-node callers). */
const FALLBACK_MAP_PX = { width: 1024, height: 768 }

const DEFAULT_TILE_URL = OFM_POSITRON

/**
 * Must stay identical to Leaflet's `subdomains` default ('abc'), because the
 * index is taken modulo the list length: a fourth entry here shifts the host
 * for most tiles away from the one the TileLayer will ask for, so the prefetch
 * fills the cache under URLs the map never requests. It also produced the dead
 * d.tile.openstreetmap.org lookups in #1733.
 */
const SUBDOMAINS = ['a', 'b', 'c']

/**
 * Pick the subdomain from the tile coordinates, the way Leaflet does.
 *
 * It has to be a pure function of x/y: a rotating counter hands the same tile a
 * different host on every run, which both defeats the cache lookup below and
 * stores the tile once per host.
 */
function subdomainFor(x: number, y: number): string {
  return SUBDOMAINS[Math.abs(x + y) % SUBDOMAINS.length]
}

// ── Tile math ──────────────────────────────────────────────────────────────────

/** Longitude → fractional tile X, i.e. where in the tile grid a coordinate sits. */
function tileXFor(lng: number, zoom: number): number {
  return ((lng + 180) / 360) * Math.pow(2, zoom)
}

/** Latitude → fractional tile Y (Web Mercator, y increases southward). */
function tileYFor(lat: number, zoom: number): number {
  const latRad = (lat * Math.PI) / 180
  return (
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * Math.pow(2, zoom)
  )
}

/** Longitude → tile X at given zoom. */
export function lngToTileX(lng: number, zoom: number): number {
  return Math.floor(tileXFor(lng, zoom))
}

/** Latitude → tile Y at given zoom (Web Mercator, y increases southward). */
export function latToTileY(lat: number, zoom: number): number {
  return Math.floor(tileYFor(lat, zoom))
}

/** Expand a single-point bbox to min 0.1° span (~10 km) in each axis. */
function ensureMinSpan(min: number, max: number, minSpan = 0.1): [number, number] {
  if (max - min < minSpan) {
    const mid = (min + max) / 2
    return [mid - minSpan / 2, mid + minSpan / 2]
  }
  return [min, max]
}

// ── Public types ──────────────────────────────────────────────────────────────

export interface TileBbox {
  minLat: number
  maxLat: number
  minLng: number
  maxLng: number
}

// ── Core logic ────────────────────────────────────────────────────────────────

/**
 * Compute the bounding box for a list of places with optional padding.
 * Returns null if no places have coordinates.
 */
export function computeBbox(places: Place[], paddingFraction = 0.1): TileBbox | null {
  const valid = places.filter(p => p.lat !== null && p.lng !== null)
  if (valid.length === 0) return null

  const lats = valid.map(p => p.lat as number)
  const lngs = valid.map(p => p.lng as number)

  const [rawMinLat, rawMaxLat] = ensureMinSpan(Math.min(...lats), Math.max(...lats))
  const [rawMinLng, rawMaxLng] = ensureMinSpan(Math.min(...lngs), Math.max(...lngs))

  const latPad = (rawMaxLat - rawMinLat) * paddingFraction
  const lngPad = (rawMaxLng - rawMinLng) * paddingFraction

  return {
    minLat: Math.max(-85.0511, rawMinLat - latPad),
    maxLat: Math.min(85.0511, rawMaxLat + latPad),
    minLng: Math.max(-180, rawMinLng - lngPad),
    maxLng: Math.min(180, rawMaxLng + lngPad),
  }
}

/**
 * The map column is narrower than the window, so taking the window overstates
 * it. That is the safe direction: it only ever widens the rectangle below.
 */
function mapSizePx(): { width: number; height: number } {
  if (typeof window === 'undefined') return FALLBACK_MAP_PX
  return {
    width: window.innerWidth || FALLBACK_MAP_PX.width,
    height: window.innerHeight || FALLBACK_MAP_PX.height,
  }
}

/**
 * Tile rectangle to prefetch at one zoom: the bbox, widened to the screen the
 * trip map opens on.
 *
 * fitBounds fills the container, so the opening view is only as tight as the
 * bbox on the axis that limits it: a north-south trip opens with several times
 * the bbox's longitude in view. Prefetching the places extent alone left that
 * view grey to the left and right of the trip (#2180). From the zoom where the
 * bbox outgrows the screen the widening adds nothing, so it costs a few dozen
 * tiles at the low zooms and nothing at the detail ones.
 */
export function tileRange(
  bbox: TileBbox,
  zoom: number,
): { minX: number; maxX: number; minY: number; maxY: number } {
  const { width, height } = mapSizePx()
  const west = tileXFor(bbox.minLng, zoom)
  const east = tileXFor(bbox.maxLng, zoom)
  const north = tileYFor(bbox.maxLat, zoom)
  const south = tileYFor(bbox.minLat, zoom)

  // The camera centres the bbox in projected space, the way computeMapViewport does.
  const centerX = (west + east) / 2
  const centerY = (north + south) / 2
  const halfScreenX = width / 2 / TILE_PX
  const halfScreenY = height / 2 / TILE_PX

  const last = Math.pow(2, zoom) - 1
  const clamp = (value: number) => Math.max(0, Math.min(last, Math.floor(value)))

  return {
    minX: clamp(Math.min(west, centerX - halfScreenX)),
    maxX: clamp(Math.max(east, centerX + halfScreenX)),
    minY: clamp(Math.min(north, centerY - halfScreenY)),
    maxY: clamp(Math.max(south, centerY + halfScreenY)),
  }
}

/**
 * Count tiles that would be fetched across the zoom range for a bbox.
 * Used to enforce the size guard without actually fetching.
 */
export function countTiles(bbox: TileBbox, minZoom: number, maxZoom: number): number {
  let total = 0
  for (let z = minZoom; z <= maxZoom; z++) {
    const { minX, maxX, minY, maxY } = tileRange(bbox, z)
    total += (maxX - minX + 1) * (maxY - minY + 1)
    if (total > tileBudget()) return total
  }
  return total
}

/**
 * Build the concrete tile URL for given z/x/y from a Leaflet template.
 * Rotates through subdomains (a–c).
 *
 * The template is normalized first: this function is also reached with a raw
 * admin default rather than the value from the settings store, so the OSM
 * sharding rewrite has to happen here too.
 *
 * The CARTO key is appended here as well, and it has to be: the Workbox cache is
 * keyed on the whole URL including the query, so a tile prefetched without the
 * key is a tile the map never asks for.
 */
export function buildTileUrl(template: string, z: number, x: number, y: number, cartoKey?: string): string {
  return withTileApiKey(normalizeTileUrl(template), cartoKey)
    .replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y))
    .replace('{s}', subdomainFor(x, y))
    .replace('{r}', '')
}

/**
 * Enumerate the tile coordinates to prefetch, lowest zoom first, stopping at
 * the zoom level whose tiles would push the total past the budget (tileBudget).
 */
function enumerateTiles(
  bbox: TileBbox,
  minZoom: number,
  maxZoom: number,
): Array<[z: number, x: number, y: number]> {
  const coords: Array<[number, number, number]> = []
  const budget = tileBudget()

  for (let z = minZoom; z <= maxZoom; z++) {
    const { minX, maxX, minY, maxY } = tileRange(bbox, z)

    if (coords.length + (maxX - minX + 1) * (maxY - minY + 1) > budget) break

    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) coords.push([z, x, y])
    }
  }

  return coords
}

/** Open the tile cache, or null where Cache Storage isn't available. */
async function openTileCache(cacheName: string = TILE_CACHE): Promise<Cache | null> {
  return openCacheStorage(cacheName)
}

/**
 * Whether the user's map fetches this template as a GL map: MapLibre drawing it
 * through the `trek:template` keyword, from a host whose CORS answers the
 * service worker keeps (glTileCache.ts). Such tiles are fetched with CORS into
 * map-tiles-gl, every other template as Leaflet's images into map-tiles, never
 * both, so a trip's tiles count once against the one budget.
 */
function fetchedAsGl(template: string): boolean {
  const { map_provider: provider, maplibre_style: style } = useSettingsStore.getState().settings
  return provider === 'maplibre-gl' && style === MAPLIBRE_FROM_TEMPLATE && hasGlRasterCache(template)
}

/**
 * The URL a GL map requests for a tile: Leaflet's shard, since both pick it by
 * (x + y) modulo the shard count, and `{r}` as `@2x` on a dense screen, as the
 * map's raster style decides it (components/Map/basemapSpec.ts).
 */
function buildGlTileUrl(template: string, z: number, x: number, y: number, cartoKey?: string): string {
  return buildTileUrl(template.replace('{r}', isDenseScreen() ? '@2x' : ''), z, x, y, cartoKey)
}

function isDenseScreen(): boolean {
  return typeof window !== 'undefined' && window.devicePixelRatio > 1
}

/** Everything besides the area that decides which tiles a trip gets. */
function tileOptionsKey(template: string, maxZoom: number): string {
  if (isVectorStyle(template)) return template
  const gl = fetchedAsGl(template)
  return JSON.stringify([template, maxZoom, tileBudget(), gl, gl && isDenseScreen()])
}

/** Whether a tile needs no further request: stored, unreadable by design (no-cors), or not on the server. */
function isSettled(res: Response): boolean {
  return res.ok || res.type === 'opaque' || isGone(res.status)
}

/**
 * Prefetch tiles for a bbox into the Service Worker cache.
 * Stops at the zoom level where the size cap would be exceeded.
 * No-ops when:
 *   - offline
 *   - no active Service Worker (tiles won't be cached anyway)
 *   - total tile count exceeds MAX_TILES before even starting zoom 10
 *
 * Resolves once every tile has been dealt with, so callers that need the tiles
 * on disk ("prepare for offline") can simply await it. Callers that don't
 * (background sync) leave the promise floating.
 *
 * Returns the number of tiles actually fetched — tiles already in the cache are
 * skipped without touching the network, and a request the browser refused is not
 * counted at all.
 */
export async function prefetchTiles(
  bbox: TileBbox,
  tileUrlTemplate: string,
  minZoom = 0,
  maxZoom = 16,
  cartoKey?: string,
): Promise<number> {
  return (await runPrefetch(bbox, tileUrlTemplate, { minZoom, maxZoom, cartoKey, isCurrent: trackSyncSession() })).fetched
}

/** `prefetchTiles`, also saying whether no tile was left for a later run. */
async function runPrefetch(
  bbox: TileBbox,
  tileUrlTemplate: string,
  { minZoom, maxZoom, cartoKey, isCurrent }: {
    minZoom: number
    maxZoom: number
    cartoKey?: string
    isCurrent: () => boolean
  },
): Promise<{ fetched: number; complete: boolean }> {
  // Without service workers no tile is ever kept, so none is missing either.
  if (!('serviceWorker' in navigator)) return { fetched: 0, complete: true }
  if (isEffectivelyOffline() || !isCurrent() || !navigator.serviceWorker.controller) {
    return { fetched: 0, complete: false }
  }

  const coords = enumerateTiles(bbox, minZoom, maxZoom)
  if (coords.length === 0) return { fetched: 0, complete: true }

  const gl = fetchedAsGl(tileUrlTemplate)
  // Checking Cache Storage from here is far cheaper than letting the request
  // reach the SW's CacheFirst handler, so a resumed or repeated prefetch over a
  // warm cache costs almost nothing.
  const cache = await openTileCache(gl ? GL_TILE_CACHE : TILE_CACHE)

  let cursor = 0
  let fetched = 0
  let complete = true

  async function worker(): Promise<void> {
    while (cursor < coords.length) {
      // Going offline or logging out mid-run abandons the rest of the queue.
      if (isEffectivelyOffline() || !isCurrent()) {
        complete = false
        return
      }

      const [z, x, y] = coords[cursor++]
      const url = (gl ? buildGlTileUrl : buildTileUrl)(tileUrlTemplate, z, x, y, cartoKey)

      if (cache && (await cache.match(url))) continue
      if (!isCurrent()) return

      // The SW CacheFirst handler stores the response. A rejected request (a CSP
      // refusal, a provider that is down, DNS) leaves nothing in the cache and
      // must not count towards the tally the caller logs as tiles cached: that
      // is what let a fully blocked prefetch still report success (#2180).
      try {
        const res = await fetch(url, { mode: gl ? 'cors' : 'no-cors' })
        fetched++
        if (!isSettled(res)) complete = false
      } catch {
        complete = false
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(TILE_CONCURRENCY, coords.length) }, worker),
  )

  return { fetched, complete }
}

const TRIM_KEY = 'trek_tile_trim_at'
const TRIM_EVERY_MS = 24 * 60 * 60 * 1000

/**
 * Brings a tile cache on an iPhone or iPad back within IOS_MAX_TILES, oldest
 * tiles first (Cache Storage lists keys in the order they were stored). The
 * service worker's own limit is the same on every platform, so a cache filled
 * before this budget, or by browsing, still grows past it there (#3008).
 *
 * Reading the keys of a large cache is itself slow on iOS, so this runs at most
 * once a day and only when called after the app is up. Returns how many tiles
 * it removed.
 */
export async function trimTileCacheForIos(now = Date.now()): Promise<number> {
  if (!isIosDevice() || isNativeIos()) return 0
  try {
    const last = Number(localStorage.getItem(TRIM_KEY) || 0)
    if (now - last < TRIM_EVERY_MS) return 0
    localStorage.setItem(TRIM_KEY, String(now))
  } catch {
    return 0
  }
  try {
    // Both tile caches: a template MapLibre draws fills map-tiles-gl instead.
    let removed = 0
    for (const name of [TILE_CACHE, GL_TILE_CACHE]) {
      const cache = await openTileCache(name)
      if (!cache) continue
      const keys = await cache.keys()
      const surplus = keys.slice(0, Math.max(0, keys.length - IOS_MAX_TILES))
      for (const request of surplus) await cache.delete(request)
      removed += surplus.length
    }
    return removed
  } catch {
    // Cache Storage refused: the tiles stay as they are and tomorrow tries again.
    return 0
  }
}

/** Trims the iOS tile cache once the app has started, never in the way of its first screens. */
export function scheduleTileCacheTrim(delayMs = 15_000): void {
  if (!isIosDevice() || isNativeIos()) return
  window.setTimeout(() => {
    void trimTileCacheForIos()
  }, delayMs)
}

/** Goes up with every clear, so a download that was running then does not count its area as stored. */
let cacheGeneration = 0

/**
 * Drop the pre-downloaded map-tile cache. Called when the user turns off
 * "store map tiles offline" (#1135 ask 2) so the bulk tile storage — the real
 * "whole world map" concern — is reclaimed immediately.
 */
export async function clearTileCache(): Promise<void> {
  cacheGeneration++
  try {
    if (typeof caches !== 'undefined') {
      await caches.delete(TILE_CACHE)
      await caches.delete(GL_TILE_CACHE)
    }
  } catch {
    /* Cache Storage unavailable (no SW / private mode) — nothing to clear */
  }

  // The vector basemap lives in its own runtime cache and has to go with it,
  // or "clear offline maps" leaves the larger half on disk.
  await clearVectorCache()

  // Drop the recorded bboxes too, otherwise prefetchTilesForTrip would consider
  // these trips done and never refill the cache we just emptied.
  try {
    const metas = await offlineDb.syncMeta.toArray()
    await Promise.all(
      metas
        .filter(m => m.tilesBbox !== null)
        .map(m => upsertSyncMeta({ ...m, tilesBbox: null })),
    )
  } catch (err) {
    console.error('[tilePrefetch] failed to reset tile bboxes:', err)
  }
}

/** Same bbox to within ~1 m — i.e. the trip's places haven't moved. */
function sameBbox(a: [number, number, number, number], b: TileBbox): boolean {
  return (
    Math.abs(a[0] - b.minLng) < 1e-5 &&
    Math.abs(a[1] - b.minLat) < 1e-5 &&
    Math.abs(a[2] - b.maxLng) < 1e-5 &&
    Math.abs(a[3] - b.maxLat) < 1e-5
  )
}

/** The OpenFreeMap styles the offline fallback draws; they share one tile set. */
const OFFLINE_BASEMAPS: readonly string[] = [OFM_POSITRON, OFM_DARK]

/**
 * The offline basemap is a best-effort extra: a failed request leaves its tile
 * uncached and the next sync tries again, so it stops neither the raster run
 * nor the sync.
 */
function basemapFailed(): null {
  return null
}

/**
 * The trip's region of the offline basemap: the light style's tiles, style,
 * sprite and glyphs, and the dark style's own style, sprite and glyphs on top,
 * whose tiles are the same ones. Returns whether all of it is stored.
 */
async function prefetchOfflineBasemap(places: Place[], template: string, cancelled: () => boolean): Promise<boolean> {
  const light = template === OFM_DARK ? OFM_DARK : OFM_POSITRON
  const other = light === OFM_DARK ? OFM_POSITRON : OFM_DARK
  const region = await prefetchVectorForPlaces(places, light, cancelled).catch(basemapFailed)
  if (cancelled()) return false
  const otherStyle = await prefetchStyleAssets(other, computeBbox(places)).catch(basemapFailed)
  return Boolean(region?.complete && otherStyle)
}

/**
 * Full pipeline: compute bbox → guard → prefetch → update syncMeta.
 * Designed to be called fire-and-forget from tripSyncManager.
 *
 * Set `force` to prefetch even when this bbox was already covered by an earlier
 * run — the "prepare for offline" path does, so the user gets a guarantee
 * rather than a promise based on our own bookkeeping.
 */
export async function prefetchTilesForTrip(
  tripId: number,
  places: Place[],
  tileUrlTemplate?: string,
  force = false,
  cartoKey?: string,
): Promise<void> {
  const sameSession = trackSyncSession()
  const generation = cacheGeneration
  const isCurrent = () => sameSession() && generation === cacheGeneration
  if (!isCurrent()) return
  // Resolved rather than taken raw, so a keyless CARTO template pre-downloads the
  // basemap the map will actually draw instead of a few thousand watermarks.
  const template = resolveTileUrl(tileUrlTemplate, DEFAULT_TILE_URL, cartoKey)
  const bbox = computeBbox(places)
  if (!bbox) return

  // When the browser refused persistent storage the raster depth is capped, for
  // the reasons given at the raster run below.
  const maxZoom = isStoragePersisted() ? 16 : UNPERSISTED_MAX_ZOOM
  const tilesKey = tileOptionsKey(template, maxZoom)

  // Same area, same basemap, completely downloaded → the tiles are already
  // there. Skipping outright keeps a routine sync from re-walking thousands of
  // tile URLs, and from trading tiles between trips that do not fit the shared
  // caches together.
  const existing = await offlineDb.syncMeta.get(tripId)
  if (!isCurrent()) return
  if (!force && existing && tilesStored(existing, bbox, tilesKey)) return
  const screen = mapSizePx()

  // The default basemap is a vector style, and walking a {z}/{x}/{y} template
  // over one would fetch nothing the map ever asks for. A user who configured
  // their own raster template keeps the path below unchanged.
  const cancelled = () => isEffectivelyOffline() || !isCurrent()
  // Whatever the map is set to, the trip's region of the offline basemap goes
  // along: offline, a Mapbox map or one the device cannot serve switches to it
  // (components/Map/offlineBasemap.ts).
  const basemapStored = await prefetchOfflineBasemap(places, template, cancelled)
  if (!isCurrent()) return

  if (isVectorStyle(template)) {
    const { tiles, complete: styleComplete } = OFFLINE_BASEMAPS.includes(template)
      ? { tiles: 0, complete: true }
      : await prefetchVectorForPlaces(places, template, cancelled)
    await recordTiles(tripId, basemapStored && styleComplete ? bbox : null, tilesKey, screen, isCurrent)
    if (tiles > 0) console.info(`[tilePrefetch] trip ${tripId}: cached ${tiles} vector tiles`)
    return
  }

  // Zoom-clamp rather than skip: prefetchTiles fills zooms low→high and stops
  // once MAX_TILES is reached, so large (region / road-trip) bboxes still get
  // their lower zooms cached instead of being skipped entirely.
  //
  // NOTE: opaque (no-cors) tile responses are padded by Chromium to ~7 MB each
  // for quota accounting, so the real on-disk budget is far below 180 MB. We
  // keep no-cors deliberately: switching to cors would break self-hosted/custom
  // tile providers that don't send CORS headers. To stop the browser evicting
  // these tiles under the inflated quota, we request persistent storage at app
  // init instead (sync/persistentStorage.ts).
  //
  // When that request was refused, the padding stops being an accounting detail:
  // a full run bills this origin tens of gigabytes it is not exempt from, and
  // the browser answers by evicting the whole bucket, including the precached
  // app shell, which then never comes back on its own. So cap the depth instead.
  // The shallow zooms are the ones the trip map actually opens at and cost a few
  // dozen tiles (#2180); the deep ones are the volume, and they are what the
  // user loses rather than the ability to start the app at all (#2228).
  //
  // Not for a host whose tiles may not be stored (OSM's tile usage policy), and
  // not inside the iOS app, whose WebView runs no service worker to serve them:
  // the offline basemap above stands in there.
  const raster = isOfflineForbiddenTemplate(template) || isNativeIos()
    ? { fetched: 0, complete: true }
    : await runPrefetch(bbox, template, { minZoom: 0, maxZoom, cartoKey, isCurrent })

  await recordTiles(tripId, basemapStored && raster.complete ? bbox : null, tilesKey, screen, isCurrent)

  if (raster.fetched > 0) {
    console.info(`[tilePrefetch] trip ${tripId}: cached ${raster.fetched} tiles`)
  }
}

/** Whether an earlier run stored all tiles of this area with these options, recently enough to still have them. */
function tilesStored(meta: SyncMeta, bbox: TileBbox, tilesKey: string): boolean {
  if (!meta.tilesBbox || !sameBbox(meta.tilesBbox, bbox) || meta.tilesKey !== tilesKey) return false
  // A larger window opens on more of the map than the run went for (tileRange).
  const [width, height] = meta.tilesScreen ?? [0, 0]
  const screen = mapSizePx()
  if (screen.width > width || screen.height > height) return false
  return Date.now() - (meta.tilesStoredAt ?? 0) < TILES_FRESH_MS
}

/** Notes the area a complete run stored; null after an incomplete one, so the next sync goes on with it. */
async function recordTiles(
  tripId: number,
  bbox: TileBbox | null,
  tilesKey: string,
  startedOn: { width: number; height: number },
  isCurrent: () => boolean,
): Promise<void> {
  if (!isCurrent()) return
  const meta = await offlineDb.syncMeta.get(tripId)
  // A window turned or resized meanwhile counts with what both sizes share.
  const screen = mapSizePx()
  if (meta && isCurrent()) {
    await upsertSyncMeta({
      ...meta,
      tilesBbox: bbox && [bbox.minLng, bbox.minLat, bbox.maxLng, bbox.maxLat],
      tilesKey,
      tilesStoredAt: Date.now(),
      tilesScreen: [Math.min(screen.width, startedOn.width), Math.min(screen.height, startedOn.height)],
    })
  }
}
