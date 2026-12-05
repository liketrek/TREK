import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import type { GlobeEngine } from './GlobeEngine';
import { moonPhase, smoothstep } from './globeMath';

export interface GlobeSkyHandle {
  layout: (engine: GlobeEngine) => void;
  /** A shooting star across the sky, for the moment something is marked. */
  shootingStar: () => void;
}

/** How long the sky waits between two shooting stars of its own, in ms. */
const STAR_EVERY_MIN = 40_000;
const STAR_EVERY_SPREAD = 60_000;

/**
 * What hangs in the sky around the globe: the moon in its real phase, and shooting
 * stars, now and then on their own and one whenever a country is marked. The
 * moon is placed per frame without React rendering.
 */
const GlobeSky = forwardRef<GlobeSkyHandle, { dark: boolean }>(function GlobeSky({ dark }, ref) {
  const moonRef = useRef<HTMLDivElement>(null);
  const starHost = useRef<HTMLDivElement>(null);
  const phase = useMemo(() => moonPhase(new Date()), []);

  const shootingStar = useCallback(() => {
    const host = starHost.current;
    if (!host || !dark || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el = document.createElement('div');
    el.className = 'ag-shooting-star';
    el.style.left = `${host.clientWidth * (0.55 + Math.random() * 0.35)}px`;
    el.style.top = `${host.clientHeight * (0.05 + Math.random() * 0.25)}px`;
    host.appendChild(el);
    el.animate(
      [
        { transform: 'rotate(-28deg) translateX(0) scaleX(0.2)', opacity: 0 },
        { transform: 'rotate(-28deg) translateX(-90px) scaleX(1)', opacity: 1, offset: 0.25 },
        { transform: 'rotate(-28deg) translateX(-420px) scaleX(0.6)', opacity: 0 },
      ],
      { duration: 1100, easing: 'cubic-bezier(.2,.6,.3,1)' }
    ).onfinish = () => el.remove();
  }, [dark]);

  // Now and then a shooting star of its own, while the page is in view.
  useEffect(() => {
    if (!dark) return;
    let timer = 0;
    const next = () => {
      timer = window.setTimeout(
        () => {
          if (document.visibilityState === 'visible') shootingStar();
          next();
        },
        STAR_EVERY_MIN + Math.random() * STAR_EVERY_SPREAD
      );
    };
    next();
    return () => window.clearTimeout(timer);
  }, [dark, shootingStar]);

  useImperativeHandle(
    ref,
    () => ({
      layout(engine: GlobeEngine) {
        const f = engine.frame;
        const { width, height } = engine.vp;
        const fade = 1 - smoothstep(0.05, 0.6, f.t);
        if (!moonRef.current) return;
        if (!dark) {
          moonRef.current.style.opacity = '0';
          return;
        }
        const d = Math.max(f.scale * 1.75, Math.min(width, height) * 0.42);
        const x = f.originX + Math.cos(-0.65) * d * 1.25;
        const y = f.originY + Math.sin(-0.65) * d * 0.62;
        moonRef.current.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
        moonRef.current.style.opacity = String(fade * 0.95);
      },
      shootingStar,
    }),
    [dark, shootingStar]
  );

  // The lit part of the moon: the disc with an ellipse carving the shadow.
  const lit = phase.lit;
  const waxing = phase.phase < 0.5;
  const k = Math.abs(1 - 2 * lit);
  const shadowPath = `M 14 1 A 13 13 0 0 ${waxing ? 0 : 1} 14 27 A ${(13 * k).toFixed(2)} 13 0 0 ${lit > 0.5 === waxing ? 1 : 0} 14 1 Z`;

  return (
    <>
      <div ref={starHost} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden" />
      <div
        ref={moonRef}
        aria-hidden="true"
        className="pointer-events-none absolute start-0 top-0"
        style={{ filter: 'drop-shadow(0 0 14px rgb(235 235 237 / 0.35))' }}
      >
        <svg width="28" height="28" viewBox="0 0 28 28">
          <defs>
            <radialGradient id="ag-moon" cx="0.4" cy="0.35" r="0.75">
              <stop offset="0" stopColor="rgb(245 245 245)" />
              <stop offset="1" stopColor="rgb(176 176 180)" />
            </radialGradient>
          </defs>
          <circle cx="14" cy="14" r="13" fill="url(#ag-moon)" />
          <circle cx="10" cy="10" r="2.4" fill="rgb(0 0 0)" opacity="0.07" />
          <circle cx="17" cy="17" r="3.2" fill="rgb(0 0 0)" opacity="0.06" />
          <path d={shadowPath} fill="rgb(8 8 9)" opacity="0.88" />
        </svg>
      </div>
    </>
  );
});

export default GlobeSky;
