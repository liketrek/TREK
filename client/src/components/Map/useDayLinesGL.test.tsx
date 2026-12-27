import { act, renderHook } from '@testing-library/react';
import type mapboxgl from 'mapbox-gl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useRouteLegFocusStore } from '../../store/routeLegFocusStore';
import { isDayLegHit, LEG_HIT_LAYER_ID } from './dayLineLayers';
import type { DayLegLine, DayTourTrack } from './dayMapLines';
import { useDayLinesGL } from './useDayLinesGL';

type Handler = (event: unknown) => void;

function fakeGl(zoom = 14) {
  const handlers = new Map<string, Handler>();
  const sources = new Map<string, { setData: ReturnType<typeof vi.fn> }>();
  const layers = new Map<string, { source: string }>();
  const markers: HTMLElement[] = [];
  const popup = { shown: null as HTMLElement | null };
  const canvas = document.createElement('canvas');
  const nameOf = (type: string, layer: unknown) => (typeof layer === 'string' ? `${type}:${layer}` : type);
  const map = {
    addSource: (id: string) => sources.set(id, { setData: vi.fn() }),
    getSource: (id: string) => sources.get(id),
    addLayer: vi.fn((layer: { id: string; source: string }) => layers.set(layer.id, layer)),
    getLayer: (id: string) => layers.get(id),
    setPaintProperty: vi.fn(),
    setLayoutProperty: vi.fn(),
    hasImage: () => false,
    addImage: vi.fn(),
    getZoom: () => zoom,
    getCanvas: () => canvas,
    queryRenderedFeatures: vi.fn((): unknown[] => []),
    on: (type: string, layer: unknown, handler?: Handler) =>
      handlers.set(nameOf(type, layer), handler ?? (layer as Handler)),
    off: (type: string, layer: unknown) => handlers.delete(nameOf(type, layer)),
  };
  class Popup {
    setLngLat() {
      return this;
    }
    setDOMContent(content: HTMLElement) {
      popup.shown = content;
      return this;
    }
    addTo() {
      return this;
    }
    remove() {
      popup.shown = null;
    }
  }
  class Marker {
    constructor(private readonly options: { element: HTMLElement }) {}
    setLngLat() {
      return this;
    }
    addTo() {
      markers.push(this.options.element);
      return this;
    }
    remove() {
      markers.splice(markers.indexOf(this.options.element), 1);
    }
  }
  return { map, handlers, sources, layers, markers, popup, gl: { Popup, Marker } as never };
}

const coords: [number, number][] = [
  [32.65, -16.95],
  [32.66, -16.94],
];
const legs: DayLegLine[] = [
  {
    key: 'a',
    walks: false,
    color: '#0a84ff',
    mode: 'driving',
    sections: [{ coords, lane: 1 }],
    ends: [
      { kind: 'stop', name: '1' },
      { kind: 'stop', name: '2' },
    ],
    time: '5 min',
    distance: '',
  },
  {
    key: 'b',
    walks: true,
    color: '#f97316',
    mode: 'walking',
    sections: [{ coords, lane: 0 }],
    ends: null,
    time: '',
    distance: '',
  },
];
const tours: DayTourTrack[] = [
  {
    placeId: 7,
    color: '#123456',
    sections: [{ coords, lane: 1 }],
    turn: { lat: 32.66, lng: -16.94, name: null },
    points: [{ lat: 32.655, lng: -16.945, name: 'Hut' }],
  },
];
const lines = { legs, tours, selectedPlaceId: null };
const mount = (fake: ReturnType<typeof fakeGl>, props = lines) => {
  const ref = { current: fake.map };
  return renderHook((input: typeof lines) => useDayLinesGL(ref, true, fake.gl, input), { initialProps: props });
};
const focus = () => useRouteLegFocusStore.getState();
const over = { features: [{ properties: { leg: 'a' } }], lngLat: {}, point: {} };

beforeEach(() => useRouteLegFocusStore.setState({ hovered: null, pinned: null }));

describe('useDayLinesGL', () => {
  it('FE-MAP-DAYGL-001: puts each section into its source with the offset of its lane', () => {
    const fake = fakeGl();
    mount(fake);
    const data = fake.sources.get('trip-leg')?.setData.mock.calls[0]?.[0];
    expect(data.features.map((feature: { properties: unknown }) => feature.properties)).toEqual([
      expect.objectContaining({ leg: 'a', color: '#0a84ff', walks: false, lane: 1, offset: 4 }),
      expect.objectContaining({ leg: 'b', color: '#f97316', walks: true, lane: 0, offset: 0 }),
    ]);
    expect(data.features[0].geometry.coordinates[0]).toEqual([-16.95, 32.65]);
    expect(fake.layers.has(LEG_HIT_LAYER_ID)).toBe(true);
    expect(fake.sources.has('trip-day-tour')).toBe(true);
  });

  it('FE-MAP-DAYGL-002: adds nothing to a map without a day, and empties it when the day goes', () => {
    const fake = fakeGl();
    const { rerender } = mount(fake, { legs: [], tours: [], selectedPlaceId: null });
    expect(fake.sources.size).toBe(0);
    rerender(lines);
    rerender({ legs: [], tours: [], selectedPlaceId: null });
    expect(fake.sources.get('trip-leg')?.setData.mock.lastCall?.[0].features).toEqual([]);
    expect(fake.markers).toHaveLength(0);
  });

  it('FE-MAP-DAYGL-003: the leg under the pointer lights up with its card and goes out after it', () => {
    const fake = fakeGl();
    mount(fake);
    act(() => fake.handlers.get(`mousemove:${LEG_HIT_LAYER_ID}`)?.(over));
    expect(focus().hovered).toBe('a');
    expect(fake.popup.shown?.textContent).toBe('125 min');
    expect(fake.map.setPaintProperty).toHaveBeenCalledWith(
      'trip-leg-line',
      'line-opacity',
      expect.arrayContaining(['case'])
    );
    // A faded leg gives up its rim: nothing of it is left to shine through the line.
    expect(fake.map.setPaintProperty).toHaveBeenCalledWith('trip-leg-casing', 'line-opacity', [
      'case',
      ['==', ['get', 'leg'], 'a'],
      1,
      0,
    ]);
    act(() => fake.handlers.get(`mouseleave:${LEG_HIT_LAYER_ID}`)?.({}));
    expect(focus().hovered).toBeNull();
    expect(fake.popup.shown).toBeNull();
    expect(fake.map.setPaintProperty).toHaveBeenLastCalledWith('trip-leg-arrow', 'icon-opacity', 1);
  });

  it('FE-MAP-DAYGL-004: a pin over the line keeps the pointer to itself', () => {
    const fake = fakeGl();
    mount(fake);
    const pin = document.createElement('div');
    pin.className = 'maplibregl-marker';
    act(() => fake.handlers.get(`mousemove:${LEG_HIT_LAYER_ID}`)?.({ ...over, originalEvent: { target: pin } }));
    expect(focus().hovered).toBeNull();
  });

  it('FE-MAP-DAYGL-005: a click on a leg keeps it, one beside every leg lets go', () => {
    const fake = fakeGl();
    mount(fake);
    fake.map.queryRenderedFeatures.mockReturnValue(over.features);
    act(() => fake.handlers.get('click')?.(over));
    expect(focus().pinned).toBe('a');
    expect(isDayLegHit(fake.map as unknown as mapboxgl.Map, {})).toBe(true);
    fake.map.queryRenderedFeatures.mockReturnValue([]);
    act(() => fake.handlers.get('click')?.(over));
    expect(focus().pinned).toBeNull();
    expect(fake.popup.shown).toBeNull();
  });

  it('FE-MAP-DAYGL-007: a tapped leg’s card follows its new figures and goes with the leg on a change of day', () => {
    const fake = fakeGl();
    const { rerender } = mount(fake);
    fake.map.queryRenderedFeatures.mockReturnValue(over.features);
    act(() => fake.handlers.get('click')?.(over));
    rerender({ ...lines, legs: [{ ...legs[0], time: '20 min' }] });
    expect(fake.popup.shown?.textContent).toBe('1220 min');
    expect(focus().pinned).toBe('a');
    rerender({ ...lines, legs: [{ ...legs[0], key: 'c' }] });
    expect(fake.popup.shown).toBeNull();
    expect(focus().pinned).toBeNull();
  });

  it('FE-MAP-DAYGL-008: moving on to a leg without a name or figures takes the last card away', () => {
    const fake = fakeGl();
    mount(fake);
    const move = fake.handlers.get(`mousemove:${LEG_HIT_LAYER_ID}`);
    act(() => move?.(over));
    act(() => move?.({ ...over, features: [{ properties: { leg: 'b' } }] }));
    expect(focus().hovered).toBe('b');
    expect(fake.popup.shown).toBeNull();
  });

  it('FE-MAP-DAYGL-006: marks a tour’s points and turn close up, or once it is picked, and lets go on leaving', () => {
    const near = fakeGl(14);
    const { unmount } = mount(near);
    expect(near.markers.map((marker) => marker.textContent)).toEqual(['Hut', expect.any(String)]);
    act(() => focus().pin('a'));
    unmount();
    expect(near.markers).toHaveLength(0);
    expect(focus().pinned).toBeNull();
    const far = fakeGl(11);
    const { rerender } = mount(far);
    expect(far.markers).toHaveLength(0);
    rerender({ ...lines, selectedPlaceId: 7 as never });
    expect(far.markers).toHaveLength(2);
  });
});
