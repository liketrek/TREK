import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

import { useSettingsStore } from '../../store/settingsStore';
import type { GlStyle } from './glBasemap';
import { preservesMapLibreLayers, swapMapLibreBasemap } from './glBasemapSwap';
import { MAPBOX_DEFAULT_STYLE, styleForActiveProvider, type GlMapProvider } from './glProviders';

/**
 * The style a trip or journey GL map is built with: `override` where the
 * caller decided one (the stored offline basemap, or what a maplibre_style
 * keyword resolved to, both from useEffectiveMapEngine), otherwise the user's
 * own style slot for the engine, read exactly as the maps always read it.
 */
export function useGlStyle(provider: GlMapProvider, override: GlStyle | undefined, map: RefObject<unknown>) {
  const mapboxStyle = useSettingsStore((s) => s.settings.mapbox_style || MAPBOX_DEFAULT_STYLE);
  const maplibreStyle = useSettingsStore((s) => s.settings.maplibre_style || '');
  const style = override ?? styleForActiveProvider(provider, mapboxStyle, maplibreStyle);
  const latestStyle = useRef(style);
  useLayoutEffect(() => {
    latestStyle.current = style;
  }, [style]);
  const canSwap = provider === 'maplibre-gl' && preservesMapLibreLayers(style);
  useEffect(() => {
    if (canSwap) swapMapLibreBasemap(map.current, style);
  }, [canSwap, map, style]);
  return { style, latestStyle, rebuildKey: canSwap ? null : style };
}
