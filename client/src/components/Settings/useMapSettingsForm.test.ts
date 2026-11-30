// FE-COMP-MAPFORM-001 onwards: the map settings form behind both settings shells.
import { act, renderHook } from '@testing-library/react';

import { buildSettings } from '../../../tests/helpers/factories';
import { resetAllStores, seedStore } from '../../../tests/helpers/store';
import { AMAP_ROAD, AMAP_SATELLITE } from '../../constants/mapDefaults';
import { useAuthStore } from '../../store/authStore';
import { useSettingsStore } from '../../store/settingsStore';
import type { Settings } from '../../types';
import { MAPBOX_DEFAULT_STYLE, OPENFREEMAP_DEFAULT_STYLE } from '../Map/glProviders';
import { MAP_PRESETS, PREVIEW_CENTER, normalizeProvider, slotStyle, styleForProvider } from './mapSettingsModel';
import { useMapSettingsForm } from './useMapSettingsForm';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('../shared/Toast', () => ({ useToast: () => toast }));
vi.mock('../../i18n', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const updateSettings = vi.fn();

function seed(over: Partial<Settings> = {}) {
  seedStore(useSettingsStore, { settings: buildSettings({ map_tile_url: '', ...over }), updateSettings });
}

beforeEach(() => {
  resetAllStores();
  toast.success.mockReset();
  toast.error.mockReset();
  updateSettings.mockReset().mockResolvedValue(undefined);
  seedStore(useAuthStore, { managed: false });
});

describe('mapSettingsModel', () => {
  it('FE-COMP-MAPFORM-001: one preset list, the two Amap presets included, serves users and the admin defaults', () => {
    expect(MAP_PRESETS).toHaveLength(9);
    expect(MAP_PRESETS.map((p) => p.url)).toEqual(expect.arrayContaining([AMAP_ROAD, AMAP_SATELLITE]));
  });

  it('FE-COMP-MAPFORM-002: provider and style rules', () => {
    expect(normalizeProvider('mapbox-gl')).toBe('mapbox-gl');
    expect(normalizeProvider('maplibre-gl')).toBe('maplibre-gl');
    expect(normalizeProvider('bogus')).toBe('leaflet');
    expect(styleForProvider('leaflet', '')).toBe(MAPBOX_DEFAULT_STYLE);
    expect(styleForProvider('leaflet', 'x')).toBe('x');
    expect(styleForProvider('mapbox-gl', 'https://tiles.openfreemap.org/styles/bright')).toBe(MAPBOX_DEFAULT_STYLE);
    expect(styleForProvider('maplibre-gl', '')).toBe(OPENFREEMAP_DEFAULT_STYLE);
    expect(slotStyle('maplibre-gl', { mapbox_style: 'a', maplibre_style: 'b' })).toBe('b');
    expect(slotStyle('mapbox-gl', { mapbox_style: 'a', maplibre_style: 'b' })).toBe('a');
  });
});

describe('useMapSettingsForm', () => {
  it('FE-COMP-MAPFORM-003: seeds the form from the settings store and builds one preview place', () => {
    seed({ map_provider: 'maplibre-gl', maplibre_style: '', carto_api_key: 'ck', mapbox_quality_mode: true });
    const { result } = renderHook(() => useMapSettingsForm());
    expect(result.current.provider).toBe('maplibre-gl');
    expect(result.current.mapboxStyle).toBe(OPENFREEMAP_DEFAULT_STYLE);
    expect(result.current.cartoKey).toBe('ck');
    expect(result.current.mapboxQuality).toBe(true);
    expect(result.current.managed).toBe(false);
    expect(result.current.previewPlaces).toHaveLength(1);
    expect(result.current.previewPlaces[0]).toMatchObject({ lat: PREVIEW_CENTER[0], lng: PREVIEW_CENTER[1] });
  });

  it('FE-COMP-MAPFORM-004: switching to a GL provider moves the style into that provider, leaflet keeps it', () => {
    seed({ map_provider: 'mapbox-gl', mapbox_style: 'https://tiles.openfreemap.org/styles/bright' });
    const { result } = renderHook(() => useMapSettingsForm());
    expect(result.current.mapboxStyle).toBe(MAPBOX_DEFAULT_STYLE);
    act(() => result.current.changeProvider('maplibre-gl'));
    expect(result.current.mapboxStyle).toBe(OPENFREEMAP_DEFAULT_STYLE);
    act(() => result.current.changeProvider('leaflet'));
    expect(result.current.provider).toBe('leaflet');
    expect(result.current.mapboxStyle).toBe(OPENFREEMAP_DEFAULT_STYLE);
  });

  it('FE-COMP-MAPFORM-005: the CARTO nudge shows only for a CARTO template without a key', () => {
    seed();
    const { result } = renderHook(() => useMapSettingsForm());
    act(() => result.current.setMapTileUrl(MAP_PRESETS[4].url));
    expect(result.current.cartoNeedsKey).toBe(true);
    act(() => result.current.setCartoKey('  k '));
    expect(result.current.cartoNeedsKey).toBe(false);
  });

  it('FE-COMP-MAPFORM-006: save writes the active provider slot and toasts', async () => {
    seed({ map_provider: 'maplibre-gl' });
    const { result } = renderHook(() => useMapSettingsForm());
    act(() => result.current.setMapboxStyle('  '));
    await act(() => result.current.save());
    expect(updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({ map_provider: 'maplibre-gl', maplibre_style: OPENFREEMAP_DEFAULT_STYLE })
    );
    expect(updateSettings.mock.calls[0][0]).not.toHaveProperty('mapbox_style');
    expect(result.current.mapboxStyle).toBe(OPENFREEMAP_DEFAULT_STYLE);
    expect(toast.success).toHaveBeenCalledWith('settings.toast.mapSaved');
    expect(result.current.saving).toBe(false);
  });

  it('FE-COMP-MAPFORM-007: on a failed save the desktop keeps the typed style, the phone shows the normalized one', async () => {
    seed({ map_provider: 'mapbox-gl' });
    updateSettings.mockRejectedValue(new Error('nope'));

    const desktop = renderHook(() => useMapSettingsForm());
    act(() => desktop.result.current.setMapboxStyle(''));
    await act(() => desktop.result.current.save());
    expect(desktop.result.current.mapboxStyle).toBe('');
    expect(toast.error).toHaveBeenCalledWith('nope');

    const phone = renderHook(() => useMapSettingsForm({ mirrorStyleBeforeSave: true }));
    act(() => phone.result.current.setMapboxStyle(''));
    await act(() => phone.result.current.save());
    expect(phone.result.current.mapboxStyle).toBe(MAPBOX_DEFAULT_STYLE);
  });

  it('FE-COMP-MAPFORM-008: a non Error failure falls back to the generic message', async () => {
    seed();
    updateSettings.mockRejectedValue('x');
    const { result } = renderHook(() => useMapSettingsForm());
    await act(() => result.current.save());
    expect(toast.error).toHaveBeenCalledWith('common.error');
  });

  it('FE-COMP-MAPFORM-009: the basemap points of interest switch is read from the settings and saved back (#1761)', async () => {
    seed({ map_provider: 'mapbox-gl', map_hide_basemap_pois: true });
    const { result } = renderHook(() => useMapSettingsForm());
    expect(result.current.hideBasemapPois).toBe(true);

    act(() => result.current.setHideBasemapPois(false));
    await act(() => result.current.save());
    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({ map_hide_basemap_pois: false }));
  });

  it('FE-COMP-MAPFORM-010: the preview takes the Mapbox-only switches on Mapbox alone', () => {
    seed({ map_provider: 'maplibre-gl', map_hide_basemap_pois: true, mapbox_3d_enabled: true });
    const { result } = renderHook(() => useMapSettingsForm());
    expect(result.current.mapboxPreview).toEqual({ enable3d: false, quality: false, hidePois: false });
  });

  describe("MapLibre drawing the user's template (trek:template)", () => {
    const OSM_DE = 'https://tile.openstreetmap.de/{z}/{x}/{y}.png';

    it('FE-COMP-MAPFORM-011: an unchanged save keeps the keyword and the template, on both shells', async () => {
      for (const mirrorStyleBeforeSave of [false, true]) {
        updateSettings.mockClear();
        seed({ map_provider: 'maplibre-gl', maplibre_style: 'trek:template', map_tile_url: OSM_DE });
        const { result } = renderHook(() => useMapSettingsForm({ mirrorStyleBeforeSave }));
        expect(result.current.mapboxStyle).toBe('trek:template');
        await act(() => result.current.save());
        expect(updateSettings).toHaveBeenCalledWith(
          expect.objectContaining({
            map_provider: 'maplibre-gl',
            maplibre_style: 'trek:template',
            map_tile_url: OSM_DE,
          })
        );
        expect(result.current.mapboxStyle).toBe('trek:template');
      }
    });

    it('FE-COMP-MAPFORM-012: picking a raster template writes both keys', async () => {
      seed({ map_provider: 'maplibre-gl' });
      const { result } = renderHook(() => useMapSettingsForm());
      act(() => result.current.setMapboxStyle('trek:template'));
      act(() => result.current.setMapTileUrl(OSM_DE));
      expect(result.current.templateMode).toBe(true);
      await act(() => result.current.save());
      expect(updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ maplibre_style: 'trek:template', map_tile_url: OSM_DE })
      );
    });

    it('FE-COMP-MAPFORM-013: the template keyword with no template saves Liberty', async () => {
      seed({ map_provider: 'maplibre-gl' });
      const { result } = renderHook(() => useMapSettingsForm());
      act(() => result.current.setMapboxStyle('trek:template'));
      await act(() => result.current.save());
      expect(updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ maplibre_style: OPENFREEMAP_DEFAULT_STYLE })
      );
    });

    it('FE-COMP-MAPFORM-014: from Leaflet with a template and an empty MapLibre slot, the template is preselected', () => {
      seed({ map_provider: 'leaflet', map_tile_url: OSM_DE, maplibre_style: '' });
      const { result } = renderHook(() => useMapSettingsForm());
      act(() => result.current.changeProvider('maplibre-gl'));
      expect(result.current.mapboxStyle).toBe('trek:template');
      expect(result.current.templateMode).toBe(true);
      // Shown, not saved: nothing leaves the form before "Save".
      expect(updateSettings).not.toHaveBeenCalled();
    });

    it('FE-COMP-MAPFORM-015: the keyword survives a switch to Leaflet and to Mapbox and back', async () => {
      seed({
        map_provider: 'maplibre-gl',
        maplibre_style: 'trek:template',
        map_tile_url: OSM_DE,
        mapbox_style: 'mapbox://styles/me/x',
      });
      const { result } = renderHook(() => useMapSettingsForm());
      act(() => result.current.changeProvider('leaflet'));
      act(() => result.current.changeProvider('maplibre-gl'));
      expect(result.current.mapboxStyle).toBe('trek:template');
      act(() => result.current.changeProvider('mapbox-gl'));
      expect(result.current.mapboxStyle).toBe(MAPBOX_DEFAULT_STYLE);
      act(() => result.current.changeProvider('maplibre-gl'));
      expect(result.current.mapboxStyle).toBe('trek:template');
    });

    it('FE-COMP-MAPFORM-016: saving Leaflet with the keyword still in the field leaves the Mapbox slot as it was', async () => {
      seed({
        map_provider: 'maplibre-gl',
        maplibre_style: 'trek:template',
        map_tile_url: OSM_DE,
        mapbox_style: 'mapbox://styles/me/x',
      });
      const { result } = renderHook(() => useMapSettingsForm());
      act(() => result.current.changeProvider('leaflet'));
      await act(() => result.current.save());
      expect(updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ map_provider: 'leaflet', mapbox_style: 'mapbox://styles/me/x' })
      );
    });

    it('FE-COMP-MAPFORM-017: the template field, the CARTO key and the URL box follow the keyword', () => {
      seed({ map_provider: 'maplibre-gl', maplibre_style: 'trek:template', map_tile_url: MAP_PRESETS[4].url });
      const { result } = renderHook(() => useMapSettingsForm());
      expect(result.current.showStyleUrl).toBe(false);
      expect(result.current.showCartoKey).toBe(true);
      act(() => result.current.setMapTileUrl(OSM_DE));
      expect(result.current.showCartoKey).toBe(false);
      act(() => result.current.setMapboxStyle(OPENFREEMAP_DEFAULT_STYLE));
      expect(result.current.templateMode).toBe(false);
      expect(result.current.showStyleUrl).toBe(true);
    });

    it('FE-COMP-MAPFORM-018: a template only Leaflet can draw says so and previews with Leaflet', () => {
      seed({ map_provider: 'maplibre-gl', maplibre_style: 'trek:template', map_tile_url: AMAP_ROAD });
      const { result } = renderHook(() => useMapSettingsForm());
      expect(result.current.templateNeedsClassic).toBe(true);
      expect(result.current.glPreview).toBe(false);
    });

    it('FE-COMP-MAPFORM-019: the preview draws what MapLibre makes of the keyword', () => {
      seed({ map_provider: 'maplibre-gl', maplibre_style: 'trek:ofm-auto' });
      const { result } = renderHook(() => useMapSettingsForm());
      expect(result.current.previewStyle).toBe(OPENFREEMAP_DEFAULT_STYLE);
      expect(result.current.templateNeedsClassic).toBe(false);
      expect(result.current.stylePresets.map((p) => p.url)).toEqual(
        expect.arrayContaining(['trek:ofm-auto', 'trek:template'])
      );
    });
  });
});
