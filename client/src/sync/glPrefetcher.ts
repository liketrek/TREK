/**
 * Pre-download of a vector basemap, for the trips the user marked for offline.
 *
 * The raster prefetcher next door walks a {z}/{x}/{y} template and is done. A
 * vector style is four different things instead: the style document, the
 * TileJSON it points at, the sprite sheet and the glyph ranges its labels are
 * set in, and only then the .pbf tiles themselves.
 *
 * It is cheaper than what it replaces, not more expensive. Measured over the
 * Berlin bounding box TREK would compute: raster z10-16 is 2237 requests and
 * 34.6 MB and stops being useful above z16, while vector z10-14 is 177 requests
 * and 32.1 MB and stays sharp at every zoom above that, because MapLibre scales
 * the z14 tile rather than asking for another one.
 *
 * The style, sprite and glyphs are per device rather than per trip: about
 * 980 KB once, not per journey.
 */
import { computeBbox, tileRange, type TileBbox } from './tilePrefetcher'
import type { Place } from '../types'
import { isEffectivelyOffline } from './networkMode'
import { openCacheStorage } from './openCacheStorage'
import { isNativeIos } from '../native/platform'

/** OpenFreeMap serves vector tiles up to z14 and overzooms from there. */
const VECTOR_MAX_ZOOM = 14
// Zoom 0, not 10: MapLibre can only overzoom upward, so a wide trip opening at
// its fitBounds zoom (z6–9) rendered nothing offline with a z10 floor (#2180).
// The low zooms cost a few dozen tiles at most.
const VECTOR_MIN_ZOOM = 0

/**
 * Requests in flight. OpenFreeMap allows offline downloads with at most four
 * parallel requests, at most 3000 tiles and at most 50 MB each
 * (openfreemap.org/tos), so the run keeps under all three.
 */
const CONCURRENCY = 4

/** Byte budget per run, the 50 MB OpenFreeMap allows for one download. */
const MAX_RUN_BYTES = 50 * 1024 * 1024

/**
 * Hard cap on vector tiles per run. Each is far larger than a raster tile but
 * there are far fewer of them; this is roughly the same byte budget.
 */
const MAX_VECTOR_TILES = 2000

/** Workbox runtime cache for the vector basemap (see vite.config.js). */
export const VECTOR_CACHE = 'gl-map-offline'

/**
 * Glyph ranges every map needs: Latin, Greek, Cyrillic, Hebrew, Arabic and the
 * punctuation blocks. A label needs the range its codepoints fall in; asking for
 * all 256 ranges would download megabytes of scripts nobody on this map renders.
 */
const GLYPH_RANGES = ['0-255', '256-511', '512-767', '768-1023', '1024-1279', '1280-1535', '1536-1791', '8192-8447', '8448-8703']

/** One range string per 256 codepoints from `from` up to `to`. */
function rangesBetween(from: number, to: number): string[] {
  const out: string[] = []
  for (let start = from - (from % 256); start <= to; start += 256) out.push(`${start}-${start + 255}`)
  return out
}

/**
 * Scripts whose labels a trip in that part of the world shows in the local
 * name, so a trip there gets their ranges too, or its labels render blank
 * offline. Boxes are generous [minLng, minLat, maxLng, maxLat].
 */
const REGIONAL_GLYPHS: { box: [number, number, number, number]; ranges: string[] }[] = [
  // China, Japan, Korea, Taiwan: kana and CJK punctuation, unified ideographs, Hangul, full-width forms.
  {
    box: [73, 18, 146, 54],
    ranges: [...rangesBetween(0x3000, 0x30ff), ...rangesBetween(0x4e00, 0x9fff), ...rangesBetween(0xac00, 0xd7af), ...rangesBetween(0xff00, 0xffef)],
  },
  // Thailand, Laos, Cambodia, Myanmar.
  { box: [92, 5, 110, 28], ranges: rangesBetween(0x0e00, 0x0eff).concat(rangesBetween(0x1000, 0x109f), rangesBetween(0x1780, 0x17ff)) },
  // India, Nepal, Bangladesh, Sri Lanka: Devanagari through Malayalam, Sinhala.
  { box: [60, 5, 98, 36], ranges: rangesBetween(0x0900, 0x0dff) },
  // Georgia and Armenia.
  { box: [39, 38, 47, 44], ranges: rangesBetween(0x0530, 0x058f).concat(rangesBetween(0x10a0, 0x10ff)) },
  // Ethiopia and Eritrea.
  { box: [33, 3, 48, 18], ranges: rangesBetween(0x1200, 0x139f) },
]

/** The glyph ranges a map of `bbox` needs: the common ones plus its region's scripts. */
function glyphRangesFor(bbox: TileBbox | null): string[] {
  const out = new Set(GLYPH_RANGES)
  if (bbox) {
    for (const { box, ranges } of REGIONAL_GLYPHS) {
      const overlaps = bbox.minLng <= box[2] && bbox.maxLng >= box[0] && bbox.minLat <= box[3] && bbox.maxLat >= box[1]
      if (overlaps) for (const r of ranges) out.add(r)
    }
  }
  return [...out]
}

interface StyleSource {
  type?: string
  url?: string
  tiles?: string[]
  minzoom?: number
  maxzoom?: number
}

/** One tiled source of the style, with the zooms it actually serves. */
interface TileSource {
  template: string
  minZoom: number
  maxZoom: number
  vector: boolean
}

/** A style's tiled sources, and whether everything it names was read and stored. */
interface StyleSources {
  sources: TileSource[]
  complete: boolean
}

interface StyleDoc {
  sprite?: string
  glyphs?: string
  sources?: Record<string, StyleSource>
  layers?: { layout?: { 'text-font'?: string[] } }[]
}

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    // cors, not no-cors: an opaque response cannot be read, and MapLibre would
    // find a zero-byte body in the cache. OpenFreeMap sends access-control-allow-origin.
    const res = await fetch(url, { mode: 'cors' })
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  }
}

/** Every font stack the style actually asks for, deduped. */
function fontStacks(style: StyleDoc): string[] {
  const stacks = new Set<string>()
  for (const layer of style.layers ?? []) {
    const fonts = layer.layout?.['text-font']
    if (fonts?.length) stacks.add(fonts.join(','))
  }
  return [...stacks]
}

/**
 * Warm one URL into the cache, unless it is already there.
 *
 * Checking Cache Storage directly is much cheaper than letting the request reach
 * the Service Worker's handler, so a repeated or resumed run over a warm cache
 * costs almost nothing. Same reasoning as the raster side.
 *
 * Returns the bytes it fetched, 0 when there was nothing to fetch, and null when
 * the URL is still missing and a later run should ask again.
 */
async function warm(cache: Cache | null, url: string): Promise<number | null> {
  try {
    if (cache && (await cache.match(url))) return 0
    const res = await fetch(url, { mode: 'cors' })
    if (!res.ok) return isGone(res.status) ? 0 : null
    await cache?.put(url, res.clone())
    return await sizeOf(res)
  } catch {
    return null
  }
}

/** The server has no such file, so asking again brings nothing. */
export function isGone(status: number): boolean {
  return status === 404 || status === 410
}

async function openVectorCache(): Promise<Cache | null> {
  return openCacheStorage(VECTOR_CACHE)
}

/**
 * Tile URLs covering the box, vector sources first and low zoom first within
 * each, so a truncated run is still useful. A source is only asked for the
 * zooms it serves: OpenFreeMap's shaded relief stops at z6 and answers 404
 * above it.
 */
function enumerateTileUrls(bbox: TileBbox, sources: TileSource[]): string[] {
  const out: string[] = []
  for (const source of sources) {
    for (let z = Math.max(source.minZoom, VECTOR_MIN_ZOOM); z <= Math.min(source.maxZoom, VECTOR_MAX_ZOOM); z++) {
      if (!pushZoomTiles(out, source.template, bbox, z)) return out
    }
  }
  return out
}

/** One zoom's tiles of a source onto `out`; false once the run is full. */
function pushZoomTiles(out: string[], template: string, bbox: TileBbox, z: number): boolean {
  // Same screen-widened rectangle as the raster side: the opening fitBounds
  // view shows more than the places extent on the non-limiting axis (#2180).
  const { minX, maxX, minY, maxY } = tileRange(bbox, z)
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      out.push(template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)))
      if (out.length >= MAX_VECTOR_TILES) return false
    }
  }
  return true
}

/**
 * The style's tiled sources, vector first. A source given as a TileJSON
 * reference gets its template and zooms from there: the tile path carries a
 * planet version, and asking without that segment answers 200 with an empty
 * body, so it cannot be guessed. A source without tiles (GeoJSON) is skipped.
 */
async function readTileSources(style: StyleDoc, keep: (url: string) => Promise<void>): Promise<StyleSources> {
  const out: TileSource[] = []
  let complete = true
  for (const source of Object.values(style.sources ?? {})) {
    let { tiles, minzoom, maxzoom } = source
    if (!tiles?.[0] && source.url) {
      await keep(source.url)
      const tileJson = await fetchJson<{ tiles?: string[]; minzoom?: number; maxzoom?: number }>(source.url)
      if (!tileJson) complete = false
      tiles = tileJson?.tiles
      minzoom ??= tileJson?.minzoom
      maxzoom ??= tileJson?.maxzoom
    }
    if (!tiles?.[0]) continue
    out.push({
      template: tiles[0],
      minZoom: minzoom ?? VECTOR_MIN_ZOOM,
      maxZoom: maxzoom ?? VECTOR_MAX_ZOOM,
      vector: source.type !== 'raster' && source.type !== 'raster-dem',
    })
  }
  return { sources: out.sort((a, b) => Number(b.vector) - Number(a.vector)), complete }
}

/**
 * The device-wide half: the style, its TileJSON, the sprite and the glyphs.
 * Returns the vector tile URL template, or null when the style could not be read
 * or part of it could not be stored.
 */
export async function prefetchStyleAssets(styleUrl: string, bbox: TileBbox | null = null): Promise<string | null> {
  const style = await prefetchStyle(styleUrl, bbox)
  return style?.complete ? (style.sources[0]?.template ?? null) : null
}

async function prefetchStyle(styleUrl: string, bbox: TileBbox | null = null): Promise<StyleSources | null> {
  const cache = await openVectorCache()
  const style = await fetchJson<StyleDoc>(styleUrl)
  if (!style) return null
  let missed = 0
  const keep = async (url: string): Promise<void> => {
    if ((await warm(cache, url)) === null) missed++
  }
  await keep(styleUrl)

  if (style.sprite) {
    // Both densities, both parts: a style asks for whichever matches the screen.
    await Promise.all([
      keep(`${style.sprite}.json`),
      keep(`${style.sprite}.png`),
      keep(`${style.sprite}@2x.json`),
      keep(`${style.sprite}@2x.png`),
    ])
  }

  const glyphs = style.glyphs
  if (glyphs) {
    // Through the same pool as the tiles: a trip in East Asia asks for a few
    // hundred glyph ranges, and OpenFreeMap allows four requests at a time.
    const urls = fontStacks(style).flatMap(stack =>
      glyphRangesFor(bbox).map(range =>
        glyphs.replace('{fontstack}', encodeURIComponent(stack)).replace('{range}', range),
      ),
    )
    await inPool(urls, keep)
  }

  const read = await readTileSources(style, keep)
  return { sources: read.sources, complete: read.complete && missed === 0 }
}

export interface VectorPrefetchResult {
  tiles: number
  template: string | null
  /** Everything the trip needs of this style is stored; a run cut short or with failed requests is not. */
  complete: boolean
}

/**
 * Pre-download the vector basemap covering a trip's places.
 *
 * `isCancelled` is checked between tiles so going offline or logging out
 * abandons the rest of the queue rather than finishing it in the background.
 */
export async function prefetchVectorForPlaces(
  places: Place[],
  styleUrl: string,
  isCancelled: () => boolean = () => false,
): Promise<VectorPrefetchResult> {
  const nothing: VectorPrefetchResult = { tiles: 0, template: null, complete: false }
  if (isEffectivelyOffline()) return nothing
  // The iOS app has no service worker: with Cache Storage given up on, nothing
  // would keep what is downloaded, so nothing is downloaded.
  if (isNativeIos() && !(await openVectorCache())) return nothing

  const bbox = computeBbox(places)
  if (!bbox) return nothing

  const style = await prefetchStyle(styleUrl, bbox)
  const template = style?.sources[0]?.template ?? null
  if (!style?.sources.length || isCancelled()) return { ...nothing, template }

  const cache = await openVectorCache()
  const urls = enumerateTileUrls(bbox, style.sources)

  let cursor = 0
  let fetched = 0
  let missed = 0
  let bytes = 0

  async function worker(): Promise<void> {
    while (cursor < urls.length) {
      if (isCancelled() || isEffectivelyOffline() || bytes >= MAX_RUN_BYTES) return
      const url = urls[cursor++]
      if (!url) return
      const size = await warm(cache, url)
      if (size === null) {
        missed++
      } else if (size > 0) {
        fetched++
        bytes += size
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()))
  return { tiles: fetched, template, complete: style.complete && missed === 0 && cursor >= urls.length }
}

/**
 * The bytes a response brought, for the run's budget: the length header when
 * the server sends one, else the body itself, and at least 1 so a fetched tile
 * always counts as fetched.
 */
async function sizeOf(res: Response): Promise<number> {
  const header = Number(res.headers?.get('content-length'))
  if (header > 0) return header
  try {
    return (await res.blob()).size || 1
  } catch {
    return 1
  }
}

/** Runs `task` over `items`, CONCURRENCY at a time. */
async function inPool<T>(items: T[], task: (item: T) => Promise<unknown>): Promise<void> {
  let cursor = 0
  async function worker(): Promise<void> {
    while (cursor < items.length) {
      const item = items[cursor++]
      if (item === undefined) return
      await task(item)
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()))
}

/** Drop the offline vector basemap, alongside the raster cache. */
export async function clearVectorCache(): Promise<void> {
  try {
    await caches.delete(VECTOR_CACHE)
  } catch {
    // Nothing to clear, or storage is unavailable; the caller cannot act on it.
  }
}
