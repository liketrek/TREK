// FE-ATLAS2-RENDER-200 to FE-ATLAS2-RENDER-214: the AtlasGlobe component wiring a (faked) GlobeEngine
// to its props: lifecycle, callbacks, painting, theme, inset and the label overlay.
import { act, render } from '@testing-library/react';
import { createRef, type ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AtlasMeshManifest, GlobeEngine, GlobeEngineOptions, GlobeHit } from './GlobeEngine';
import type { GlobeTheme } from './GlobeRenderer';

const h = vi.hoisted(() => {
  const state = { engines: [] as FakeEngine[], failNext: null as unknown };
  class FakeEngine {
    opts: GlobeEngineOptions;
    manifest: AtlasMeshManifest | null = null;
    onRegionLoaded: ((a2: string) => void) | null = null;
    themes: GlobeTheme[] = [];
    insets: number[] = [];
    kicks = 0;
    disposed = false;
    static create(opts: GlobeEngineOptions): FakeEngine {
      return new FakeEngine(opts);
    }

    constructor(opts: GlobeEngineOptions) {
      if (state.failNext !== null) {
        const err = state.failNext;
        state.failNext = null;
        throw err;
      }
      this.opts = opts;
      state.engines.push(this);
    }
    setTheme(theme: GlobeTheme): void {
      this.themes.push(theme);
    }
    setInsetBottom(px: number): void {
      this.insets.push(px);
    }
    kick(): void {
      this.kicks++;
    }
    dispose(): void {
      this.disposed = true;
    }
  }
  const placeLabels = vi.fn(
    (
      _host: HTMLDivElement,
      _pool: unknown[],
      _engine: GlobeEngine,
      _labelFor: (a2: string) => string | null,
      _labelRegionsOf?: (a2: string) => boolean
    ) => undefined
  );
  return { FakeEngine, state, placeLabels };
});

vi.mock('./GlobeEngine', () => ({ GlobeEngine: h.FakeEngine }));
vi.mock('./globeLabels', () => ({ placeLabels: h.placeLabels }));

import AtlasGlobe, { type AtlasGlobeHandle } from './AtlasGlobe';

type Props = ComponentProps<typeof AtlasGlobe>;

const MANIFEST = {
  version: 1,
  lods: ['110m'],
  regionLods: [],
  world: {},
  countries: [],
} as unknown as AtlasMeshManifest;

function baseProps(over: Partial<Props> = {}): Props {
  return {
    fetchBase: vi.fn(),
    fetchJson: vi.fn(async (_path: string) => ({})),
    dark: true,
    labelFor: (a2: string) => a2,
    paint: vi.fn(),
    paintKey: 1,
    ...over,
  };
}

function engine(i = 0): InstanceType<typeof h.FakeEngine> {
  const e = h.state.engines[i];
  if (!e) throw new Error(`no engine ${i}`);
  return e;
}

/** The fake as the GlobeEngine the callbacks hand around. */
function asEngine(e: InstanceType<typeof h.FakeEngine>): GlobeEngine {
  return e as unknown as GlobeEngine;
}

beforeEach(() => {
  h.state.engines.length = 0;
  h.state.failNext = null;
  h.placeLabels.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AtlasGlobe', () => {
  it('FE-ATLAS2-RENDER-200: renders the canvas as an image named Atlas with a hidden label layer', () => {
    const { container, getByRole } = render(<AtlasGlobe {...baseProps({ className: 'globe-host' })} />);
    const canvas = getByRole('img', { name: 'Atlas' });
    expect(canvas.tagName).toBe('CANVAS');
    expect(container.firstElementChild).toHaveClass('globe-host');
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });

  it('FE-ATLAS2-RENDER-201: creates one engine on the canvas with the theme for the mode', () => {
    const { getByRole } = render(<AtlasGlobe {...baseProps({ dark: false })} />);
    expect(h.state.engines).toHaveLength(1);
    expect(engine().opts.canvas).toBe(getByRole('img', { name: 'Atlas' }));
    expect(engine().opts.theme.dark).toBe(false);
  });

  it('FE-ATLAS2-RENDER-202: exposes the engine through the ref and drops it on unmount', () => {
    const ref = createRef<AtlasGlobeHandle>();
    const { unmount } = render(<AtlasGlobe ref={ref} {...baseProps()} />);
    const e = engine();
    expect(ref.current?.engine).toBe(e);
    unmount();
    expect(e.disposed).toBe(true);
  });

  it('FE-ATLAS2-RENDER-203: reports an engine that cannot start to onError and keeps no engine', () => {
    const onError = vi.fn();
    const err = new Error('WebGL2 unavailable');
    h.state.failNext = err;
    const ref = createRef<AtlasGlobeHandle>();
    const { unmount } = render(<AtlasGlobe ref={ref} {...baseProps({ onError })} />);
    expect(onError).toHaveBeenCalledWith(err);
    expect(ref.current?.engine).toBeNull();
    expect(() => unmount()).not.toThrow();
  });

  it('FE-ATLAS2-RENDER-204: an engine failure without onError is swallowed quietly', () => {
    h.state.failNext = new Error('nope');
    expect(() => render(<AtlasGlobe {...baseProps()} />)).not.toThrow();
    expect(h.state.engines).toHaveLength(0);
  });

  it('FE-ATLAS2-RENDER-205: fetches through the latest fetchJson prop', async () => {
    const first = vi.fn(async (_path: string) => 'first');
    const second = vi.fn(async (_path: string) => 'second');
    const { rerender } = render(<AtlasGlobe {...baseProps({ fetchJson: first })} />);
    rerender(<AtlasGlobe {...baseProps({ fetchJson: second })} />);
    await expect(engine().opts.fetchJson('manifest')).resolves.toBe('second');
    expect(second).toHaveBeenCalledWith('manifest');
    expect(first).not.toHaveBeenCalled();
  });

  it('FE-ATLAS2-RENDER-206: forwards hover, select and error to the current callbacks', () => {
    const onHover = vi.fn();
    const onSelect = vi.fn();
    const onError = vi.fn();
    render(<AtlasGlobe {...baseProps({ onHover, onSelect, onError })} />);
    const hit: GlobeHit = { kind: 'country', index: 4, a2: 'DE' };
    const opts = engine().opts;
    opts.onHover?.(hit, 1, 2);
    opts.onSelect?.(null, 3, 4);
    opts.onError?.('boom');
    expect(onHover).toHaveBeenCalledWith(hit, 1, 2);
    expect(onSelect).toHaveBeenCalledWith(null, 3, 4);
    expect(onError).toHaveBeenCalledWith('boom');
  });

  it('FE-ATLAS2-RENDER-207: callbacks without handlers do nothing', () => {
    render(<AtlasGlobe {...baseProps()} />);
    const opts = engine().opts;
    expect(() => {
      opts.onHover?.(null, 0, 0);
      opts.onSelect?.(null, 0, 0);
      opts.onError?.(new Error('x'));
      opts.onFrame?.(asEngine(engine()));
    }).not.toThrow();
  });

  it('FE-ATLAS2-RENDER-208: when the engine is ready it reports the manifest and paints', () => {
    const paint = vi.fn();
    const onReady = vi.fn();
    render(<AtlasGlobe {...baseProps({ paint, onReady })} />);
    const e = engine();
    e.manifest = MANIFEST;
    act(() => e.opts.onReady?.());
    expect(onReady).toHaveBeenCalledWith(MANIFEST);
    // Once from onReady, once from the paint effect now that the globe is ready.
    expect(paint).toHaveBeenCalledTimes(2);
    expect(paint).toHaveBeenCalledWith(e);
    expect(e.kicks).toBe(1);
  });

  it('FE-ATLAS2-RENDER-209: a ready engine without a manifest still paints but reports nothing', () => {
    const paint = vi.fn();
    const onReady = vi.fn();
    render(<AtlasGlobe {...baseProps({ paint, onReady })} />);
    act(() => engine().opts.onReady?.());
    expect(onReady).not.toHaveBeenCalled();
    expect(paint).toHaveBeenCalled();
  });

  it('FE-ATLAS2-RENDER-210: does not paint before the engine is ready, nor without a paint key', () => {
    const paint = vi.fn();
    const { rerender } = render(<AtlasGlobe {...baseProps({ paint, paintKey: undefined })} />);
    expect(paint).not.toHaveBeenCalled();
    act(() => engine().opts.onReady?.());
    // onReady paints; the effect stays quiet while paintKey is undefined.
    expect(paint).toHaveBeenCalledTimes(1);
    expect(engine().kicks).toBe(0);
    rerender(<AtlasGlobe {...baseProps({ paint, paintKey: 'k1' })} />);
    expect(paint).toHaveBeenCalledTimes(2);
    expect(engine().kicks).toBe(1);
  });

  it('FE-ATLAS2-RENDER-211: repaints and kicks the engine when the paint key changes', () => {
    const paint = vi.fn();
    const { rerender } = render(<AtlasGlobe {...baseProps({ paint, paintKey: 1 })} />);
    act(() => engine().opts.onReady?.());
    const before = paint.mock.calls.length;
    rerender(<AtlasGlobe {...baseProps({ paint, paintKey: 2 })} />);
    expect(paint.mock.calls.length).toBe(before + 1);
    rerender(<AtlasGlobe {...baseProps({ paint, paintKey: 2 })} />);
    expect(paint.mock.calls.length).toBe(before + 1);
  });

  it('FE-ATLAS2-RENDER-212: a loaded region repaints through the latest paint prop', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<AtlasGlobe {...baseProps({ paint: first })} />);
    rerender(<AtlasGlobe {...baseProps({ paint: second })} />);
    engine().onRegionLoaded?.('DE');
    expect(second).toHaveBeenCalledWith(engine());
    expect(first).not.toHaveBeenCalled();
  });

  it('FE-ATLAS2-RENDER-213: switching dark mode hands the engine the other theme', () => {
    const { rerender } = render(<AtlasGlobe {...baseProps({ dark: true })} />);
    rerender(<AtlasGlobe {...baseProps({ dark: false })} />);
    const themes = engine().themes.map((t) => t.dark);
    expect(themes[themes.length - 1]).toBe(false);
    expect(themes[0]).toBe(true);
  });

  it('FE-ATLAS2-RENDER-214: passes the bottom inset on, zero when none is given', () => {
    const { rerender } = render(<AtlasGlobe {...baseProps()} />);
    expect(engine().insets).toEqual([0]);
    rerender(<AtlasGlobe {...baseProps({ insetBottom: 120 })} />);
    expect(engine().insets).toEqual([0, 120]);
  });

  it('FE-ATLAS2-RENDER-215: every frame places the labels with the current label props and reports it', () => {
    const onFrame = vi.fn();
    const labelFor = (a2: string) => `Land ${a2}`;
    const labelRegionsOf = (a2: string) => a2 === 'DE';
    const { container } = render(<AtlasGlobe {...baseProps({ onFrame, labelFor, labelRegionsOf })} />);
    const e = asEngine(engine());
    engine().opts.onFrame?.(e);
    engine().opts.onFrame?.(e);
    expect(h.placeLabels).toHaveBeenCalledTimes(2);
    const [host, pool, eng, lf, lr] = h.placeLabels.mock.calls[0];
    expect(host).toBe(container.querySelector('[aria-hidden="true"]'));
    expect(Array.isArray(pool)).toBe(true);
    // The pool is kept across frames, so labels are reused rather than rebuilt.
    expect(h.placeLabels.mock.calls[1][1]).toBe(pool);
    expect(eng).toBe(e);
    expect(lf).toBe(labelFor);
    expect(lr).toBe(labelRegionsOf);
    expect(onFrame).toHaveBeenCalledWith(e);
  });

  it('FE-ATLAS2-RENDER-216: a frame after unmount skips the labels', () => {
    const { unmount } = render(<AtlasGlobe {...baseProps()} />);
    const e = engine();
    unmount();
    e.opts.onFrame?.(asEngine(e));
    expect(h.placeLabels).not.toHaveBeenCalled();
  });
});
