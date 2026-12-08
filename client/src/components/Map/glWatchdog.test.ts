import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearGlEngineFailure, hasGlEngineFailure } from '../../utils/webgl';
import { watchGlEngine } from './glWatchdog';

const removals: Array<() => void> = [];

function fixture() {
  const canvas = document.createElement('canvas');
  const container = { clientWidth: 400, clientHeight: 300 };
  const events = new Map<string, () => void>();
  const map = {
    getCanvas: () => canvas,
    getContainer: () => container,
    areTilesLoaded: vi.fn(() => false),
    once: (event: string, action: () => void) => events.set(event, action),
    triggerRepaint: vi.fn(),
  };
  watchGlEngine(map, 'maplibre-gl', 'https://tiles.openfreemap.org/styles/liberty');
  const remove = events.get('remove');
  if (remove) removals.push(remove);
  return { canvas, events, map };
}

beforeEach(() => {
  vi.useFakeTimers();
  clearGlEngineFailure('maplibre-gl');
});

afterEach(() => {
  removals.splice(0).forEach((remove) => remove());
  clearGlEngineFailure('maplibre-gl');
  vi.useRealTimers();
});

describe('GL watchdog', () => {
  it('falls back only for the renderer whose lost context does not recover', () => {
    const { canvas } = fixture();
    canvas.dispatchEvent(new Event('webglcontextlost'));
    vi.advanceTimersByTime(2999);
    expect(hasGlEngineFailure('maplibre-gl')).toBe(false);
    vi.advanceTimersByTime(1);
    expect(hasGlEngineFailure('maplibre-gl')).toBe(true);
    expect(hasGlEngineFailure('mapbox-gl')).toBe(false);
  });

  it('keeps a renderer whose lost context recovers every time', () => {
    const { canvas } = fixture();
    canvas.dispatchEvent(new Event('webglcontextlost'));
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    vi.advanceTimersByTime(3000);
    canvas.dispatchEvent(new Event('webglcontextlost'));
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    vi.advanceTimersByTime(3000);
    expect(hasGlEngineFailure('maplibre-gl')).toBe(false);
    canvas.dispatchEvent(new Event('webglcontextlost'));
    vi.advanceTimersByTime(3000);
    expect(hasGlEngineFailure('maplibre-gl')).toBe(true);
  });

  it('waits for a hidden page to be shown again before it counts the time to recover', () => {
    const { canvas } = fixture();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    canvas.dispatchEvent(new Event('webglcontextlost'));
    vi.advanceTimersByTime(10_000);
    expect(hasGlEngineFailure('maplibre-gl')).toBe(false);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    vi.advanceTimersByTime(3000);
    expect(hasGlEngineFailure('maplibre-gl')).toBe(false);
    hidden.mockRestore();
  });

  it('does not mistake pending tiles for a blank GPU frame', () => {
    const { canvas, events } = fixture();
    const getContext = vi.spyOn(canvas, 'getContext');
    events.get('load')?.();
    events.get('idle')?.();
    events.get('render')?.();
    expect(getContext).not.toHaveBeenCalled();
    expect(hasGlEngineFailure('maplibre-gl')).toBe(false);
  });

  it('switches off a renderer that reports a zero-sized canvas in a visible container', () => {
    const { canvas, events } = fixture();
    canvas.width = 0;
    events.get('load')?.();
    expect(hasGlEngineFailure('maplibre-gl')).toBe(true);
  });
});
