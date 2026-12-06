import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { AtlasMeshBase } from '../../db/atlasGeometryCache';
import { GlobeEngine, type AtlasMeshManifest, type GlobeHit } from './GlobeEngine';
import { placeLabels, type GlobeLabel } from './globeLabels';
import { globeTheme } from './globeTheme';

export interface AtlasGlobeHandle {
  engine: GlobeEngine | null;
}

interface AtlasGlobeProps {
  fetchBase: () => Promise<AtlasMeshBase>;
  fetchJson: (path: string) => Promise<unknown>;
  dark: boolean;
  /** Country name for a label, by ISO A2 (localised by the caller). */
  labelFor: (a2: string) => string | null;
  /** Whether a country's region names are drawn when zoomed in. */
  labelRegionsOf?: (a2: string) => boolean;
  /** Paints statuses once the geometry is in (and again whenever this changes). */
  paint: (engine: GlobeEngine) => void;
  paintKey: unknown;
  onHover?: (hit: GlobeHit | null, x: number, y: number) => void;
  onSelect?: (hit: GlobeHit | null, x: number, y: number) => void;
  onReady?: (manifest: AtlasMeshManifest) => void;
  onFrame?: (engine: GlobeEngine) => void;
  onError?: (err: unknown) => void;
  insetBottom?: number;
  className?: string;
}

/**
 * The Atlas globe: a WebGL2 canvas driven by GlobeEngine, with country names
 * as HTML labels on top so every script, the user's text size and screen
 * readers work without a glyph atlas.
 */
const AtlasGlobe = forwardRef<AtlasGlobeHandle, AtlasGlobeProps>(function AtlasGlobe(props, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<GlobeEngine | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const [ready, setReady] = useState(false);

  useImperativeHandle(
    ref,
    () => ({
      get engine() {
        return engineRef.current;
      },
    }),
    []
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let engine: GlobeEngine;
    try {
      engine = GlobeEngine.create({
        canvas,
        fetchBase: () => propsRef.current.fetchBase(),
        fetchJson: (p) => propsRef.current.fetchJson(p),
        theme: globeTheme(propsRef.current.dark),
        onHover: (h, x, y) => propsRef.current.onHover?.(h, x, y),
        onSelect: (h, x, y) => propsRef.current.onSelect?.(h, x, y),
        onError: (e) => {
          if (engineRef.current === engine) propsRef.current.onError?.(e);
        },
        onReady: () => {
          if (engineRef.current !== engine) return;
          if (engine.manifest) propsRef.current.onReady?.(engine.manifest);
          propsRef.current.paint(engine);
          setReady(true);
        },
        onFrame: (e) => {
          if (labelsRef.current)
            placeLabels(labelsRef.current, labelPool, e, propsRef.current.labelFor, propsRef.current.labelRegionsOf);
          propsRef.current.onFrame?.(e);
        },
      });
    } catch (err) {
      propsRef.current.onError?.(err);
      return;
    }
    const labelPool: GlobeLabel[] = [];
    engine.onRegionLoaded = () => propsRef.current.paint(engine);
    engineRef.current = engine;
    return () => {
      engineRef.current = null;
      engine.dispose();
    };
  }, []);

  const { dark, paint, paintKey } = props;
  useEffect(() => {
    engineRef.current?.setTheme(globeTheme(dark));
  }, [dark]);

  // paint changes with everything it reads; paintKey also with the regions that
  // arrived since, which paint reads from the engine.
  useEffect(() => {
    const e = engineRef.current;
    if (e && ready && paintKey !== undefined) {
      paint(e);
      e.kick();
    }
  }, [paint, paintKey, ready]);

  useEffect(() => {
    engineRef.current?.setInsetBottom(props.insetBottom ?? 0);
  }, [props.insetBottom]);

  return (
    <div className={props.className} style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      <canvas
        ref={canvasRef}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', touchAction: 'none', cursor: 'grab' }}
        aria-label="Atlas"
        role="img"
      />
      <div ref={labelsRef} aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
    </div>
  );
});

export default AtlasGlobe;
