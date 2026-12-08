import { OPENFREEMAP_HOST } from '@trek/shared';

import { reportGlEngineFailure } from '../../utils/webgl';
import type { GlMapProvider } from './glProviders';

const RESTORE_GRACE_MS = 3000;

interface WatchedGlMap {
  getCanvas(): HTMLCanvasElement;
  getContainer(): HTMLElement;
  areTilesLoaded(): boolean;
  triggerRepaint(): void;
  once(type: 'load' | 'idle' | 'render' | 'remove', listener: () => void): unknown;
}

function isWatchedMap(map: unknown): map is WatchedGlMap {
  const candidate = map as Partial<WatchedGlMap> | null;
  return (
    typeof candidate?.getCanvas === 'function' &&
    typeof candidate.getContainer === 'function' &&
    typeof candidate.once === 'function'
  );
}

function knownOpaqueStyle(style: unknown): boolean {
  return (
    typeof style === 'string' &&
    (style.startsWith(`https://${OPENFREEMAP_HOST}/styles/`) || style.startsWith('mapbox://styles/mapbox/'))
  );
}

function transparentFrame(canvas: HTMLCanvasElement): boolean {
  const gl = canvas.getContext('webgl2');
  if (!gl || gl.isContextLost() || !gl.drawingBufferWidth || !gl.drawingBufferHeight) return false;
  const pixel = new Uint8Array(4);
  const samples = [
    [0.5, 0.5],
    [0.25, 0.25],
    [0.25, 0.75],
    [0.75, 0.25],
    [0.75, 0.75],
  ];
  return samples.every(([x, y]) => {
    gl.readPixels(
      Math.floor(gl.drawingBufferWidth * x),
      Math.floor(gl.drawingBufferHeight * y),
      1,
      1,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      pixel
    );
    return pixel[3] === 0;
  });
}

export function watchGlEngine(map: unknown, provider: GlMapProvider, style: unknown): void {
  if (!isWatchedMap(map)) return;
  const canvas = map.getCanvas();
  if (!canvas) return;

  let lossTimer: ReturnType<typeof setTimeout> | undefined;
  let lost = false;
  const report = () => reportGlEngineFailure(provider);
  const visible = () => {
    const container = map.getContainer();
    return container.clientWidth > 0 && container.clientHeight > 0;
  };
  // A context the engine gets back is no failure, however often that happens. A
  // hidden page often gets it back only once it is shown again, so the grace starts then.
  const armGrace = () => {
    clearTimeout(lossTimer);
    lossTimer = setTimeout(() => {
      if (lost && !document.hidden) report();
    }, RESTORE_GRACE_MS);
  };
  const onRestore = () => {
    lost = false;
    clearTimeout(lossTimer);
  };
  const onLoss = () => {
    lost = true;
    armGrace();
  };
  const onVisibility = () => {
    if (lost && !document.hidden) armGrace();
  };

  canvas.addEventListener('webglcontextlost', onLoss);
  canvas.addEventListener('webglcontextrestored', onRestore);
  document.addEventListener('visibilitychange', onVisibility);
  map.once('load', () => {
    if (visible() && (canvas.width === 0 || canvas.height === 0)) report();
  });
  // Custom raster overlays may intentionally be transparent. The pixel probe
  // only runs with a known opaque basemap after the map has finished loading tiles.
  if (knownOpaqueStyle(style) && typeof map.triggerRepaint === 'function') {
    map.once('idle', () => {
      map.once('render', () => {
        if (visible() && map.areTilesLoaded?.() && transparentFrame(canvas)) report();
      });
      map.triggerRepaint();
    });
  }
  map.once('remove', () => {
    onRestore();
    canvas.removeEventListener('webglcontextlost', onLoss);
    canvas.removeEventListener('webglcontextrestored', onRestore);
    document.removeEventListener('visibilitychange', onVisibility);
  });
}
