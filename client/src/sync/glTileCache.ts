/**
 * The service worker cache for raster tiles a GL map fetches.
 *
 * Leaflet loads a tile as an `<img>` without CORS, and the offline prefetch
 * fetches tiles `no-cors` the same way, so `map-tiles` holds opaque responses.
 * A GL map reads a tile with a CORS fetch and cannot use an opaque answer: with
 * one in the cache under the same URL, every such tile failed, which is what
 * broke the OpenTopoMap layer of the GL tour maps once Leaflet had drawn it.
 * So a CORS request for a raster tile goes into a cache of its own that keeps
 * only readable answers, and Leaflet's requests stay where they were.
 *
 * The hosts are the raster presets whose tiles `map-tiles` keeps for Leaflet
 * (vite.config.js), apart from Amap, whose GCJ-02 tiles a GL map never draws.
 * OpenHikingMap and CyclOSM are left out on purpose: their usage policies allow
 * no offline copy, which is why `map-tiles` has no rule for them either.
 */

/** Cache Storage name; vite.config.js names it in its rule, the prefetcher writes and clears it. */
export const GL_TILE_CACHE = 'map-tiles-gl';

/**
 * Workbox `urlPattern` for that cache. Workbox writes this function into the
 * service worker by its source text, so it must not reach anything outside its
 * own body: the host list stays inline.
 */
export function isGlRasterTileRequest({ url, request }: { url: URL; request: Pick<Request, 'mode'> }): boolean {
  if (request.mode !== 'cors' || url.protocol !== 'https:') return false;
  const hosts = [
    'basemaps.cartocdn.com',
    '*.basemaps.cartocdn.com',
    'tile.openstreetmap.org',
    '*.tile.openstreetmap.org',
    'tile.openstreetmap.de',
    'tiles.stadiamaps.com',
    'tile.opentopomap.org',
    '*.tile.opentopomap.org',
  ];
  const host = url.hostname.toLowerCase();
  return hosts.some((entry) => (entry.startsWith('*.') ? host.endsWith(entry.slice(1)) : host === entry));
}

/** Whether prefetch and the service worker can keep readable GL tiles for this template. */
export function hasGlRasterCache(template: string): boolean {
  try {
    const url = new URL(template.replace(/\{s\}/g, 'a'));
    return isGlRasterTileRequest({ url, request: { mode: 'cors' } });
  } catch {
    return false;
  }
}
