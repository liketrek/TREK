import { OPENFREEMAP_HOST } from '@trek/shared';
import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';

import { MAP_MAX_ZOOM } from '../../constants/mapDefaults';
import { offlineStyle } from '../../native/offlineTiles';
import { isGlRasterStyle, type GlStyle } from './glBasemap';
import { watchRasterHealth } from './rasterHealth';

type SwapMap = Pick<MapLibreMap, 'getStyle' | 'once' | 'setStyle' | 'getMaxZoom' | 'setMaxZoom'>;
type BasemapIds = { sources: Set<string>; layers: Set<string> };

interface SwapState {
  basemap?: BasemapIds;
  requested: GlStyle;
  vectorCeiling: number;
  stopWatchingRaster?: () => void;
}

const swaps = new WeakMap<object, SwapState>();

function basemapIds(style: StyleSpecification): BasemapIds {
  return {
    sources: new Set(Object.keys(style.sources)),
    layers: new Set(style.layers.map((layer) => layer.id)),
  };
}

export function preservesMapLibreLayers(style: GlStyle): boolean {
  return isGlRasterStyle(style) || style.startsWith(`https://${OPENFREEMAP_HOST}/styles/`);
}

function canSwap(map: unknown): map is SwapMap {
  const value = map as Partial<SwapMap> | null;
  return (
    typeof value?.setStyle === 'function' &&
    typeof value.getStyle === 'function' &&
    typeof value.once === 'function' &&
    typeof value.getMaxZoom === 'function' &&
    typeof value.setMaxZoom === 'function'
  );
}

function keepAppLayers(
  previous: StyleSpecification,
  next: StyleSpecification,
  basemap: BasemapIds
): StyleSpecification {
  const nextIds = basemapIds(next);
  const sources = Object.fromEntries(
    Object.entries(previous.sources).filter(([id]) => !basemap.sources.has(id) && !nextIds.sources.has(id))
  );
  const layers = previous.layers.filter((layer) => !basemap.layers.has(layer.id) && !nextIds.layers.has(layer.id));
  return { ...next, sources: { ...next.sources, ...sources }, layers: [...next.layers, ...layers] };
}

/** Capture the renderer's own layers before the trip or Journey adds its overlays. */
export function rememberMapLibreBasemap(map: unknown, style: GlStyle): void {
  if (!canSwap(map) || !preservesMapLibreLayers(style)) return;
  const state: SwapState = {
    requested: style,
    vectorCeiling: isGlRasterStyle(style) ? 22 : map.getMaxZoom(),
    stopWatchingRaster: watchRasterHealth(map, style),
  };
  swaps.set(map, state);
  map.once('load', () => {
    state.basemap = basemapIds(map.getStyle());
  });
  map.once('remove', () => state.stopWatchingRaster?.());
}

/** Swap the basemap while keeping the camera, the trip overlays and the map instance. */
export function swapMapLibreBasemap(map: unknown, style: GlStyle): void {
  if (!canSwap(map) || !preservesMapLibreLayers(style)) return;
  const state = swaps.get(map);
  if (!state || state.requested === style) return;
  state.requested = style;

  const apply = () => {
    const basemap = state.basemap;
    if (!basemap || state.requested !== style) return;
    map.setStyle(offlineStyle(style), {
      transformStyle(previous, next) {
        state.basemap = basemapIds(next);
        state.stopWatchingRaster?.();
        state.stopWatchingRaster = watchRasterHealth(map, style);
        map.setMaxZoom(isGlRasterStyle(style) ? MAP_MAX_ZOOM : state.vectorCeiling);
        return previous ? keepAppLayers(previous, next, basemap) : next;
      },
    });
  };
  if (state.basemap) apply();
  else map.once('load', apply);
}
