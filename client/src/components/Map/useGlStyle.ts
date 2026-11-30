import { useSettingsStore } from '../../store/settingsStore';
import type { GlStyle } from './glBasemap';
import { MAPBOX_DEFAULT_STYLE, styleForActiveProvider, type GlMapProvider } from './glProviders';

/**
 * The style a trip or journey GL map is built with: `override` where the
 * caller decided one (the stored offline basemap, or what a maplibre_style
 * keyword resolved to, both from useEffectiveMapEngine), otherwise the user's
 * own style slot for the engine, read exactly as the maps always read it.
 */
export function useGlStyle(provider: GlMapProvider, override?: GlStyle): GlStyle {
  const mapboxStyle = useSettingsStore((s) => s.settings.mapbox_style || MAPBOX_DEFAULT_STYLE);
  const maplibreStyle = useSettingsStore((s) => s.settings.maplibre_style || '');
  return override ?? styleForActiveProvider(provider, mapboxStyle, maplibreStyle);
}
