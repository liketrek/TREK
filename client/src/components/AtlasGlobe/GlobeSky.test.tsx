// FE-ATLAS2-RENDER-300 to FE-ATLAS2-RENDER-312: the sky around the globe, the moon in its phase and the
// shooting stars, on their own timer and on demand.
import { act, render } from '@testing-library/react';
import { createRef, type RefObject } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cssNorm } from '../../../tests/helpers/css';
import type { GlobeEngine } from './GlobeEngine';
import GlobeSky, { type GlobeSkyHandle } from './GlobeSky';
import { smoothstep } from './globeMath';

const SYNODIC_MS = 29.530588853 * 86400000;
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);

/** A moment at this share of a lunation after a known new moon. */
function atPhase(phase: number): Date {
  return new Date(NEW_MOON + 300 * SYNODIC_MS + phase * SYNODIC_MS);
}

interface AnimateCall {
  el: HTMLElement;
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
  animation: { onfinish: (() => void) | null };
}

let animations: AnimateCall[];
let visibility: DocumentVisibilityState;

function fakeEngine(over: { t?: number; scale?: number; width?: number; height?: number } = {}): GlobeEngine {
  return {
    frame: { t: over.t ?? 0, k: 1, scale: over.scale ?? 100, originX: 400, originY: 300, centerLon: 0, centerLat: 0 },
    vp: { width: over.width ?? 800, height: over.height ?? 600, baseRadius: 1, globeY: 0, flatY: 0 },
  } as unknown as GlobeEngine;
}

function mount(dark: boolean) {
  const ref = createRef<GlobeSkyHandle>();
  const utils = render(<GlobeSky ref={ref} dark={dark} />);
  const starHost = utils.container.children[0] as HTMLDivElement;
  const moon = utils.container.children[1] as HTMLDivElement;
  Object.defineProperty(starHost, 'clientWidth', { configurable: true, value: 1000 });
  Object.defineProperty(starHost, 'clientHeight', { configurable: true, value: 400 });
  return { ...utils, ref, starHost, moon };
}

function handle(ref: RefObject<GlobeSkyHandle | null>): GlobeSkyHandle {
  if (!ref.current) throw new Error('GlobeSky handle missing');
  return ref.current;
}

beforeEach(() => {
  vi.useFakeTimers({ now: atPhase(0.2) });
  vi.spyOn(Math, 'random').mockReturnValue(0);
  animations = [];
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  Object.defineProperty(HTMLElement.prototype, 'animate', {
    configurable: true,
    writable: true,
    value: function animate(this: HTMLElement, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
      const animation = { onfinish: null as (() => void) | null };
      animations.push({ el: this, keyframes, options, animation });
      return animation;
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'visibilityState');
  Reflect.deleteProperty(HTMLElement.prototype, 'animate');
});

describe('GlobeSky moon', () => {
  it('FE-ATLAS2-RENDER-300: draws a waxing crescent as a thin lit sliver', () => {
    const { container } = mount(true);
    const path = container.querySelector('path');
    expect(path?.getAttribute('d')).toBe('M 14 1 A 13 13 0 0 0 14 27 A 4.02 13 0 0 0 14 1 Z');
  });

  it('FE-ATLAS2-RENDER-301: mirrors the shadow for a waning crescent', () => {
    vi.setSystemTime(atPhase(0.8));
    const { container } = mount(true);
    expect(container.querySelector('path')?.getAttribute('d')).toBe(
      'M 14 1 A 13 13 0 0 1 14 27 A 4.02 13 0 0 1 14 1 Z'
    );
  });

  it('FE-ATLAS2-RENDER-302: bulges the shadow ellipse the other way for a gibbous moon', () => {
    vi.setSystemTime(atPhase(0.4));
    const { container } = mount(true);
    expect(container.querySelector('path')?.getAttribute('d')).toBe(
      'M 14 1 A 13 13 0 0 0 14 27 A 10.52 13 0 0 1 14 1 Z'
    );
  });

  it('FE-ATLAS2-RENDER-303: hides the moon in light mode', () => {
    const { ref, moon } = mount(false);
    act(() => handle(ref).layout(fakeEngine()));
    expect(moon.style.opacity).toBe('0');
    expect(moon.style.transform).toBe('');
  });

  it('FE-ATLAS2-RENDER-304: places the moon up and to the side of the globe, fully shown on the globe', () => {
    const { ref, moon } = mount(true);
    act(() => handle(ref).layout(fakeEngine({ t: 0, scale: 100, width: 800, height: 600 })));
    const d = Math.max(175, 600 * 0.42);
    const x = 400 + Math.cos(-0.65) * d * 1.25;
    const y = 300 + Math.sin(-0.65) * d * 0.62;
    expect(cssNorm(moon.style.transform)).toBe(
      cssNorm(`translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`)
    );
    expect(moon.style.opacity).toBe('0.95');
  });

  it('FE-ATLAS2-RENDER-305: keeps a zoomed-in globe clear of the moon and fades it as the map unrolls', () => {
    const { ref, moon } = mount(true);
    act(() => handle(ref).layout(fakeEngine({ t: 0.3, scale: 400 })));
    const d = 400 * 1.75;
    const x = 400 + Math.cos(-0.65) * d * 1.25;
    expect(moon.style.transform.startsWith(`translate3d(${x.toFixed(1)}px,`)).toBe(true);
    expect(Number(moon.style.opacity)).toBeCloseTo((1 - smoothstep(0.05, 0.6, 0.3)) * 0.95);
    act(() => handle(ref).layout(fakeEngine({ t: 1 })));
    expect(moon.style.opacity).toBe('0');
  });
});

describe('GlobeSky shooting stars', () => {
  it('FE-ATLAS2-RENDER-306: a shooting star crosses the upper right of the sky and removes itself', () => {
    const { ref, starHost } = mount(true);
    act(() => handle(ref).shootingStar());
    const star = starHost.querySelector('.ag-shooting-star') as HTMLElement;
    expect(star).not.toBeNull();
    expect(star.style.left.endsWith('px')).toBe(true);
    expect(parseFloat(star.style.left)).toBeCloseTo(550);
    expect(parseFloat(star.style.top)).toBeCloseTo(20);
    expect(animations).toHaveLength(1);
    expect(animations[0].el).toBe(star);
    expect(animations[0].options.duration).toBe(1100);
    expect(animations[0].keyframes).toHaveLength(3);
    animations[0].animation.onfinish?.();
    expect(starHost.querySelector('.ag-shooting-star')).toBeNull();
  });

  it('FE-ATLAS2-RENDER-307: there are no shooting stars in light mode', () => {
    const { ref, starHost } = mount(false);
    act(() => handle(ref).shootingStar());
    expect(starHost.children).toHaveLength(0);
    expect(animations).toHaveLength(0);
  });

  it('FE-ATLAS2-RENDER-308: respects reduced motion', () => {
    // Once only: window.matchMedia is the setup's shared mock, and a lasting return value would
    // outlive this test (restoreAllMocks does not undo it) and silence every later star.
    vi.mocked(window.matchMedia).mockReturnValueOnce({ matches: true } as unknown as MediaQueryList);
    const { ref, starHost } = mount(true);
    act(() => handle(ref).shootingStar());
    expect(starHost.children).toHaveLength(0);
  });

  /** Catches the sky's own schedule, so a test runs each planned star by hand. */
  function scheduled(): Array<{ run: () => void; ms: number }> {
    const plans: Array<{ run: () => void; ms: number }> = [];
    vi.spyOn(window, 'setTimeout').mockImplementation(((run: () => void, ms?: number) => {
      plans.push({ run, ms: ms ?? 0 });
      return plans.length;
    }) as unknown as typeof window.setTimeout);
    return plans;
  }

  it('FE-ATLAS2-RENDER-309: sends a star of its own now and then while the page is in view', () => {
    const plans = scheduled();
    const { starHost } = mount(true);
    expect(plans).toHaveLength(1);
    // Math.random is 0 here: the shortest wait, forty seconds.
    expect(plans[0].ms).toBe(40_000);
    expect(starHost.children).toHaveLength(0);
    act(() => plans[0].run());
    expect(starHost.children).toHaveLength(1);
    // And the next one is planned right away.
    expect(plans).toHaveLength(2);
    act(() => plans[1].run());
    expect(starHost.children).toHaveLength(2);
  });

  it('FE-ATLAS2-RENDER-310: skips its own star while the page is hidden but keeps the schedule', () => {
    const plans = scheduled();
    const { starHost } = mount(true);
    visibility = 'hidden';
    act(() => plans[0].run());
    expect(starHost.children).toHaveLength(0);
    expect(plans).toHaveLength(2);
    visibility = 'visible';
    act(() => plans[1].run());
    expect(starHost.children).toHaveLength(1);
  });

  it('FE-ATLAS2-RENDER-311: schedules nothing in light mode', () => {
    mount(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('FE-ATLAS2-RENDER-312: stops its timer on unmount and when switching to light mode', () => {
    const { rerender, unmount } = mount(true);
    expect(vi.getTimerCount()).toBe(1);
    rerender(<GlobeSky dark={false} />);
    expect(vi.getTimerCount()).toBe(0);
    rerender(<GlobeSky dark />);
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
