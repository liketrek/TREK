// FE-MAP-PLACENAMESHOOK-001 to FE-MAP-PLACENAMESHOOK-002
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useSettingsStore } from '../../store/settingsStore';
import { tagPlaceName } from './placeNameLabels';
import { useGlPlaceNames } from './usePlaceNameLayout';

beforeEach(() => {
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    cb(0);
    return 1;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

function glMap() {
  const container = document.createElement('div');
  const pin = document.createElement('div');
  tagPlaceName(pin, 'Senso-ji', 0);
  container.appendChild(pin);
  document.body.appendChild(container);
  const handlers = new Set<() => void>();
  return {
    container,
    map: {
      getContainer: () => container,
      on: vi.fn((_t: 'moveend', fn: () => void) => handlers.add(fn)),
      off: vi.fn((_t: 'moveend', fn: () => void) => handlers.delete(fn)),
    },
    handlers,
  };
}

describe('useGlPlaceNames', () => {
  it('FE-MAP-PLACENAMESHOOK-001: with the setting on, names are laid out and follow every move', () => {
    useSettingsStore.setState((s) => ({ settings: { ...s.settings, map_place_labels: true } }));
    const { container, map, handlers } = glMap();
    const { unmount } = renderHook(() => useGlPlaceNames(map));
    expect(container.querySelector('.trek-place-name')?.textContent).toBe('Senso-ji');
    expect(map.on).toHaveBeenCalledWith('moveend', expect.any(Function));
    unmount();
    expect(handlers.size).toBe(0);
  });

  it('FE-MAP-PLACENAMESHOOK-002: with the setting off, or no map yet, there are no names', () => {
    useSettingsStore.setState((s) => ({ settings: { ...s.settings, map_place_labels: false } }));
    const { container, map } = glMap();
    renderHook(() => useGlPlaceNames(map));
    expect(container.querySelector('.trek-place-name')).toBeNull();
    expect(map.on).not.toHaveBeenCalled();
    renderHook(() => useGlPlaceNames(null));
  });
});
