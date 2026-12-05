import { pluginsApi, type PluginAtlasLayer } from '../api/client';

export type { PluginAtlasLayer };

/**
 * The country tints plugins add to the Atlas (atlasLayerProvider hook). Online-only
 * and fail-safe on purpose: a plugin overlay is decoration over the user's own map,
 * so when it cannot be read the Atlas simply shows none.
 */
export const atlasPluginLayersRepo = {
  async layers(): Promise<PluginAtlasLayer[]> {
    try {
      const r = await pluginsApi.atlasLayers();
      return r.layers ?? [];
    } catch {
      return [];
    }
  },
};
