import { useMemo, useState } from 'react';

import { OFM_POSITRON } from '../../constants/mapDefaults';
import { useIsDark } from '../../hooks/useIsDark';
import { useNetworkMode } from '../../hooks/useNetworkMode';
import { glTileStoreActive, tileCacheActive } from '../../native/tileCache';
import { useAuthStore } from '../../store/authStore';
import { useSettingsStore } from '../../store/settingsStore';
import { isGlRasterStyle, mapLibreBasemap, type GlStyle } from './glBasemap';
import type { GlMapProvider } from './glProviders';
import { useGlEngineFailed, useGlRenderer } from './glSupport';
import { glWorksOffline, leafletWorksOffline, offlineStyleFor } from './offlineBasemap';
import { rasterTemplateFailed, useRasterHealth } from './rasterHealth';

/** What the map says about the basemap on screen when it is not the user's own. */
export type BasemapPillState =
  /** The stored basemap stands in, and that is all there is to say. */
  | { kind: 'stored' }
  /** The user's map is kept as far as it was viewed; the pill switches to the stored region and back. */
  | { kind: 'toggle'; pressed: boolean; onToggle: () => void }
  /** The user's template did not load in MapLibre here, so the classic 2D map draws it. */
  | { kind: 'classic' };

interface EffectiveMapEngine {
  /** The GL engine that draws this render, or null for Leaflet. */
  engine: GlMapProvider | null;
  /** The style a GL map draws instead of its own slot: the stored offline basemap, or a resolved keyword. */
  styleOverride?: GlStyle;
  /** The basemap the Leaflet map draws instead of the user's template, for the same reason. */
  tileUrlOverride?: string;
  pill: BasemapPillState | null;
}

/**
 * Which engine draws a map and what it draws, for this render.
 *
 * The user's provider decides, as far as it can run here: Mapbox needs a token,
 * and both GL engines need WebGL2, so a map never fails to start and falls back
 * to Leaflet with the user's template instead. Nothing here writes a setting.
 *
 * A MapLibre user may have chosen a keyword instead of a style
 * (glBasemap.ts): `trek:ofm-auto` follows the colour scheme, `trek:template`
 * draws `tileUrl`, the template the caller resolved for Leaflet. A template a
 * GL map cannot draw here (GCJ-02, a host the CSP does not name, tiles that
 * failed in this session) is drawn by Leaflet for this render, the setting
 * untouched; only a failure at runtime is worth a pill.
 *
 * Offline, a basemap with nothing stored to draw from switches to the stored
 * OpenFreeMap one ("prepare for offline" keeps it for every trip, whatever the
 * provider, sync/tilePrefetcher.ts), with the same markers and routes, and says
 * so with a pill. It switches back once the connection returns. In the iOS app
 * with its tile store, a Mapbox map keeps what was viewed for 30 days, so offline
 * it stays Mapbox and the pill offers the stored trip region instead.
 *
 * The offline checks run on the engine that actually draws, after the template
 * decided it, so the decision and the fallback can never disagree.
 */
export function useEffectiveMapEngine(tileUrl: string | undefined): EffectiveMapEngine {
  const provider = useSettingsStore((s) => s.settings.map_provider);
  const token = useSettingsStore((s) => s.settings.mapbox_access_token);
  const maplibreStyle = useSettingsStore((s) => s.settings.maplibre_style);
  const extraHosts = useAuthStore((s) => s.mapExtraConnectHosts);
  const configuredGl = useGlRenderer(provider, token);
  const maplibreFailed = useGlEngineFailed('maplibre-gl');
  const { offline } = useNetworkMode();
  const dark = useIsDark();
  const offlineStyle = offlineStyleFor(dark);
  const [preferStored, setPreferStored] = useState(false);
  useRasterHealth();

  const template = tileUrl ?? OFM_POSITRON;
  const keyword = useMemo(
    () => mapLibreBasemap(maplibreStyle, template, dark, extraHosts),
    [maplibreStyle, template, dark, extraHosts]
  );
  const drawn = templateEngine(configuredGl, keyword);

  const mapboxKept = drawn.engine === 'mapbox-gl' && glTileStoreActive();
  const glFallback =
    !!drawn.engine &&
    offline &&
    !glWorksOffline(drawn.engine, drawn.style ?? maplibreStyle) &&
    (!mapboxKept || preferStored);
  // A raster template cannot be served offline in the iOS app unless it has its tile store.
  const nativeIos = tileCacheActive() ? false : undefined;
  const leafletFallback = !drawn.engine && offline && !leafletWorksOffline(template, nativeIos);

  let pill: BasemapPillState | null = null;
  if (offline && mapboxKept) {
    pill = { kind: 'toggle', pressed: preferStored, onToggle: () => setPreferStored((v) => !v) };
  } else if (glFallback || leafletFallback) {
    pill = { kind: 'stored' };
  } else if (drawn.templateFailed) {
    pill = { kind: 'classic' };
  }

  if (glFallback) {
    return maplibreFailed
      ? { engine: null, tileUrlOverride: offlineStyle, pill }
      : { engine: 'maplibre-gl', styleOverride: offlineStyle, pill };
  }
  return {
    engine: drawn.engine,
    styleOverride: drawn.style,
    tileUrlOverride: leafletFallback ? offlineStyle : undefined,
    pill,
  };
}

/**
 * The engine a render takes once the MapLibre keyword had its say: MapLibre
 * with the style the keyword resolved to, or Leaflet for a template it cannot
 * draw here or whose tiles failed in this session. Any other provider, and
 * MapLibre without a keyword, draws as configured.
 */
function templateEngine(
  configuredGl: GlMapProvider | null,
  keyword: ReturnType<typeof mapLibreBasemap>
): { engine: GlMapProvider | null; style?: GlStyle; templateFailed: boolean } {
  if (configuredGl !== 'maplibre-gl') return { engine: configuredGl, templateFailed: false };
  const templateFailed =
    isGlRasterStyle(keyword.style) && rasterTemplateFailed(keyword.style.metadata['trek:template']);
  if (keyword.needsLeaflet || templateFailed) return { engine: null, templateFailed };
  return { engine: 'maplibre-gl', style: keyword.style, templateFailed: false };
}
