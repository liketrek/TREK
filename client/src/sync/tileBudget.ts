/** Estimated average raster tile size in KB. */
const AVG_TILE_KB = 15;

/**
 * Hard cap on stored raster tiles (~180 MB), for the prefetcher and for every
 * service worker rule on a tile cache (vite.config.js).
 *
 * One value on purpose. Workbox counts a cache's entries by cache name, so the
 * rule with the lowest `maxEntries` trims the tiles of every other rule that
 * shares the cache, and a cap below the prefetch budget evicts tiles on arrival.
 */
export const MAX_TILES = Math.floor((180 * 1024) / AVG_TILE_KB); // = 12288
