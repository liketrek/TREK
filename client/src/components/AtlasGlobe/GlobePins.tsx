import { Star } from 'lucide-react';
import { forwardRef, useImperativeHandle, useRef } from 'react';
import type { GlobeEngine } from './GlobeEngine';

export interface GlobePin {
  key: string;
  lon: number;
  lat: number;
  title: string;
  /** A wish that was reached (ticked off by hand or by a recording). */
  reached?: boolean;
  onClick?: () => void;
}

export interface GlobePinsHandle {
  layout: (engine: GlobeEngine) => void;
}

/**
 * Places pinned on the globe, the bucket list's wishes with coordinates. Small
 * star buttons moved per frame with transform; hidden behind the horizon.
 */
const GlobePins = forwardRef<GlobePinsHandle, { pins: GlobePin[] }>(function GlobePins({ pins }, ref) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  useImperativeHandle(
    ref,
    () => ({
      layout(engine: GlobeEngine) {
        const { width, height } = engine.vp;
        pins.forEach((p, i) => {
          const el = refs.current[i];
          if (!el) return;
          const s = engine.project(p.lon, p.lat);
          const show = s.visible > 0.02 && s.x > -20 && s.x < width + 20 && s.y > -20 && s.y < height + 20;
          el.style.transform = `translate3d(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
          el.style.opacity = show ? String(Math.min(1, s.visible * 6)) : '0';
          el.style.pointerEvents = show ? 'auto' : 'none';
        });
      },
    }),
    [pins]
  );
  return (
    <>
      {pins.map((p, i) => (
        <button
          key={p.key}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          onClick={p.onClick}
          title={p.title}
          aria-label={p.title}
          // No press transition: the global one animates transform, and a pin moved
          // every frame would trail the globe and spring back to its place.
          data-no-press
          className="ag-pin absolute start-0 top-0"
          data-reached={p.reached ? '1' : '0'}
        >
          <Star size={11} strokeWidth={2.4} />
        </button>
      ))}
    </>
  );
});

export default GlobePins;
