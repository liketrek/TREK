type Listener = (event?: unknown) => void;

interface Style {
  layers: Map<string, { id: string }>;
  sources: Map<string, { setData: (data: unknown) => void }>;
  images: Set<string>;
}

const newStyle = (): Style => ({ layers: new Map(), sources: new Map(), images: new Set() });

/**
 * A GL map that keeps what is put on it and behaves like the engine once remove() ran:
 * both lose their style, mapbox-gl reads it unguarded in getLayer() and getSource() and
 * drops its canvas, maplibre-gl answers those two with undefined, keeps the canvas and
 * throws on hasImage() and on taking a layer or source off.
 */
export function createFakeGlMap(engine: 'mapbox-gl' | 'maplibre-gl') {
  const mapbox = engine === 'mapbox-gl';
  const container = document.createElement('div');
  const canvasContainer = document.createElement('div');
  const canvas = document.createElement('canvas');
  const listeners = new Map<string, Set<Listener>>();
  let style: Style | undefined = newStyle();
  let removed = false;

  const onStyle = (): Style => {
    if (!style) throw new TypeError("Cannot read properties of undefined (reading 'style')");
    return style;
  };
  const nameOf = (type: string, layer: unknown) => (typeof layer === 'string' ? `${type}:${layer}` : type);
  const listen = (type: string, layer: unknown, listener?: Listener) => {
    const name = nameOf(type, layer);
    const known = listeners.get(name) ?? new Set<Listener>();
    known.add(listener ?? (layer as Listener));
    listeners.set(name, known);
  };

  const map = {
    on: listen,
    once: listen,
    off: (type: string, layer: unknown, listener?: Listener) => {
      listeners.get(nameOf(type, layer))?.delete(listener ?? (layer as Listener));
    },
    remove: () => {
      style = undefined;
      removed = true;
    },
    loaded: () => true,
    isStyleLoaded: () => !!style,
    getStyle: () => (style ? { version: 8, layers: [...style.layers.values()], sources: {} } : undefined),
    addSource: (id: string) => {
      onStyle().sources.set(id, { setData: () => undefined });
    },
    getSource: (id: string) => (mapbox ? onStyle() : style)?.sources.get(id),
    removeSource: (id: string) => {
      onStyle().sources.delete(id);
    },
    addLayer: (layer: { id: string }) => {
      onStyle().layers.set(layer.id, layer);
    },
    getLayer: (id: string) => (mapbox ? onStyle() : style)?.layers.get(id),
    removeLayer: (id: string) => {
      onStyle().layers.delete(id);
    },
    hasImage: (id: string) => (mapbox ? !!style?.images.has(id) : onStyle().images.has(id)),
    addImage: (id: string) => {
      onStyle().images.add(id);
    },
    removeImage: (id: string) => {
      onStyle().images.delete(id);
    },
    setFilter: () => undefined,
    setPaintProperty: () => undefined,
    setLayoutProperty: () => undefined,
    getCanvas: () => (mapbox && removed ? undefined : canvas),
    getCanvasContainer: () => (mapbox && removed ? undefined : canvasContainer),
    getContainer: () => container,
    queryRenderedFeatures: () => [],
    querySourceFeatures: () => [],
    addControl: () => undefined,
    removeControl: () => undefined,
    fitBounds: () => undefined,
    flyTo: () => undefined,
    easeTo: () => undefined,
    jumpTo: () => undefined,
    getZoom: () => 10,
    getBearing: () => 0,
    getCenter: () => ({ lng: 0, lat: 0 }),
    getBounds: () => ({ getSouth: () => 0, getWest: () => 0, getNorth: () => 1, getEast: () => 1 }),
    project: ([x, y]: [number, number]) => ({ x, y }),
    unproject: ([lng, lat]: [number, number]) => ({ lng, lat }),
  };

  return {
    map,
    canvas,
    isRemoved: () => removed,
    layerIds: () => [...(style?.layers.keys() ?? [])],
    sourceIds: () => [...(style?.sources.keys() ?? [])],
    imageIds: () => [...(style?.images ?? [])],
    listenerCount: () => [...listeners.values()].reduce((sum, known) => sum + known.size, 0),
    emit: (name: string, event?: unknown) => [...(listeners.get(name) ?? [])].forEach((listener) => listener(event)),
  };
}

export type FakeGlMap = ReturnType<typeof createFakeGlMap>;

/** The engine's marker and popup, which need nothing of the map to be taken off. */
export class FakeGlOverlay {
  private readonly element: HTMLElement;
  constructor(options?: { element?: HTMLElement }) {
    this.element = options?.element ?? document.createElement('div');
  }
  setLngLat() {
    return this;
  }
  setDOMContent() {
    return this;
  }
  addTo() {
    return this;
  }
  remove() {
    return this;
  }
  getElement() {
    return this.element;
  }
}
