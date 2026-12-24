// FE-ATLAS2-RENDER-400 to FE-ATLAS2-RENDER-406: wishes pinned on the globe, placed per frame and hidden
// behind the horizon or off screen.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createRef, type RefObject } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { cssNorm } from '../../../tests/helpers/css';
import type { GlobeEngine } from './GlobeEngine';
import GlobePins, { type GlobePin, type GlobePinsHandle } from './GlobePins';
import type { ScreenPoint } from './globeMath';

/** An engine whose projection answers from a table keyed by "lon,lat". */
function fakeEngine(points: Record<string, ScreenPoint>, width = 800, height = 600) {
  const project = vi.fn((lon: number, lat: number): ScreenPoint => {
    const p = points[`${lon},${lat}`];
    if (!p) throw new Error(`unexpected point ${lon},${lat}`);
    return p;
  });
  const engine = { vp: { width, height, baseRadius: 1, globeY: 0, flatY: 0 }, project } as unknown as GlobeEngine;
  return { engine, project };
}

function handle(ref: RefObject<GlobePinsHandle | null>): GlobePinsHandle {
  if (!ref.current) throw new Error('GlobePins handle missing');
  return ref.current;
}

const PARIS: GlobePin = { key: 'paris', lon: 2, lat: 49, title: 'Paris' };
const KYOTO: GlobePin = { key: 'kyoto', lon: 136, lat: 35, title: 'Kyoto', reached: true };

describe('GlobePins', () => {
  it('FE-ATLAS2-RENDER-400: renders one labelled star button per pin, marking reached wishes', () => {
    render(<GlobePins pins={[PARIS, KYOTO]} />);
    const paris = screen.getByRole('button', { name: 'Paris' });
    const kyoto = screen.getByRole('button', { name: 'Kyoto' });
    expect(paris).toHaveAttribute('title', 'Paris');
    expect(paris).toHaveAttribute('data-reached', '0');
    expect(kyoto).toHaveAttribute('data-reached', '1');
    expect(paris).toHaveAttribute('data-no-press');
    expect(paris.querySelector('svg')).not.toBeNull();
  });

  it('FE-ATLAS2-RENDER-401: clicking a pin runs its action', () => {
    const onClick = vi.fn();
    render(<GlobePins pins={[{ ...PARIS, onClick }]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Paris' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('FE-ATLAS2-RENDER-402: moves a visible pin to its screen point and makes it clickable', () => {
    const ref = createRef<GlobePinsHandle>();
    render(<GlobePins ref={ref} pins={[PARIS]} />);
    const { engine, project } = fakeEngine({ '2,49': { x: 120.04, y: 80.36, visible: 0.5, shade: 1 } });
    act(() => handle(ref).layout(engine));
    expect(project).toHaveBeenCalledWith(2, 49);
    const pin = screen.getByRole('button', { name: 'Paris' });
    expect(cssNorm(pin.style.transform)).toBe(cssNorm('translate3d(120.0px, 80.4px, 0) translate(-50%, -50%)'));
    expect(pin.style.opacity).toBe('1');
    expect(pin.style.pointerEvents).toBe('auto');
  });

  it('FE-ATLAS2-RENDER-403: fades a pin in as it comes over the horizon', () => {
    const ref = createRef<GlobePinsHandle>();
    render(<GlobePins ref={ref} pins={[PARIS]} />);
    const { engine } = fakeEngine({ '2,49': { x: 10, y: 10, visible: 0.1, shade: 0.2 } });
    act(() => handle(ref).layout(engine));
    const pin = screen.getByRole('button', { name: 'Paris' });
    expect(Number(pin.style.opacity)).toBeCloseTo(0.6);
    expect(pin.style.pointerEvents).toBe('auto');
  });

  it('FE-ATLAS2-RENDER-404: hides a pin behind the globe', () => {
    const ref = createRef<GlobePinsHandle>();
    render(<GlobePins ref={ref} pins={[PARIS]} />);
    const { engine } = fakeEngine({ '2,49': { x: 100, y: 100, visible: 0.01, shade: 0 } });
    act(() => handle(ref).layout(engine));
    const pin = screen.getByRole('button', { name: 'Paris' });
    expect(pin.style.opacity).toBe('0');
    expect(pin.style.pointerEvents).toBe('none');
  });

  it('FE-ATLAS2-RENDER-405: hides pins more than 20 px off any edge of the screen', () => {
    const ref = createRef<GlobePinsHandle>();
    const pins: GlobePin[] = [
      { key: 'l', lon: 1, lat: 0, title: 'Left' },
      { key: 'r', lon: 2, lat: 0, title: 'Right' },
      { key: 't', lon: 3, lat: 0, title: 'Top' },
      { key: 'b', lon: 4, lat: 0, title: 'Bottom' },
      { key: 'edge', lon: 5, lat: 0, title: 'Edge' },
    ];
    render(<GlobePins ref={ref} pins={pins} />);
    const { engine } = fakeEngine(
      {
        '1,0': { x: -21, y: 100, visible: 1, shade: 1 },
        '2,0': { x: 821, y: 100, visible: 1, shade: 1 },
        '3,0': { x: 100, y: -21, visible: 1, shade: 1 },
        '4,0': { x: 100, y: 621, visible: 1, shade: 1 },
        '5,0': { x: -19, y: 619, visible: 1, shade: 1 },
      },
      800,
      600
    );
    act(() => handle(ref).layout(engine));
    for (const title of ['Left', 'Right', 'Top', 'Bottom']) {
      expect(screen.getByRole('button', { name: title }).style.opacity).toBe('0');
    }
    expect(screen.getByRole('button', { name: 'Edge' }).style.opacity).toBe('1');
  });

  it('FE-ATLAS2-RENDER-406: after the pin list changes, layout places the new pins', () => {
    const ref = createRef<GlobePinsHandle>();
    const { rerender } = render(<GlobePins ref={ref} pins={[PARIS]} />);
    rerender(<GlobePins ref={ref} pins={[KYOTO]} />);
    expect(screen.queryByRole('button', { name: 'Paris' })).toBeNull();
    const { engine, project } = fakeEngine({ '136,35': { x: 5, y: 5, visible: 1, shade: 1 } });
    act(() => handle(ref).layout(engine));
    expect(project).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Kyoto' }).style.pointerEvents).toBe('auto');
  });
});
