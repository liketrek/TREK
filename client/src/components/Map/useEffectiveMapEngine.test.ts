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
import { useSettingsStore } from '../../store/settingsStore';
import { resetWebGLProbe } from '../../utils/webgl';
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
