/** What a cleanup asks of a GL map; mapbox-gl and maplibre-gl both answer it. */
interface TeardownMap {
  getStyle?(): unknown;
  getLayer(id: string): unknown;
  removeLayer(id: string): unknown;
  getSource(id: string): unknown;
  removeSource(id: string): unknown;
  hasImage(id: string): boolean;
  removeImage(id: string): unknown;
}

interface Drawn {
  layers: readonly string[];
  sources: readonly string[];
  images?: readonly string[];
}

/**
 * Takes an overlay's layers, sources and images off the map. The map's own cleanup may
 * have run first: remove() takes the style with everything on it, and a map without a
 * style throws when asked for a layer (mapbox-gl) or an image (maplibre-gl).
 */
export function removeFromMap(map: TeardownMap, { layers, sources, images = [] }: Drawn): void {
  if (!map.getStyle?.()) return;
  for (const layer of layers) if (map.getLayer(layer)) map.removeLayer(layer);
  for (const source of sources) if (map.getSource(source)) map.removeSource(source);
  for (const image of images) if (map.hasImage(image)) map.removeImage(image);
}

/** Puts the map's own cursor back; mapbox-gl has no canvas any more once the map is removed. */
export function resetMapCursor(map: { getCanvas(): HTMLElement | undefined }): void {
  const canvas = map.getCanvas();
  if (canvas) canvas.style.cursor = '';
}
