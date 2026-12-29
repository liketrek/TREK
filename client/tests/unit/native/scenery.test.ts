import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// What one screen learned about the device holds for the next, so every test loads the module anew.
let startScenery: typeof import('../../../native-shell/scenery').startScenery;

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
let clock = 0;

/** Runs queued animation frames at the given interval; returns how many ran. */
function runFrames(interval: number, limit: number): number {
  let ran = 0;
  let next = frames.shift();
  while (next && ran < limit) {
    clock += interval;
    next(clock);
    ran += 1;
    next = frames.shift();
  }
  if (next) frames.unshift(next);
  return ran;
}

describe('scenery frame budget (#3364)', () => {
  beforeEach(async () => {
    vi.resetModules();
    ({ startScenery } = await import('../../../native-shell/scenery'));
    frames = [];
    clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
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

  let scenery: ReturnType<typeof startScenery> = null;

  function start() {
    const box = document.createElement('div');
    document.body.append(box);
    scenery = startScenery(box, { frame: 320 });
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

    runFrames(40, 40);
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

  it('stops within two seconds on a device that draws two frames a second', () => {
    const canvas = start();

    runFrames(500, 1000);
    expect(frames).toHaveLength(0);
    expect(clock).toBeLessThanOrEqual(2000);
    // A smaller picture would not have saved it, so the one that stays is the sharp one.
    expect(canvas.width).toBe(390);
  });

  it('counts the time slow frames take, not how many quick ones the first moment queued', () => {
    start();

    runFrames(16, 3);
    runFrames(500, 1000);
    expect(frames).toHaveLength(0);
    expect(clock).toBeLessThanOrEqual(2100);
  });

  it.each([760, 1000])('stops after a few frames on a device that needs %i ms for each', (interval) => {
    start();

    expect(runFrames(interval, 1000)).toBeLessThanOrEqual(5);
    expect(frames).toHaveLength(0);
  });

  it('still stops on a slow device after a long first frame or a trip to another app', () => {
    start();

    runFrames(1500, 2);
    clock += 10_000;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(runFrames(500, 1000)).toBeLessThanOrEqual(5);
    expect(frames).toHaveLength(0);
  });

  it('does not count the time in another app against a device that keeps up', () => {
    const canvas = start();
    const fullWidth = canvas.width;

    for (let i = 0; i < 4; i += 1) {
      runFrames(16, 5);
      clock += 10_000;
      document.dispatchEvent(new Event('visibilitychange'));
    }
    expect(runFrames(16, 1000)).toBe(1000);
    expect(canvas.width).toBe(fullWidth);
  });

  it('lets one long pause pass on a device that keeps up', () => {
    const canvas = start();
    const fullWidth = canvas.width;

    runFrames(16, 5);
    runFrames(600, 1);
    expect(runFrames(16, 1000)).toBe(1000);
    expect(canvas.width).toBe(fullWidth);
  });

  it('draws the next screen once on a device that already proved too slow', () => {
    start();
    runFrames(500, 1000);

    start();
    expect(runFrames(500, 1000)).toBe(1);
    expect(frames).toHaveLength(0);
  });

  it('moves the camera of a still picture in one frame', () => {
    start();
    runFrames(500, 1000);

    scenery?.flyTo([0, 200]);
    expect(runFrames(500, 1000)).toBe(1);
  });

  it('redraws a still picture once after its box has stopped changing size', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let resized: () => void = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe() {}
        disconnect() {}
      }
    );
    start();
    runFrames(500, 1000);

    // Observing reports the size the picture already has.
    resized();
    vi.runAllTimers();
    expect(frames).toHaveLength(0);

    const box = document.querySelector('div');
    if (!box) throw new Error('no box');
    for (let height = 310; height >= 200; height -= 10) {
      Object.defineProperty(box, 'clientHeight', { configurable: true, value: height });
      resized();
    }
    expect(frames).toHaveLength(0);
    vi.runAllTimers();
    expect(runFrames(500, 1000)).toBe(1);
    vi.useRealTimers();
  });
});
