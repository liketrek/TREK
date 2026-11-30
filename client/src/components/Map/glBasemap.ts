import { MAPLIBRE_FROM_TEMPLATE, MAPLIBRE_OFM_AUTO, OPENFREEMAP_DEFAULT_STYLE, OPENFREEMAP_HOST } from '@trek/shared';

import { OFM_DARK } from '../../constants/mapDefaults';
import { glCanFetch, resolveBasemapSpec, type BasemapSpec } from './basemapSpec';

/*
 * The style a MapLibre map draws for the two maplibre_style keywords, from the
 * renderer-neutral basemap spec. Pure and free of both GL SDKs (`check:gl-split`).
 */

/** The id of the raster source and layer a template style draws; the health watch listens for it. */
export const GL_BASEMAP_SOURCE = 'basemap';

/**
 * OpenFreeMap's glyph server. A raster style has no labels of its own, but the
 * map's own layers do (cluster counts, route labels), and a style without a
 * glyph URL drops them. The host is already in the CSP for the default style.
 */
const OPENFREEMAP_GLYPHS = `https://${OPENFREEMAP_HOST}/fonts/{fontstack}/{range}.pbf`;

/** A MapLibre style document drawing one raster template, built in memory. */
interface GlRasterStyle {
  version: 8;
  glyphs: string;
  /** The template it was built from, for the offline check: style documents carry free-form metadata. */
  metadata: { 'trek:template': string };
  sources: Record<
    string,
    {
      type: 'raster';
      tiles: string[];
      tileSize: number;
      maxzoom: number;
      scheme: 'xyz' | 'tms';
      attribution: string;
    }
  >;
  layers: { id: string; type: 'raster'; source: string; paint: { 'raster-fade-duration': number } }[];
}

/** What a GL map is built with: a style URL, or a style document built here. */
export type GlStyle = string | GlRasterStyle;

export function isGlRasterStyle(style: unknown): style is GlRasterStyle {
  return typeof style === 'object' && style !== null && 'metadata' in style && 'sources' in style;
}

/** A raster spec as a style document: one source, one layer, the tiles exactly as Leaflet requests them. */
function rasterStyle(spec: Extract<BasemapSpec, { kind: 'raster' }>): GlRasterStyle {
  return {
    version: 8,
    glyphs: OPENFREEMAP_GLYPHS,
    metadata: { 'trek:template': spec.template },
    sources: {
      [GL_BASEMAP_SOURCE]: {
        type: 'raster',
        tiles: spec.tiles,
        tileSize: spec.tileSize,
        maxzoom: spec.maxNativeZoom,
        scheme: spec.scheme,
        attribution: spec.attribution,
      },
    },
    layers: [
      { id: GL_BASEMAP_SOURCE, type: 'raster', source: GL_BASEMAP_SOURCE, paint: { 'raster-fade-duration': 100 } },
    ],
  };
}

interface MapLibreBasemap {
  /** The style to draw instead of the slot's own; undefined keeps the map's own reading of the slot. */
  style?: GlStyle;
  /** The template cannot be drawn by a GL map here, so this render takes Leaflet with the same template. */
  needsLeaflet: boolean;
}

/**
 * What a MapLibre map draws for the user's `maplibre_style`.
 *
 * Any value but a keyword is left to the map, which reads it exactly as before.
 * `trek:ofm-auto` follows the colour scheme. `trek:template` draws `template`,
 * the template the caller already resolved for Leaflet (CARTO key, keyless
 * fallback and the dark default included), so both renderers show the same
 * map: a raster template as a raster style, an OpenFreeMap or allowed vector
 * style as itself. A raster template a GL map may not fetch (GCJ-02, a host the
 * CSP does not name) needs Leaflet; a vector style it may not fetch draws
 * Liberty, which is what MapLibre drew for any foreign style before.
 */
export function mapLibreBasemap(
  maplibreStyle: string | null | undefined,
  template: string,
  dark: boolean,
  extraHosts: readonly string[]
): MapLibreBasemap {
  const keyword = (maplibreStyle || '').trim();
  if (keyword === MAPLIBRE_OFM_AUTO) return { style: dark ? OFM_DARK : OPENFREEMAP_DEFAULT_STYLE, needsLeaflet: false };
  if (keyword !== MAPLIBRE_FROM_TEMPLATE) return { needsLeaflet: false };
  // The template is resolved already; resolving it again with itself as the fallback changes nothing.
  const spec = resolveBasemapSpec(template, template);
  const fetchable = glCanFetch(spec, extraHosts);
  if (spec.kind === 'vector')
    return { style: fetchable ? spec.styleUrl : OPENFREEMAP_DEFAULT_STYLE, needsLeaflet: false };
  return fetchable ? { style: rasterStyle(spec), needsLeaflet: false } : { needsLeaflet: true };
}
