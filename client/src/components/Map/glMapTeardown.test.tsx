import { act, renderHook } from '@testing-library/react';
import type { RoadtripHazard } from '@trek/shared';
import type mapboxgl from 'mapbox-gl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeGlMap, FakeGlOverlay } from '../../../tests/helpers/fakeGlMap';
import { useRouteLegFocusStore } from '../../store/routeLegFocusStore';
import { useFerrataLayerGL } from '../Ferratas/useFerrataLayerGL';
import { LEG_HIT_LAYER_ID } from './dayLineLayers';
import type { DayLegLine } from './dayMapLines';
import { removeFromMap, resetMapCursor } from './glMapTeardown';
import { useDawarichTrailGL } from './useDawarichTrailGL';
import { useDayLinesGL } from './useDayLinesGL';
import { useHazardLayerGL } from './useHazardLayerGL';

vi.mock('../Ferratas/ferrataIcon', async (original) => ({
  ...(await original<typeof import('../Ferratas/ferrataIcon')>()),
  loadFerrataIcon: () => Promise.resolve({ width: 1, height: 1, data: new Uint8ClampedArray(4) }),
}));

const LEGS: DayLegLine[] = [
  {
    key: 'a',
    walks: false,
    sections: [
      {
        coords: [
          [48.2, 16.3],
          [48.3, 16.4],
        ],
        lane: 0,
      },
    ],
    ends: [
      { kind: 'stop', name: '1' },
      { kind: 'stop', name: '2' },
    ],
    color: '#0a84ff',
    mode: 'driving',
    time: '5 min',
    distance: '',
  },
];
const HAZARDS: RoadtripHazard[] = [
  {
    id: 'dwd-1',
    source: 'DWD',
    title: 'Gale',
    description: 'Gusts up to 85 km/h',
    updatedAt: '2026-09-14T10:00:00.000Z',
    validUntil: null,
    url: 'https://www.dwd.de/warnungen',
    geometry: { type: 'Point', coordinates: [13.4, 52.5] },
  },
];
const NO_TOURS: never[] = [];
const NO_FERRATAS: never[] = [];
const engine = { Marker: FakeGlOverlay, Popup: FakeGlOverlay } as never;
const popup = () => new FakeGlOverlay() as unknown as mapboxgl.Popup;
const onSelect = () => undefined;

type UseOverlay = (map: mapboxgl.Map | null) => void;

const useDayLinesOverlay: UseOverlay = (map) =>
  useDayLinesGL({ current: map }, !!map, engine, { legs: LEGS, tours: NO_TOURS, selectedPlaceId: null });
const useDawarichOverlay: UseOverlay = (map) => useDawarichTrailGL(map, !!map, null);
const useHazardOverlay: UseOverlay = (map) => useHazardLayerGL(map, !!map, HAZARDS, popup);
const useFerrataOverlay: UseOverlay = (map) => useFerrataLayerGL(map, NO_FERRATAS, onSelect);

/** Every hook here takes a layer, a source, an image or the cursor off the map as it goes. */
const OVERLAYS: Record<string, UseOverlay> = {
  'day lines': useDayLinesOverlay,
  'Dawarich trail': useDawarichOverlay,
  hazards: useHazardOverlay,
  ferratas: useFerrataOverlay,
};
const CASES = Object.keys(OVERLAYS).flatMap((name) =>
  (['mapbox-gl', 'maplibre-gl'] as const).map((provider) => ({ name, provider }))
);

beforeEach(() => useRouteLegFocusStore.setState({ hovered: null, pinned: null }));

describe('overlay cleanup on a map already removed', () => {
  it.each(CASES)('FE-MAP-TEARDOWN-001: $name leave a removed $provider map alone', ({ name, provider }) => {
    const fake = createFakeGlMap(provider);
    const { unmount } = renderHook(() => OVERLAYS[name](fake.map as unknown as mapboxgl.Map));
    expect(fake.layerIds()).not.toEqual([]);
    fake.map.remove();
    expect(() => unmount()).not.toThrow();
    expect(fake.listenerCount()).toBe(0);
  });

  it.each(CASES)('FE-MAP-TEARDOWN-002: $name let go of a $provider map rebuilt under them', ({ name, provider }) => {
    const fake = createFakeGlMap(provider);
    const { rerender } = renderHook(({ map }: { map: unknown }) => OVERLAYS[name](map as mapboxgl.Map | null), {
      initialProps: { map: fake.map as unknown },
    });
    fake.map.remove();
    expect(() => rerender({ map: null })).not.toThrow();
    expect(fake.listenerCount()).toBe(0);
  });

  it('FE-MAP-TEARDOWN-003: a pinned and hovered leg is let go of with the removed map', () => {
    const fake = createFakeGlMap('mapbox-gl');
    const { unmount } = renderHook(() => OVERLAYS['day lines'](fake.map as unknown as mapboxgl.Map));
    act(() => useRouteLegFocusStore.setState({ hovered: 'a', pinned: 'a' }));
    fake.map.remove();
    unmount();
    expect(useRouteLegFocusStore.getState()).toMatchObject({ hovered: null, pinned: null });
  });
});

describe('overlay cleanup on a live map', () => {
  it('FE-MAP-TEARDOWN-004: takes off what is there and skips what is not', () => {
    const fake = createFakeGlMap('maplibre-gl');
    fake.map.addSource('mine');
    fake.map.addSource('other');
    fake.map.addLayer({ id: 'mine-line' });
    fake.map.addImage('mine-icon');
    removeFromMap(fake.map, {
      layers: ['mine-line', 'mine-gone'],
      sources: ['mine', 'gone'],
      images: ['mine-icon', 'gone'],
    });
    expect(fake.layerIds()).toEqual([]);
    expect(fake.sourceIds()).toEqual(['other']);
    expect(fake.imageIds()).toEqual([]);
  });

  it('FE-MAP-TEARDOWN-005: puts the cursor back when the pointer rested on a leg', () => {
    const fake = createFakeGlMap('mapbox-gl');
    const { unmount } = renderHook(() => OVERLAYS['day lines'](fake.map as unknown as mapboxgl.Map));
    expect(fake.layerIds()).toContain(LEG_HIT_LAYER_ID);
    fake.canvas.style.cursor = 'pointer';
    unmount();
    expect(fake.canvas.style.cursor).toBe('');
    fake.canvas.style.cursor = 'copy';
    resetMapCursor(fake.map);
    expect(fake.canvas.style.cursor).toBe('');
  });
});
