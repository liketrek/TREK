/**
 * The basemap every renderer draws (FE-MAP-BASEMAPSPEC-*).
 *
 * One row per kind of template a user can have saved today: the presets, a
 * legacy sharded OSM URL, CARTO with and without a key, Amap, a self-hosted
 * raster or style, and the empty template. Leaflet reads `template` and must get
 * exactly what it drew before; a GL raster source reads `tiles`.
 */
import { describe, expect, it, vi } from 'vitest';

import {
  AMAP_ATTRIBUTION,
  AMAP_ROAD,
  AMAP_SATELLITE,
  CARTO_LIGHT,
  OFM_ATTRIBUTION,
  OFM_DARK,
  OFM_POSITRON,
  OPENTOPOMAP_TILE_URL,
} from '../../constants/mapDefaults';
import { resolveBasemapSpec } from './basemapSpec';

const OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_DE = 'https://tile.openstreetmap.de/{z}/{x}/{y}.png';
const STADIA = 'https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}{r}.png';
const OSM_CREDIT = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

describe('resolveBasemapSpec: vector styles', () => {
  it('FE-MAP-BASEMAPSPEC-001: an empty template draws the fallback style', () => {
    expect(resolveBasemapSpec('', OFM_POSITRON)).toEqual({ kind: 'vector', styleUrl: OFM_POSITRON });
    expect(resolveBasemapSpec(null, OFM_DARK)).toEqual({ kind: 'vector', styleUrl: OFM_DARK });
    expect(resolveBasemapSpec('   ', OFM_POSITRON)).toEqual({ kind: 'vector', styleUrl: OFM_POSITRON });
  });

  it('FE-MAP-BASEMAPSPEC-002: an OpenFreeMap or self-hosted style URL stays a style', () => {
    const bright = 'https://tiles.openfreemap.org/styles/bright';
    expect(resolveBasemapSpec(bright, OFM_POSITRON)).toEqual({ kind: 'vector', styleUrl: bright });
    const own = 'https://maps.example.com/style.json';
    expect(resolveBasemapSpec(own, OFM_POSITRON)).toEqual({ kind: 'vector', styleUrl: own });
  });

  it('FE-MAP-BASEMAPSPEC-003: a mapbox:// URL in the template field reads as a style, as it always did', () => {
    const mapbox = 'mapbox://styles/mapbox/streets-v12';
    expect(resolveBasemapSpec(mapbox, OFM_POSITRON)).toEqual({ kind: 'vector', styleUrl: mapbox });
  });

  it('FE-MAP-BASEMAPSPEC-004: CARTO without a key falls back, so no watermarked tile is drawn', () => {
    expect(resolveBasemapSpec(CARTO_LIGHT, OFM_POSITRON)).toEqual({ kind: 'vector', styleUrl: OFM_POSITRON });
    expect(resolveBasemapSpec(CARTO_LIGHT, OFM_DARK, '')).toEqual({ kind: 'vector', styleUrl: OFM_DARK });
  });
});

describe('resolveBasemapSpec: raster templates', () => {
  it('FE-MAP-BASEMAPSPEC-010: OpenStreetMap is one host, 256px tiles up to zoom 19, with its credit', () => {
    expect(resolveBasemapSpec(OSM, OFM_POSITRON, null, 1)).toEqual({
      kind: 'raster',
      template: OSM,
      tiles: [OSM],
      tileSize: 256,
      maxNativeZoom: 19,
      attribution: OSM_CREDIT,
      scheme: 'xyz',
      datum: 'wgs84',
      host: 'tile.openstreetmap.org',
    });
  });

  it('FE-MAP-BASEMAPSPEC-011: a legacy sharded OSM template collapses onto the single host', () => {
    const spec = resolveBasemapSpec('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', OFM_POSITRON);
    expect(spec).toMatchObject({ kind: 'raster', template: OSM, tiles: [OSM], host: 'tile.openstreetmap.org' });
  });

  it('FE-MAP-BASEMAPSPEC-012: OSM DE draws as it is', () => {
    expect(resolveBasemapSpec(OSM_DE, OFM_POSITRON)).toMatchObject({
      template: OSM_DE,
      tiles: [OSM_DE],
      maxNativeZoom: 19,
      attribution: OSM_CREDIT,
      host: 'tile.openstreetmap.de',
    });
  });

  it('FE-MAP-BASEMAPSPEC-013: CARTO with a key keeps it in the template and in every shard', () => {
    const spec = resolveBasemapSpec(CARTO_LIGHT, OFM_POSITRON, 'k 1', 1);
    const keyed = 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png?key=k%201';
    expect(spec).toMatchObject({ kind: 'raster', template: keyed, host: '{s}.basemaps.cartocdn.com' });
    expect(spec.kind === 'raster' && spec.tiles).toEqual([
      'https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png?key=k%201',
      'https://b.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png?key=k%201',
      'https://c.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png?key=k%201',
    ]);
  });

  it.each([
    [1, ''],
    [1.25, '@2x'],
    [2, '@2x'],
  ])('FE-MAP-BASEMAPSPEC-014: {r} at a pixel ratio of %s reads %j, as Leaflet decides it', (ratio, suffix) => {
    const spec = resolveBasemapSpec(STADIA, OFM_POSITRON, null, ratio);
    expect(spec.kind === 'raster' && spec.tiles).toEqual([
      `https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}${suffix}.png`,
    ]);
    // Leaflet still gets the placeholder and decides it itself.
    expect(spec.kind === 'raster' && spec.template).toBe(STADIA);
  });

  it('FE-MAP-BASEMAPSPEC-015: Amap is drawn in GCJ-02 with its own credit', () => {
    for (const amap of [AMAP_ROAD, AMAP_SATELLITE]) {
      expect(resolveBasemapSpec(amap, OFM_POSITRON)).toMatchObject({
        kind: 'raster',
        template: amap,
        tiles: [amap],
        datum: 'gcj02',
        attribution: AMAP_ATTRIBUTION,
      });
    }
  });

  it('FE-MAP-BASEMAPSPEC-016: a self-hosted raster keeps its host, at the map ceiling', () => {
    const own = 'https://tiles.example.com/osm/{z}/{x}/{y}.png';
    expect(resolveBasemapSpec(own, OFM_POSITRON)).toMatchObject({
      template: own,
      tiles: [own],
      maxNativeZoom: 19,
      datum: 'wgs84',
      host: 'tiles.example.com',
    });
  });

  it('FE-MAP-BASEMAPSPEC-017: a template counting rows from the south reads as TMS', () => {
    const tms = 'https://tiles.example.com/{z}/{x}/{-y}.png';
    expect(resolveBasemapSpec(tms, OFM_POSITRON)).toMatchObject({
      template: tms,
      tiles: ['https://tiles.example.com/{z}/{x}/{y}.png'],
      scheme: 'tms',
    });
  });

  it('FE-MAP-BASEMAPSPEC-018: a provider that stops short of the ceiling caps the source', () => {
    expect(resolveBasemapSpec(OPENTOPOMAP_TILE_URL, OFM_POSITRON)).toMatchObject({
      maxNativeZoom: 17,
      host: '{s}.tile.opentopomap.org',
    });
    expect(resolveBasemapSpec('https://tile.openmaps.fr/openhikingmap/{z}/{x}/{y}.png', OFM_POSITRON)).toMatchObject({
      maxNativeZoom: 18,
    });
    expect(
      resolveBasemapSpec('https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png', OFM_POSITRON)
    ).toMatchObject({ maxNativeZoom: 20 });
  });

  it('FE-MAP-BASEMAPSPEC-019: a raster fallback (no template) is described like a chosen one', () => {
    expect(resolveBasemapSpec('', OSM)).toMatchObject({ kind: 'raster', template: OSM });
  });

  it('FE-MAP-BASEMAPSPEC-020: the screen density is read when no ratio is passed', () => {
    vi.stubGlobal('devicePixelRatio', 2);
    try {
      const spec = resolveBasemapSpec(STADIA, OFM_POSITRON);
      expect(spec.kind === 'raster' && spec.tiles[0]).toContain('@2x.png');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('FE-MAP-BASEMAPSPEC-021: OpenFreeMap credit follows a raster on its host', () => {
    const ofmRaster = 'https://tiles.openfreemap.org/raster/{z}/{x}/{y}.png';
    expect(resolveBasemapSpec(ofmRaster, OFM_POSITRON)).toMatchObject({ attribution: OFM_ATTRIBUTION });
  });
});
