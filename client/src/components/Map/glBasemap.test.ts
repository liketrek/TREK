/**
 * What MapLibre draws for the maplibre_style keywords (FE-MAP-GLBASEMAP-*).
 *
 * The template arrives resolved, as useTileUrl hands it to Leaflet, so the GL
 * style must request exactly the tiles Leaflet requests on the same screen.
 */
import { describe, expect, it, vi } from 'vitest';

import { AMAP_ROAD, CARTO_LIGHT, OFM_DARK, OFM_POSITRON } from '../../constants/mapDefaults';
import { resolveTileUrl } from '../../utils/tileUrl';
import { GL_BASEMAP_SOURCE, isGlRasterStyle, mapLibreBasemap } from './glBasemap';
import { OPENFREEMAP_DEFAULT_STYLE } from './glProviders';

const OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const NO_EXTRA: string[] = [];

function rasterOf(template: string, extra: string[] = NO_EXTRA) {
  const { style } = mapLibreBasemap('trek:template', template, false, extra);
  if (!isGlRasterStyle(style)) throw new Error('expected a raster style');
  return style;
}

describe('mapLibreBasemap', () => {
  it('FE-MAP-GLBASEMAP-001: any value but a keyword is left to the map', () => {
    for (const slot of [
      undefined,
      null,
      '',
      OPENFREEMAP_DEFAULT_STYLE,
      'https://tiles.openfreemap.org/styles/bright',
    ]) {
      expect(mapLibreBasemap(slot, OSM, false, NO_EXTRA)).toEqual({ needsLeaflet: false });
    }
  });

  it('FE-MAP-GLBASEMAP-002: trek:ofm-auto follows the colour scheme', () => {
    expect(mapLibreBasemap('trek:ofm-auto', OSM, false, NO_EXTRA).style).toBe(OPENFREEMAP_DEFAULT_STYLE);
    expect(mapLibreBasemap(' trek:ofm-auto ', OSM, true, NO_EXTRA).style).toBe(OFM_DARK);
  });

  it('FE-MAP-GLBASEMAP-003: a raster template becomes one 256px raster source with the glyphs for the map labels', () => {
    const style = rasterOf(OSM);
    expect(style.version).toBe(8);
    expect(style.glyphs).toBe('https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf');
    expect(style.metadata).toEqual({ 'trek:template': OSM });
    expect(style.sources[GL_BASEMAP_SOURCE]).toEqual({
      type: 'raster',
      tiles: [OSM],
      tileSize: 256,
      maxzoom: 19,
      scheme: 'xyz',
      attribution: expect.stringContaining('OpenStreetMap'),
    });
    expect(style.layers).toEqual([
      { id: GL_BASEMAP_SOURCE, type: 'raster', source: GL_BASEMAP_SOURCE, paint: { 'raster-fade-duration': 100 } },
    ]);
  });

  it('FE-MAP-GLBASEMAP-004: CARTO keeps its key, its shards and its density as Leaflet asks for them', () => {
    vi.stubGlobal('devicePixelRatio', 2);
    try {
      const template = resolveTileUrl(CARTO_LIGHT, OFM_POSITRON, 'secret');
      const tiles = rasterOf(template).sources[GL_BASEMAP_SOURCE]?.tiles;
      expect(tiles).toEqual(
        ['a', 'b', 'c'].map((s) => `https://${s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png?key=secret`)
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('FE-MAP-GLBASEMAP-005: a template counting rows from the south reads as TMS', () => {
    const source = rasterOf('https://tiles.example.com/{z}/{x}/{-y}.png', ['tiles.example.com']).sources[
      GL_BASEMAP_SOURCE
    ];
    expect(source?.scheme).toBe('tms');
    expect(source?.tiles).toEqual(['https://tiles.example.com/{z}/{x}/{y}.png']);
  });

  it('FE-MAP-GLBASEMAP-006: GCJ-02 and hosts outside the policy need Leaflet for this render', () => {
    expect(mapLibreBasemap('trek:template', AMAP_ROAD, false, NO_EXTRA)).toEqual({ needsLeaflet: true });
    expect(mapLibreBasemap('trek:template', 'https://tiles.example.com/{z}/{x}/{y}.png', false, NO_EXTRA)).toEqual({
      needsLeaflet: true,
    });
  });

  it('FE-MAP-GLBASEMAP-007: a vector template draws itself where allowed, Liberty where not', () => {
    expect(mapLibreBasemap('trek:template', OFM_POSITRON, false, NO_EXTRA).style).toBe(OFM_POSITRON);
    expect(mapLibreBasemap('trek:template', 'https://maps.example.com/style.json', false, NO_EXTRA).style).toBe(
      OPENFREEMAP_DEFAULT_STYLE
    );
    expect(
      mapLibreBasemap('trek:template', 'https://maps.example.com/style.json', false, ['maps.example.com']).style
    ).toBe('https://maps.example.com/style.json');
    expect(mapLibreBasemap('trek:template', 'mapbox://styles/mapbox/streets-v12', false, NO_EXTRA).style).toBe(
      OPENFREEMAP_DEFAULT_STYLE
    );
  });

  it('FE-MAP-GLBASEMAP-008: a style URL is no raster style', () => {
    expect(isGlRasterStyle(OPENFREEMAP_DEFAULT_STYLE)).toBe(false);
    expect(isGlRasterStyle(null)).toBe(false);
    expect(isGlRasterStyle(rasterOf(OSM))).toBe(true);
  });
});
