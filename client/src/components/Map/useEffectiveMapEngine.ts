import { useState } from 'react';

import { OFM_POSITRON } from '../../constants/mapDefaults';
import { useIsDark } from '../../hooks/useIsDark';
import { useNetworkMode } from '../../hooks/useNetworkMode';
import { glTileStoreActive, tileCacheActive } from '../../native/tileCache';
import { useSettingsStore } from '../../store/settingsStore';
import type { GlMapProvider } from './glProviders';
import { useGlRenderer } from './glSupport';
import { glWorksOffline, leafletWorksOffline, offlineStyleFor } from './offlineBasemap';

/** What the map says about the basemap on screen when it is not the user's own. */
type OfflineBasemapPill =
  /** The stored basemap stands in, and that is all there is to say. */
  | { kind: 'stored' }
  /** The user's map is kept as far as it was viewed; the pill switches to the stored region and back. */
  | { kind: 'toggle'; pressed: boolean; onToggle: () => void };

export interface EffectiveMapEngine {
  /** The GL engine that draws this render, or null for Leaflet. */
  engine: GlMapProvider | null;
  /** The style a GL map draws instead of the user's: the stored offline basemap. */
  styleOverride?: string;
  /** The basemap the Leaflet map draws instead of the user's template, for the same reason. */
  tileUrlOverride?: string;
  pill: OfflineBasemapPill | null;
}

/**
 * Which engine draws a map and what it draws, for this render.
 *
 * The user's provider decides, as far as it can run here: Mapbox needs a token,
 * and both GL engines need WebGL2, so a map never fails to start and falls back
 * to Leaflet with the user's template instead. Nothing here writes a setting.
 *
 * Offline, a basemap with nothing stored to draw from switches to the stored
 * OpenFreeMap one ("prepare for offline" keeps it for every trip, whatever the
 * provider, sync/tilePrefetcher.ts), with the same markers and routes, and says
 * so with a pill. It switches back once the connection returns. In the iOS app
 * with its tile store, a Mapbox map keeps what was viewed for 30 days, so offline
 * it stays Mapbox and the pill offers the stored trip region instead.
 *
 * `tileUrl` is the template the caller resolved for Leaflet. The offline checks
 * run on the engine that actually draws, so the decision and the fallback can
 * never disagree.
 */
export function useEffectiveMapEngine(tileUrl: string | undefined): EffectiveMapEngine {
  const provider = useSettingsStore((s) => s.settings.map_provider);
  const token = useSettingsStore((s) => s.settings.mapbox_access_token);
  const maplibreStyle = useSettingsStore((s) => s.settings.maplibre_style);
  const configuredGl = useGlRenderer(provider, token);
  const { offline } = useNetworkMode();
  const offlineStyle = offlineStyleFor(useIsDark());
  const [preferStored, setPreferStored] = useState(false);

  const mapboxKept = configuredGl === 'mapbox-gl' && glTileStoreActive();
  const glFallback =
    !!configuredGl && offline && !glWorksOffline(configuredGl, maplibreStyle) && (!mapboxKept || preferStored);
  // A raster template cannot be served offline in the iOS app unless it has its tile store.
  const nativeIos = tileCacheActive() ? false : undefined;
  const leafletFallback = !configuredGl && offline && !leafletWorksOffline(tileUrl ?? OFM_POSITRON, nativeIos);

  let pill: OfflineBasemapPill | null = null;
  if (offline && mapboxKept) {
    pill = { kind: 'toggle', pressed: preferStored, onToggle: () => setPreferStored((v) => !v) };
  } else if (glFallback || leafletFallback) {
    pill = { kind: 'stored' };
  }

  return {
    engine: glFallback ? 'maplibre-gl' : configuredGl,
    styleOverride: glFallback ? offlineStyle : undefined,
    tileUrlOverride: leafletFallback ? offlineStyle : undefined,
    pill,
  };
}
