// FE-MAP-MODEL-001 onwards
import { describe, expect, it } from 'vitest';
import { AMAP_ROAD, AMAP_SATELLITE } from '../../constants/mapDefaults';
import { MAPBOX_DEFAULT_STYLE, OPENFREEMAP_DEFAULT_STYLE } from '../Map/glProviders';
import {
  glStylePresetsFor,
  MAP_PRESETS,
  mapboxOffered,
  mapLibreStyleOnSwitch,
  mapLibreStyleToSave,
  mapPresetsFor,
  normalizeGlSelection,
  styleForProvider,
} from './mapSettingsModel';

const urls = (list: { url: string }[]) => list.map((p) => p.url);

describe('mapPresetsFor', () => {
  it('FE-MAP-MODEL-001: a self-hosted install offers every preset, Amap included', () => {
    expect(mapPresetsFor(false, false)).toEqual(MAP_PRESETS);
  });

  it('FE-MAP-MODEL-002: a managed install offers Amap only where the operator set it up', () => {
    const without = urls(mapPresetsFor(true, false));
    expect(without).not.toContain(AMAP_ROAD);
    expect(without).not.toContain(AMAP_SATELLITE);
    expect(without).toHaveLength(MAP_PRESETS.length - 2);
    expect(mapPresetsFor(true, true)).toEqual(MAP_PRESETS);
  });
});

describe('mapboxOffered', () => {
  it('FE-MAP-MODEL-003: a self-hosted install always offers Mapbox, the token field follows', () => {
    expect(mapboxOffered(false, null)).toBe(true);
    expect(mapboxOffered(false, '')).toBe(true);
  });

  it('FE-MAP-MODEL-004: a managed install offers Mapbox only with the operator token', () => {
    expect(mapboxOffered(true, undefined)).toBe(false);
    expect(mapboxOffered(true, '')).toBe(false);
    expect(mapboxOffered(true, 'pk.operator')).toBe(true);
  });
});

describe('the MapLibre keywords in the forms', () => {
  const OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const BRIGHT = 'https://tiles.openfreemap.org/styles/bright';

  it('FE-MAP-MODEL-005: MapLibre keeps a keyword, Mapbox shows its default for one', () => {
    expect(styleForProvider('maplibre-gl', 'trek:template')).toBe('trek:template');
    expect(styleForProvider('maplibre-gl', 'trek:ofm-auto')).toBe('trek:ofm-auto');
    expect(styleForProvider('mapbox-gl', 'trek:template')).toBe(MAPBOX_DEFAULT_STYLE);
    expect(styleForProvider('leaflet', 'trek:template')).toBe('trek:template');
    expect(normalizeGlSelection('maplibre-gl', ' trek:template ')).toBe('trek:template');
    expect(normalizeGlSelection('maplibre-gl', 'mapbox://styles/x/y')).toBe(OPENFREEMAP_DEFAULT_STYLE);
    // Mapbox keeps what was typed, as it always did.
    expect(normalizeGlSelection('mapbox-gl', BRIGHT)).toBe(BRIGHT);
    expect(normalizeGlSelection('mapbox-gl', '')).toBe(MAPBOX_DEFAULT_STYLE);
  });

  it('FE-MAP-MODEL-006: a switch to MapLibre keeps a MapLibre choice and brings a stored keyword back', () => {
    expect(mapLibreStyleOnSwitch(BRIGHT, 'trek:template', OSM, true)).toBe(BRIGHT);
    expect(mapLibreStyleOnSwitch('trek:ofm-auto', null, OSM, false)).toBe('trek:ofm-auto');
    expect(mapLibreStyleOnSwitch(MAPBOX_DEFAULT_STYLE, 'trek:template', '', false)).toBe('trek:template');
    expect(mapLibreStyleOnSwitch(MAPBOX_DEFAULT_STYLE, BRIGHT, OSM, true)).toBe(OPENFREEMAP_DEFAULT_STYLE);
  });

  it('FE-MAP-MODEL-007: from Leaflet with a template and an empty slot, the template is preselected', () => {
    expect(mapLibreStyleOnSwitch(MAPBOX_DEFAULT_STYLE, '', OSM, true)).toBe('trek:template');
    expect(mapLibreStyleOnSwitch(MAPBOX_DEFAULT_STYLE, undefined, OSM, true)).toBe('trek:template');
    // Not from Mapbox, not without a template.
    expect(mapLibreStyleOnSwitch(MAPBOX_DEFAULT_STYLE, '', OSM, false)).toBe(OPENFREEMAP_DEFAULT_STYLE);
    expect(mapLibreStyleOnSwitch(MAPBOX_DEFAULT_STYLE, '', '  ', true)).toBe(OPENFREEMAP_DEFAULT_STYLE);
  });

  it('FE-MAP-MODEL-008: the template keyword without a template saves Liberty', () => {
    expect(mapLibreStyleToSave('trek:template', OSM)).toBe('trek:template');
    expect(mapLibreStyleToSave('trek:template', ' ')).toBe(OPENFREEMAP_DEFAULT_STYLE);
    expect(mapLibreStyleToSave('trek:ofm-auto', '')).toBe('trek:ofm-auto');
    expect(mapLibreStyleToSave('', OSM)).toBe(OPENFREEMAP_DEFAULT_STYLE);
  });

  it('FE-MAP-MODEL-009: the MapLibre picker adds the two keywords after the OpenFreeMap styles, Mapbox none', () => {
    const t = (key: string) => `t:${key}`;
    const maplibre = glStylePresetsFor('maplibre-gl', t);
    expect(maplibre.slice(-2)).toEqual([
      { name: 't:settings.mapStyleFollowTheme', url: 'trek:ofm-auto', tags: ['OpenFreeMap'] },
      { name: 't:settings.mapStyleTemplate', url: 'trek:template' },
    ]);
    expect(maplibre[0]?.url).toBe(OPENFREEMAP_DEFAULT_STYLE);
    expect(glStylePresetsFor('mapbox-gl', t).map((p) => p.url)).not.toContain('trek:template');
  });
});
