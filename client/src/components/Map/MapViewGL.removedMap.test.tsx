import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeGlMap, FakeGlOverlay, type FakeGlMap } from '../../../tests/helpers/fakeGlMap';
import { render } from '../../../tests/helpers/render';
import { resetAllStores } from '../../../tests/helpers/store';
import { useSettingsStore } from '../../store/settingsStore';
import ErrorBoundary from '../shared/ErrorBoundary';
import type { DayLegLine } from './dayMapLines';
import { MapViewGL } from './MapViewGL';

// The map goes before the overlays on it: MapViewGL's own cleanup removes it, then theirs run.

const maps: FakeGlMap[] = [];

class LngLatBounds {
  extend() {
    return this;
  }
  getCenter() {
    return { lng: 0, lat: 0 };
  }
}

const engineFor = (provider: 'mapbox-gl' | 'maplibre-gl') =>
  ({
    accessToken: '',
    Map: function () {
      const fake = createFakeGlMap(provider);
      maps.push(fake);
      return fake.map;
    },
    Marker: FakeGlOverlay,
    Popup: FakeGlOverlay,
    NavigationControl: vi.fn(),
    LngLatBounds,
  }) as never;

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

const set = (settings: Record<string, unknown>) =>
  useSettingsStore.setState((state) => ({ settings: { ...state.settings, ...settings } }));

async function open(provider: 'mapbox-gl' | 'maplibre-gl') {
  const failed = vi.fn();
  const view = render(
    <ErrorBoundary boundaryId="map:gl" fallback={() => failed() ?? null}>
      <MapViewGL gl={engineFor(provider)} glProvider={provider} places={[]} fitKey={1} dayLegs={LEGS} />
    </ErrorBoundary>
  );
  await act(async () => maps[0]?.emit('load'));
  return { ...view, failed };
}

beforeEach(() => {
  set({
    map_provider: 'mapbox-gl',
    mapbox_access_token: 'pk.test_token',
    mapbox_style: 'mapbox://styles/mapbox/streets-v12',
    mapbox_3d_enabled: false,
  });
});

afterEach(() => {
  maps.length = 0;
  resetAllStores();
});

describe('MapViewGL with a map removed before its overlays', () => {
  it.each(['mapbox-gl', 'maplibre-gl'] as const)(
    'FE-COMP-MAPVIEWGL-REMOVED-001: leaving a trip with a day route on a %s map does not throw',
    async (provider) => {
      const { unmount } = await open(provider);
      expect(maps[0].layerIds()).toEqual(expect.arrayContaining(['trip-leg-hit', 'trek-dawarich-trail-line']));
      expect(() => unmount()).not.toThrow();
      expect(maps[0].isRemoved()).toBe(true);
    }
  );

  it('FE-COMP-MAPVIEWGL-REMOVED-002: a new Mapbox style rebuilds the map with its overlays, not the error fallback', async () => {
    const { failed } = await open('mapbox-gl');
    await act(async () => set({ mapbox_style: 'mapbox://styles/mapbox/outdoors-v12' }));
    expect(maps).toHaveLength(2);
    expect(maps[0].isRemoved()).toBe(true);
    await act(async () => maps[1].emit('load'));
    expect(failed).not.toHaveBeenCalled();
    expect(maps[1].layerIds()).toEqual(expect.arrayContaining(['trip-leg-hit', 'trek-dawarich-trail-line']));
  });
});
