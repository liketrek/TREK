// FE-ATLAS2-VIEWA-080 to FE-ATLAS2-VIEWA-089: the badge unlock moment over the globe.
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildViewBadge, buildViewState } from '../../../tests/helpers/atlasViewState';
import AtlasBadgeUnlock from './AtlasBadgeUnlock';

const KEY = 'trek_atlas_badges_seen_7';

interface FakeAnimation {
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
  onfinish: (() => void) | null;
  cancel: ReturnType<typeof vi.fn>;
}

let animations: FakeAnimation[];
let vibrate: ReturnType<typeof vi.fn>;
const originalMatchMedia = window.matchMedia;
const originalAnimate = HTMLElement.prototype.animate;

beforeEach(() => {
  animations = [];
  HTMLElement.prototype.animate = function animate(keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    const anim: FakeAnimation = { keyframes, options, onfinish: null, cancel: vi.fn() };
    animations.push(anim);
    return anim as unknown as Animation;
  } as unknown as HTMLElement['animate'];
  vibrate = vi.fn();
  Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true, writable: true });
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
  HTMLElement.prototype.animate = originalAnimate;
  vi.useRealTimers();
});

function lastFrame(anim: FakeAnimation | undefined): Keyframe | undefined {
  return anim ? anim.keyframes[anim.keyframes.length - 1] : undefined;
}

function seen(): string[] | null {
  const raw = localStorage.getItem(KEY);
  return raw ? (JSON.parse(raw) as string[]) : null;
}

const EARNED = buildViewBadge({ id: 'countries-5', earned: true, current: 5, target: 5 });
const OPEN = buildViewBadge({ id: 'countries-10', earned: false, current: 5, target: 10 });
const REGION = buildViewBadge({
  id: 'region-fr',
  motif: 'region',
  category: 'regions',
  titleKey: 'atlas.badge.region.title',
  params: { country: 'FR' },
  earned: true,
  current: 13,
  target: 13,
});

describe('AtlasBadgeUnlock', () => {
  it('FE-ATLAS2-VIEWA-080: the first visit only remembers what is earned and celebrates nothing', () => {
    const s = buildViewState({ badges: [EARNED, OPEN] });
    const { container } = render(<AtlasBadgeUnlock s={s} />);
    expect(container).toBeEmptyDOMElement();
    expect(seen()).toEqual(['countries-5']);
    expect(animations).toHaveLength(0);
  });

  it('FE-ATLAS2-VIEWA-081: nothing happens before the data and the globe are there, or without a user', () => {
    const { container, rerender } = render(<AtlasBadgeUnlock s={buildViewState({ badges: [EARNED], data: null })} />);
    expect(seen()).toBeNull();
    rerender(<AtlasBadgeUnlock s={buildViewState({ badges: [EARNED], manifest: null })} />);
    expect(seen()).toBeNull();
    rerender(<AtlasBadgeUnlock s={buildViewState({ badges: [EARNED], me: null })} />);
    expect(seen()).toBeNull();
    expect(container).toBeEmptyDOMElement();
  });

  it('FE-ATLAS2-VIEWA-082: a badge reached since the last visit rises, names itself and flies to the badges button', () => {
    localStorage.setItem(KEY, JSON.stringify([]));
    const target = document.createElement('button');
    target.setAttribute('data-atlas-badges-btn', '');
    target.getBoundingClientRect = () => ({ left: 100, top: 10, width: 20, height: 20 }) as DOMRect;
    document.body.appendChild(target);
    const s = buildViewState({ badges: [EARNED, OPEN] });
    render(<AtlasBadgeUnlock s={s} />);
    expect(screen.getByText('atlas.globe.newBadge')).toBeInTheDocument();
    expect(screen.getByText('atlas.badge.countries.title')).toBeInTheDocument();
    expect(animations).toHaveLength(1);
    const last = lastFrame(animations[0]);
    expect(last?.transform).toContain('translate(110px, 20px)');
    expect(animations[0]?.options.duration).toBe(3400);
    expect(vibrate).toHaveBeenCalledWith(18);
    act(() => animations[0]?.onfinish?.());
    expect(screen.queryByText('atlas.globe.newBadge')).not.toBeInTheDocument();
    expect(seen()).toEqual(['countries-5']);
    target.remove();
  });

  it('FE-ATLAS2-VIEWA-083: without a badges button the medal flies upwards', () => {
    localStorage.setItem(KEY, JSON.stringify([]));
    render(<AtlasBadgeUnlock s={buildViewState({ badges: [EARNED] })} />);
    expect(lastFrame(animations[0])?.transform).toContain('translate(0px, -200px)');
  });

  it('FE-ATLAS2-VIEWA-084: several new badges come one after the other, each remembered', () => {
    localStorage.setItem(KEY, JSON.stringify(['old']));
    const s = buildViewState({ badges: [EARNED, REGION] });
    render(<AtlasBadgeUnlock s={s} />);
    expect(screen.getByText('atlas.badge.countries.title')).toBeInTheDocument();
    act(() => animations[0]?.onfinish?.());
    // The region badge names its country by its name.
    expect(screen.getByText('atlas.badge.region.title(country=France)')).toBeInTheDocument();
    expect(animations).toHaveLength(2);
    act(() => animations[1]?.onfinish?.());
    expect(seen()).toEqual(['old', 'countries-5', 'region-fr']);
    expect(screen.queryByText('atlas.globe.newBadge')).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWA-085: a badge already seen is not celebrated again, and one queued is not queued twice', () => {
    localStorage.setItem(KEY, JSON.stringify(['countries-5']));
    const { rerender, container } = render(<AtlasBadgeUnlock s={buildViewState({ badges: [EARNED] })} />);
    expect(container).toBeEmptyDOMElement();
    localStorage.setItem(KEY, JSON.stringify([]));
    const s = buildViewState({ badges: [EARNED] });
    rerender(<AtlasBadgeUnlock s={s} />);
    rerender(<AtlasBadgeUnlock s={{ ...s, badges: [...s.badges] }} />);
    expect(screen.getAllByText('atlas.globe.newBadge')).toHaveLength(1);
    act(() => animations[animations.length - 1]?.onfinish?.());
    expect(container).toBeEmptyDOMElement();
  });

  it('FE-ATLAS2-VIEWA-086: with reduced motion the medal stays and leaves after a pause, without animating', () => {
    vi.useFakeTimers();
    localStorage.setItem(KEY, JSON.stringify([]));
    window.matchMedia = vi.fn((query: string) => ({
      matches: query.includes('reduce'),
      media: query,
    })) as unknown as typeof window.matchMedia;
    render(<AtlasBadgeUnlock s={buildViewState({ badges: [EARNED] })} />);
    expect(screen.getByText('atlas.globe.newBadge')).toBeInTheDocument();
    expect(animations).toHaveLength(0);
    act(() => {
      vi.advanceTimersByTime(2199);
    });
    expect(screen.getByText('atlas.globe.newBadge')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByText('atlas.globe.newBadge')).not.toBeInTheDocument();
    expect(seen()).toEqual(['countries-5']);
  });

  it('FE-ATLAS2-VIEWA-087: leaving mid-flight cancels the animation', () => {
    localStorage.setItem(KEY, JSON.stringify([]));
    const { unmount } = render(<AtlasBadgeUnlock s={buildViewState({ badges: [EARNED] })} />);
    unmount();
    expect(animations[0]?.cancel).toHaveBeenCalled();
  });

  it('FE-ATLAS2-VIEWA-088: blocked storage counts as a first visit and nothing breaks', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      const { container } = render(<AtlasBadgeUnlock s={buildViewState({ badges: [EARNED] })} />);
      expect(container).toBeEmptyDOMElement();
      expect(setItem).toHaveBeenCalledWith(KEY, JSON.stringify(['countries-5']));
    } finally {
      getItem.mockRestore();
      setItem.mockRestore();
    }
  });

  it('FE-ATLAS2-VIEWA-089: a country param without a known name keeps its code', () => {
    localStorage.setItem(KEY, JSON.stringify([]));
    const b = buildViewBadge({ id: 'x', earned: true, params: { country: 'XX', n: 3 } });
    render(<AtlasBadgeUnlock s={buildViewState({ badges: [b] })} />);
    expect(screen.getByText('atlas.badge.countries.title(country=XX,n=3)')).toBeInTheDocument();
  });
});
