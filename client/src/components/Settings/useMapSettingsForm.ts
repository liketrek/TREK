import { useEffect, useMemo, useState } from 'react';

import { OFM_POSITRON } from '../../constants/mapDefaults';
import { useIsDark } from '../../hooks/useIsDark';
import { useTranslation } from '../../i18n';
import { useAuthStore } from '../../store/authStore';
import { useSettingsStore } from '../../store/settingsStore';
import type { Place } from '../../types';
import { resolveTileUrl } from '../../utils/tileUrl';
import { mapLibreBasemap } from '../Map/glBasemap';
import { useWebGL2 } from '../Map/glSupport';
import { useToast } from '../shared/Toast';
import {
  type MapProvider,
  glStylePresetsFor,
  mapboxOffered,
  mapFormView,
  mapPresetsFor,
  normalizeProvider,
  previewPlace,
  slotStyle,
  styleForProvider,
  styleOnProviderChange,
  styleToSave,
} from './mapSettingsModel';

export interface MapSettingsFormOptions {
  /**
   * The phone shows the normalized style in the field as soon as save is pressed;
   * the desktop only once it is actually persisted.
   */
  mirrorStyleBeforeSave?: boolean;
}

/**
 * The user's map settings form behind both settings shells (the desktop tab and the
 * phone section render their own markup over this): the provider, the raster tiles
 * and CARTO key, the Mapbox token, the GL style, the 3D and quality toggles and the switch
 * for the basemap's own points of interest,
 * seeded from the settings store and saved back in one patch.
 *
 * On MapLibre the style can also be a keyword: the style that follows the colour
 * scheme, or the user's map template, which brings the template field (and the
 * CARTO key for a CARTO template) to MapLibre too.
 */
export function useMapSettingsForm({ mirrorStyleBeforeSave = false }: MapSettingsFormOptions = {}) {
  const { settings, updateSettings } = useSettingsStore();
  const { t } = useTranslation();
  const toast = useToast();
  const initialProvider = normalizeProvider(settings.map_provider);
  const [saving, setSaving] = useState(false);
  const [provider, setProvider] = useState<MapProvider>(initialProvider);
  const [mapTileUrl, setMapTileUrl] = useState<string>(settings.map_tile_url || '');
  const managed = useAuthStore((s) => s.managed);
  const hasAmapKey = useAuthStore((s) => s.hasAmapKey);
  const extraHosts = useAuthStore((s) => s.mapExtraConnectHosts);
  const [mapboxToken, setMapboxToken] = useState<string>(settings.mapbox_access_token || '');
  const [cartoKey, setCartoKey] = useState<string>(settings.carto_api_key || '');
  const [mapboxStyle, setMapboxStyle] = useState<string>(
    styleForProvider(initialProvider, slotStyle(initialProvider, settings))
  );
  const [mapbox3d, setMapbox3d] = useState<boolean>(settings.mapbox_3d_enabled !== false);
  const [mapboxQuality, setMapboxQuality] = useState<boolean>(settings.mapbox_quality_mode === true);
  const [hideBasemapPois, setHideBasemapPois] = useState<boolean>(settings.map_hide_basemap_pois === true);

  useEffect(() => {
    const nextProvider = normalizeProvider(settings.map_provider);
    setProvider(nextProvider);
    setMapTileUrl(settings.map_tile_url || '');
    setMapboxToken(settings.mapbox_access_token || '');
    setCartoKey(settings.carto_api_key || '');
    setMapboxStyle(styleForProvider(nextProvider, slotStyle(nextProvider, settings)));
    setMapbox3d(settings.mapbox_3d_enabled !== false);
    setMapboxQuality(settings.mapbox_quality_mode === true);
    setHideBasemapPois(settings.map_hide_basemap_pois === true);
  }, [settings]);

  const previewPlaces = useMemo((): Place[] => [previewPlace()], []);
  // Both GL engines need WebGL2. Without it the preview shows the Leaflet map the
  // trip planner falls back to, and both shells say why.
  const webgl2 = useWebGL2();
  const dark = useIsDark();
  // What MapLibre makes of a keyword, from the template as it is being edited,
  // resolved the way the trip map resolves it, so the preview shows that map.
  const keyword = useMemo(
    () =>
      mapLibreBasemap(
        provider === 'maplibre-gl' ? mapboxStyle : '',
        resolveTileUrl(mapTileUrl, OFM_POSITRON, cartoKey),
        dark,
        extraHosts
      ),
    [provider, mapboxStyle, mapTileUrl, cartoKey, dark, extraHosts]
  );
  const view = mapFormView({
    provider,
    style: mapboxStyle,
    template: mapTileUrl,
    cartoKey,
    managed,
    needsLeaflet: keyword.needsLeaflet,
  });
  const glPreview = provider !== 'leaflet' && webgl2 && !keyword.needsLeaflet;
  const webgl2Missing = provider !== 'leaflet' && !webgl2;

  const save = async (): Promise<void> => {
    setSaving(true);
    try {
      // Each provider saves into its own slot, so the other provider's style survives.
      const { shown, patch } = styleToSave(provider, mapboxStyle, mapTileUrl, settings.mapbox_style);
      if (mirrorStyleBeforeSave) setMapboxStyle(shown);
      await updateSettings({
        map_provider: provider,
        map_tile_url: mapTileUrl,
        mapbox_access_token: mapboxToken,
        carto_api_key: cartoKey,
        ...patch,
        mapbox_3d_enabled: mapbox3d,
        mapbox_quality_mode: mapboxQuality,
        map_hide_basemap_pois: hideBasemapPois,
      });
      // Only mirror the normalized style into the form once it is actually persisted.
      if (!mirrorStyleBeforeSave) setMapboxStyle(shown);
      toast.success(t('settings.toast.mapSaved'));
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setSaving(false);
    }
  };

  const changeProvider = (nextProvider: MapProvider) => {
    setProvider(nextProvider);
    const context = { savedMaplibreStyle: settings.maplibre_style, template: mapTileUrl };
    setMapboxStyle(styleOnProviderChange(provider, nextProvider, mapboxStyle, context));
  };

  return {
    managed,
    presets: mapPresetsFor(managed, hasAmapKey),
    stylePresets: provider === 'leaflet' ? [] : glStylePresetsFor(provider, t),
    canMapbox: mapboxOffered(managed, settings.mapbox_access_token),
    saving,
    provider,
    changeProvider,
    mapTileUrl,
    setMapTileUrl,
    ...view,
    mapboxToken,
    setMapboxToken,
    cartoKey,
    setCartoKey,
    mapboxStyle,
    setMapboxStyle,
    /** What the GL preview draws: the style, or what MapLibre makes of a keyword. */
    previewStyle: keyword.style ?? mapboxStyle,
    mapbox3d,
    setMapbox3d,
    mapboxQuality,
    setMapboxQuality,
    hideBasemapPois,
    setHideBasemapPois,
    // What the GL preview draws: the Mapbox-only switches count only on Mapbox.
    mapboxPreview: {
      enable3d: provider === 'mapbox-gl' && mapbox3d,
      quality: provider === 'mapbox-gl' && mapboxQuality,
      hidePois: provider === 'mapbox-gl' && hideBasemapPois,
    },
    previewPlaces,
    glPreview,
    webgl2Missing,
    save,
  };
}
