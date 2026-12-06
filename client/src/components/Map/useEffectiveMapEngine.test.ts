/**
 * Which engine draws a map, and what it draws offline (FE-MAP-EFFENGINE-*).
 *
 * The same cases as MapViewAuto.offline.test.tsx, asked of the hook alone, plus
 * the online choice it took over from MapViewAuto: the user's provider where it
 * can run, Leaflet where it cannot. No case writes a setting.
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resetAllStores, seedStore } from '../../../tests/helpers/store';
import { OFM_DARK, OFM_POSITRON } from '../../constants/mapDefaults';
import { useAuthStore } from '../../store/authStore';
import { useSettingsStore } from '../../store/settingsStore';
import { resetWebGLProbe } from '../../utils/webgl';
import { GL_BASEMAP_SOURCE } from './glBasemap';
import { OPENFREEMAP_DEFAULT_STYLE } from './glProviders';
import { resetRasterHealth, watchRasterHealth } from './rasterHealth';
import { useEffectiveMapEngine } from './useEffectiveMapEngine';

const env = vi.hoisted(() => ({ offline: false, dark: false, tileStore: false }));

vi.mock('../../hooks/useNetworkMode', () => ({
  useNetworkMode: () => ({ offline: env.offline, forced: false, setForced: () => {} }),
}));
vi.mock('../../hooks/useIsDark', () => ({ useIsDark: () => env.dark }));
vi.mock('../../native/tileCache', () => ({
  tileCacheActive: () => env.tileStore,
  glTileStoreActive: () => env.tileStore,
}));
vi.mock('../../native/platform', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../native/platform')>()),
  isNativeIos: () => false,
}));

const OSM = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const OWN_RASTER = 'https://tiles.example.com/{z}/{x}/{y}.png';
const realGetContext = HTMLCanvasElement.prototype.getContext;

function withWebGL2(available: boolean) {
  const ctx = { getExtension: () => ({ loseContext: () => {} }) };
  HTMLCanvasElement.prototype.getContext = vi.fn((type: string) =>
    available && type === 'webgl2' ? ctx : null
  ) as unknown as typeof realGetContext;
}

function settings(values: Record<string, unknown>) {
  seedStore(useSettingsStore, { settings: { ...useSettingsStore.getState().settings, ...values } });
}

beforeEach(() => {
  resetAllStores();
  resetWebGLProbe();
  env.offline = false;
  env.dark = false;
  env.tileStore = false;
  withWebGL2(true);
});

afterEach(() => {
  HTMLCanvasElement.prototype.getContext = realGetContext;
  resetWebGLProbe();
  resetRasterHealth();
});

describe('useEffectiveMapEngine online', () => {
  it('FE-MAP-EFFENGINE-001: Leaflet, the code default, draws with Leaflet and swaps nothing', () => {
    const { result } = renderHook(() => useEffectiveMapEngine(OSM));
    expect(result.current).toEqual({
      engine: null,
      styleOverride: undefined,
      tileUrlOverride: undefined,
      pill: null,
    });
  });

  it('FE-MAP-EFFENGINE-002: MapLibre draws with MapLibre', () => {
    settings({ map_provider: 'maplibre-gl', maplibre_style: 'https://tiles.openfreemap.org/styles/bright' });
    const { result } = renderHook(() => useEffectiveMapEngine(undefined));
    expect(result.current).toMatchObject({ engine: 'maplibre-gl', styleOverride: undefined, pill: null });
  });

  it('FE-MAP-EFFENGINE-003: Mapbox with a token draws with Mapbox', () => {
    settings({ map_provider: 'mapbox-gl', mapbox_access_token: 'pk.test' });
    const { result } = renderHook(() => useEffectiveMapEngine(undefined));
    expect(result.current).toMatchObject({ engine: 'mapbox-gl', styleOverride: undefined, pill: null });
  });

  it('FE-MAP-EFFENGINE-004: Mapbox without a token falls back to Leaflet', () => {
    settings({ map_provider: 'mapbox-gl', mapbox_access_token: '' });
    const { result } = renderHook(() => useEffectiveMapEngine(undefined));
    expect(result.current.engine).toBeNull();
  });

  it('FE-MAP-EFFENGINE-005: without WebGL2 either GL provider falls back to Leaflet, the setting untouched', () => {
    withWebGL2(false);
    settings({ map_provider: 'maplibre-gl' });
    const { result } = renderHook(() => useEffectiveMapEngine(undefined));
    expect(result.current.engine).toBeNull();
    expect(useSettingsStore.getState().settings.map_provider).toBe('maplibre-gl');
  });
});

describe('useEffectiveMapEngine offline', () => {
  beforeEach(() => {
    env.offline = true;
  });

  it('FE-MAP-EFFENGINE-010: a Mapbox map draws the stored basemap with MapLibre and says so', () => {
    env.dark = true;
    settings({ map_provider: 'mapbox-gl', mapbox_access_token: 'pk.test' });
    const { result } = renderHook(() => useEffectiveMapEngine(undefined));
    expect(result.current).toMatchObject({ engine: 'maplibre-gl', styleOverride: OFM_DARK, pill: { kind: 'stored' } });
  });

  it('FE-MAP-EFFENGINE-011: a MapLibre map already on a stored style stays as it is', () => {
    settings({ map_provider: 'maplibre-gl', maplibre_style: OFM_POSITRON });
    const { result } = renderHook(() => useEffectiveMapEngine(undefined));
    expect(result.current).toMatchObject({ engine: 'maplibre-gl', styleOverride: undefined, pill: null });
  });

  it('FE-MAP-EFFENGINE-012: a MapLibre map on another OpenFreeMap style swaps to the stored one', () => {
    settings({ map_provider: 'maplibre-gl', maplibre_style: 'https://tiles.openfreemap.org/styles/liberty' });
    const { result } = renderHook(() => useEffectiveMapEngine(undefined));
    expect(result.current).toMatchObject({
      engine: 'maplibre-gl',
      styleOverride: OFM_POSITRON,
      pill: { kind: 'stored' },
    });
  });

  it('FE-MAP-EFFENGINE-013: Leaflet on OpenStreetMap tiles switches to the stored basemap', () => {
    const { result } = renderHook(() => useEffectiveMapEngine(OSM));
    expect(result.current).toMatchObject({ engine: null, tileUrlOverride: OFM_POSITRON, pill: { kind: 'stored' } });
  });

  it('FE-MAP-EFFENGINE-014: a raster template the service worker stored stays', () => {
    const { result } = renderHook(() => useEffectiveMapEngine(OWN_RASTER));
    expect(result.current).toMatchObject({ engine: null, tileUrlOverride: undefined, pill: null });
  });

  it('FE-MAP-EFFENGINE-015: Leaflet with no template of its own draws the stored default and needs no pill', () => {
    const { result } = renderHook(() => useEffectiveMapEngine(undefined));
    expect(result.current).toMatchObject({ engine: null, tileUrlOverride: undefined, pill: null });
  });

  it('FE-MAP-EFFENGINE-016: a Leaflet fallback (no WebGL2) is checked as Leaflet, not as the GL provider', () => {
    withWebGL2(false);
    settings({ map_provider: 'mapbox-gl', mapbox_access_token: 'pk.test' });
    const { result } = renderHook(() => useEffectiveMapEngine(OSM));
    expect(result.current).toMatchObject({ engine: null, styleOverride: undefined, tileUrlOverride: OFM_POSITRON });
  });

  it('FE-MAP-EFFENGINE-017: in the iOS app with its tile store, Mapbox stays and the pill switches to the stored map', () => {
    env.tileStore = true;
    settings({ map_provider: 'mapbox-gl', mapbox_access_token: 'pk.test' });
    const { result } = renderHook(() => useEffectiveMapEngine(undefined));
    expect(result.current).toMatchObject({
      engine: 'mapbox-gl',
      styleOverride: undefined,
      pill: { kind: 'toggle', pressed: false },
    });

    const { pill } = result.current;
    act(() => {
      if (pill?.kind === 'toggle') pill.onToggle();
    });
    expect(result.current).toMatchObject({
      engine: 'maplibre-gl',
      styleOverride: OFM_POSITRON,
      pill: { kind: 'toggle', pressed: true },
    });
  });

  it('FE-MAP-EFFENGINE-018: with the tile store, a raster template stays offline in the app too', () => {
    env.tileStore = true;
    const { result } = renderHook(() => useEffectiveMapEngine(OWN_RASTER));
    expect(result.current).toMatchObject({ engine: null, tileUrlOverride: undefined, pill: null });
  });
});

describe('useEffectiveMapEngine: the MapLibre keywords', () => {
  const OSM_DE = 'https://tile.openstreetmap.de/{z}/{x}/{y}.png';
  const AMAP = 'https://webrd01.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=7&x={x}&y={y}&z={z}';
  const NOTHING_SWAPPED = { engine: null, styleOverride: undefined, tileUrlOverride: undefined, pill: null };

  function styleSource(style: unknown) {
    return (style as { sources: Record<string, { tiles: string[] }> }).sources[GL_BASEMAP_SOURCE];
  }

  it('FE-MAP-EFFENGINE-030: trek:template draws the resolved template as a raster style', () => {
    settings({ map_provider: 'maplibre-gl', maplibre_style: 'trek:template' });
    const { result } = renderHook(() => useEffectiveMapEngine(OSM_DE));
    expect(result.current.engine).toBe('maplibre-gl');
    expect(styleSource(result.current.styleOverride)?.tiles).toEqual([OSM_DE]);
    expect(result.current.pill).toBeNull();
  });

  it('FE-MAP-EFFENGINE-031: the style is one object across renders, so the map is not rebuilt', () => {
    settings({ map_provider: 'maplibre-gl', maplibre_style: 'trek:template' });
    const { result, rerender } = renderHook(() => useEffectiveMapEngine(OSM_DE));
    const first = result.current.styleOverride;
    rerender();
    expect(result.current.styleOverride).toBe(first);
  });

  it('FE-MAP-EFFENGINE-032: Amap and a host outside the policy are drawn by Leaflet for this render, no pill', () => {
    settings({ map_provider: 'maplibre-gl', maplibre_style: 'trek:template' });
    for (const template of [AMAP, OWN_RASTER]) {
      const { result } = renderHook(() => useEffectiveMapEngine(template));
      expect(result.current).toEqual(NOTHING_SWAPPED);
    }
    expect(useSettingsStore.getState().settings.map_provider).toBe('maplibre-gl');
  });

  it('FE-MAP-EFFENGINE-033: a host of the operator is drawn by MapLibre once the app config names it', () => {
    settings({ map_provider: 'maplibre-gl', maplibre_style: 'trek:template' });
    seedStore(useAuthStore, { mapExtraConnectHosts: ['tiles.example.com'] });
    const { result } = renderHook(() => useEffectiveMapEngine(OWN_RASTER));
    expect(result.current.engine).toBe('maplibre-gl');
    expect(styleSource(result.current.styleOverride)?.tiles).toEqual([OWN_RASTER]);
  });

  it('FE-MAP-EFFENGINE-034: a template whose tiles all failed moves to Leaflet with a pill', () => {
    settings({ map_provider: 'maplibre-gl', maplibre_style: 'trek:template' });
    const { result } = renderHook(() => useEffectiveMapEngine(OSM_DE));
    const errors: ((event: { sourceId?: string }) => void)[] = [];
    const map = {
      on: (type: string, fn: (event: { sourceId?: string }) => void) => type === 'error' && errors.push(fn),
      once: () => {},
    };
    watchRasterHealth(map, result.current.styleOverride);
    act(() => {
      for (let i = 0; i < 12; i++) errors.forEach((fn) => fn({ sourceId: GL_BASEMAP_SOURCE }));
    });
    expect(result.current).toEqual({ ...NOTHING_SWAPPED, pill: { kind: 'classic' } });
  });

  it('FE-MAP-EFFENGINE-035: trek:ofm-auto follows the colour scheme', () => {
    settings({ map_provider: 'maplibre-gl', maplibre_style: 'trek:ofm-auto' });
    expect(renderHook(() => useEffectiveMapEngine(undefined)).result.current.styleOverride).toBe(
      OPENFREEMAP_DEFAULT_STYLE
    );
    env.dark = true;
    expect(renderHook(() => useEffectiveMapEngine(undefined)).result.current.styleOverride).toBe(OFM_DARK);
  });

  it('FE-MAP-EFFENGINE-036: a keyword means nothing to the other providers', () => {
    settings({ map_provider: 'mapbox-gl', mapbox_access_token: 'pk.test', maplibre_style: 'trek:template' });
    const { result } = renderHook(() => useEffectiveMapEngine(OSM_DE));
    expect(result.current).toMatchObject({ engine: 'mapbox-gl', styleOverride: undefined });
  });

  describe('offline', () => {
    beforeEach(() => {
      env.offline = true;
    });

    it('FE-MAP-EFFENGINE-037: a stored raster template keeps drawing in MapLibre', () => {
      settings({ map_provider: 'maplibre-gl', maplibre_style: 'trek:template' });
      const { result } = renderHook(() => useEffectiveMapEngine(OSM_DE));
      expect(result.current.engine).toBe('maplibre-gl');
      expect(styleSource(result.current.styleOverride)?.tiles).toEqual([OSM_DE]);
      expect(result.current.pill).toBeNull();
    });

    it('FE-MAP-EFFENGINE-041: a custom GL raster host swaps offline and returns when online', () => {
      settings({ map_provider: 'maplibre-gl', maplibre_style: 'trek:template' });
      seedStore(useAuthStore, { mapExtraConnectHosts: ['tiles.example.com'] });
      const { result, rerender } = renderHook(() => useEffectiveMapEngine(OWN_RASTER));
      expect(result.current).toMatchObject({
        engine: 'maplibre-gl',
        styleOverride: OFM_POSITRON,
        pill: { kind: 'stored' },
      });
      env.offline = false;
      rerender();
      expect(styleSource(result.current.styleOverride)?.tiles).toEqual([OWN_RASTER]);
      expect(result.current.pill).toBeNull();
    });

    it('FE-MAP-EFFENGINE-038: OpenStreetMap, never stored, swaps to the stored basemap', () => {
      settings({ map_provider: 'maplibre-gl', maplibre_style: 'trek:template' });
      const { result } = renderHook(() => useEffectiveMapEngine('https://tile.openstreetmap.org/{z}/{x}/{y}.png'));
      expect(result.current).toMatchObject({
        engine: 'maplibre-gl',
        styleOverride: OFM_POSITRON,
        pill: { kind: 'stored' },
      });
    });

    it('FE-MAP-EFFENGINE-039: an Amap template on MapLibre is checked as the Leaflet map that draws it', () => {
      settings({ map_provider: 'maplibre-gl', maplibre_style: 'trek:template' });
      const { result } = renderHook(() => useEffectiveMapEngine(AMAP));
      // Amap tiles may be stored, so Leaflet keeps them offline, with no swap and no pill.
      expect(result.current).toEqual(NOTHING_SWAPPED);
    });

    it('FE-MAP-EFFENGINE-040: trek:ofm-auto offline draws the stored style of the scheme', () => {
      settings({ map_provider: 'maplibre-gl', maplibre_style: 'trek:ofm-auto' });
      env.dark = true;
      expect(renderHook(() => useEffectiveMapEngine(undefined)).result.current).toMatchObject({
        styleOverride: OFM_DARK,
        pill: null,
      });
      env.dark = false;
      expect(renderHook(() => useEffectiveMapEngine(undefined)).result.current).toMatchObject({
        styleOverride: OFM_POSITRON,
        pill: { kind: 'stored' },
      });
    });
  });
});
