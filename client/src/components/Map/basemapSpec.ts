import { OPENFREEMAP_HOST, RASTER_TILE_HOSTS, mapConnectHostAllows } from '@trek/shared';

import {
  CYCLOSM_TILE_MAXZOOM,
  MAP_MAX_ZOOM,
  OPENHIKINGMAP_TILE_MAXZOOM,
  OPENTOPOMAP_TILE_MAXZOOM,
  attributionForTile,
} from '../../constants/mapDefaults';
import { isGcj02Basemap, resolveBasemap, templateHost } from '../../utils/tileUrl';

/**
 * The basemap a map draws, described once for every renderer.
 *
 * `resolveBasemap` answers what the user's template resolves to; this adds what a
 * renderer needs to draw it without reading the URL again. Leaflet takes the
 * raster `template` as it always did and expands its placeholders itself. A GL
 * raster source cannot: it gets `tiles`, the same template with the shard and
 * pixel-density placeholders decided exactly as Leaflet decides them, so both
 * renderers ask the provider for the same tiles. Pure and free of both GL SDKs.
 */
export type BasemapSpec = VectorBasemapSpec | RasterBasemapSpec;

interface VectorBasemapSpec {
  kind: 'vector';
  /** A MapLibre style document. */
  styleUrl: string;
}

interface RasterBasemapSpec {
  kind: 'raster';
  /** The resolved template as Leaflet takes it: placeholders kept, the CARTO key appended. */
  template: string;
  /** The template expanded for a GL raster source, one URL per shard. */
  tiles: string[];
  /** Raster presets serve 256px tiles; GL's default of 512 would draw one zoom level too coarse. */
  tileSize: 256;
  /** The deepest zoom the provider serves; deeper, the map scales its last tiles. */
  maxNativeZoom: number;
  attribution: string;
  /** `tms` when the template counts rows from the south (`{-y}`). */
  scheme: 'xyz' | 'tms';
  /** GCJ-02 tiles (Amap) only line up on a map that projects through that datum. */
  datum: 'wgs84' | 'gcj02';
  /** The template's host, shard placeholder kept: what a CSP check reads. */
  host: string;
}

/** The shards Leaflet substitutes for `{s}` when a layer names none, which no TREK layer does. */
const LEAFLET_SUBDOMAINS = ['a', 'b', 'c'];

/**
 * Providers that stop short of the map's own ceiling, by host. Asked for a deeper
 * tile they answer an error, so the source stops there and the map scales up.
 */
const MAX_NATIVE_ZOOM_BY_HOST: ReadonlyArray<readonly [RegExp, number]> = [
  [/(^|\.)tile\.opentopomap\.org$/i, OPENTOPOMAP_TILE_MAXZOOM],
  [/^tile\.openmaps\.fr$/i, OPENHIKINGMAP_TILE_MAXZOOM],
  [/\.tile-cyclosm\.openstreetmap\.fr$/i, CYCLOSM_TILE_MAXZOOM],
];

function maxNativeZoomFor(host: string): number {
  return MAX_NATIVE_ZOOM_BY_HOST.find(([pattern]) => pattern.test(host))?.[1] ?? MAP_MAX_ZOOM;
}

/** The screen's pixel density, 1 where there is no window to ask. */
function currentPixelRatio(): number {
  return typeof window !== 'undefined' && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
}

/**
 * `{s}` becomes one URL per shard, `{r}` becomes `@2x` on any screen denser than
 * one device pixel per CSS pixel (Leaflet's `Browser.retina`, so 1.25 counts),
 * and `{-y}` becomes `{y}`, the row order moving into `scheme` instead.
 */
function glTiles(template: string, pixelRatio: number): string[] {
  const decided = template.replace(/\{r\}/g, pixelRatio > 1 ? '@2x' : '').replace(/\{-y\}/g, '{y}');
  if (!decided.includes('{s}')) return [decided];
  return LEAFLET_SUBDOMAINS.map((shard) => decided.replace(/\{s\}/g, shard));
}

/**
 * What a map should draw, given the user's template and the app's default.
 * Same arguments and the same choice as `resolveBasemap`; `pixelRatio` is there
 * for the tests and defaults to the screen's.
 */
export function resolveBasemapSpec(
  template: string | null | undefined,
  fallback: string,
  cartoKey?: string | null,
  pixelRatio: number = currentPixelRatio()
): BasemapSpec {
  const basemap = resolveBasemap(template, fallback, cartoKey);
  if (basemap.kind === 'vector') return { kind: 'vector', styleUrl: basemap.style };
  const host = templateHost(basemap.url);
  return {
    kind: 'raster',
    template: basemap.url,
    tiles: glTiles(basemap.url, pixelRatio),
    tileSize: 256,
    maxNativeZoom: maxNativeZoomFor(host),
    attribution: attributionForTile(basemap.url),
    scheme: basemap.url.includes('{-y}') ? 'tms' : 'xyz',
    datum: isGcj02Basemap(basemap.url) ? 'gcj02' : 'wgs84',
    host,
  };
}

/** The https host of a URL, `host:port` where it names a port, or null for anything that is not https. */
function httpsHost(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.host : null;
  } catch {
    return null;
  }
}

/**
 * Whether a GL map may fetch this basemap here: every URL it would request is
 * https on a host the server's connect-src names, the shipped ones (shared
 * map-defaults) or the operator's own (MAP_EXTRA_CONNECT_HOSTS, `extraHosts`).
 * Leaflet loads raster tiles as images, which the policy allows from any https
 * host, so it can draw what this refuses.
 *
 * A raster basemap in GCJ-02 is refused as well: no GL map projects through
 * that datum, so every marker would sit off its street.
 */
export function glCanFetch(spec: BasemapSpec, extraHosts: readonly string[]): boolean {
  const urls = spec.kind === 'vector' ? [spec.styleUrl] : spec.tiles;
  if (spec.kind === 'raster' && spec.datum !== 'wgs84') return false;
  const allowed = [...(spec.kind === 'vector' ? [OPENFREEMAP_HOST] : RASTER_TILE_HOSTS), ...extraHosts];
  return urls.every((url) => {
    const host = httpsHost(url);
    return host !== null && allowed.some((entry) => mapConnectHostAllows(entry, host));
  });
}
