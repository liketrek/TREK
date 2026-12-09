import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startScenery } from '../../../native-shell/scenery';

// A WebGL context that accepts every call, enough for the scenery to start its loop.
function fakeGl(): WebGLRenderingContext {
  const gl: Record<string, unknown> = {
    VERTEX_SHADER: 1,
    FRAGMENT_SHADER: 2,
    ARRAY_BUFFER: 3,
    STATIC_DRAW: 4,
    FLOAT: 5,
  };
  return new Proxy(gl, {
    get: (target, key: string) =>
      key in target ? target[key] : key === 'getProgramParameter' ? () => true : () => ({}),
  }) as unknown as WebGLRenderingContext;
}

let frames: FrameRequestCallback[] = [];

/** Runs queued animation frames at the given interval; returns how many ran. */
function runFrames(interval: number, limit: number): number {
  let now = performance.now();
  let ran = 0;
  let next = frames.shift();
  while (next && ran < limit) {
    now += interval;
    next(now);
    ran += 1;
    next = frames.shift();
  }
  if (next) frames.unshift(next);
  return ran;
}

describe('scenery frame budget (#3364)', () => {
  beforeEach(() => {
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => fakeGl() as unknown as RenderingContext
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  function start() {
    const box = document.createElement('div');
    document.body.append(box);
    startScenery(box, { frame: 320 });
    const canvas = box.querySelector('canvas');
    if (!canvas) throw new Error('no canvas');
    return canvas;
  }

  it('stops animating on a device that stays slow at the lower resolution', () => {
    const canvas = start();
    const fullWidth = canvas.width;

    expect(runFrames(40, 1000)).toBeLessThan(1000);
    expect(frames).toHaveLength(0);
    expect(canvas.width).toBeLessThan(fullWidth);
  });

  it('keeps animating at the lower resolution when that is fast enough', () => {
    const canvas = start();
    const fullWidth = canvas.width;

    runFrames(40, 91);
    expect(runFrames(16, 1000)).toBe(1000);
    expect(frames).toHaveLength(1);
    expect(canvas.width).toBeLessThan(fullWidth);
  });

  it('keeps the full picture moving on a device that keeps up', () => {
    const canvas = start();
    const fullWidth = canvas.width;

    expect(runFrames(16, 1000)).toBe(1000);
    expect(frames).toHaveLength(1);
    expect(canvas.width).toBe(fullWidth);
  });
});
