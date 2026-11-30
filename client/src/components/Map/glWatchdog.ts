import { OPENFREEMAP_HOST } from '@trek/shared';

import type { GlMapProvider } from './glProviders';

const RESTORE_GRACE_MS = 3000;
const REPEATED_LOSS_MS = 60_000;

const sessionKey = (provider: GlMapProvider) => `glBlank:${provider}`;
const failures = new Set<GlMapProvider>();
const listeners = new Set<() => void>();

export function hasGlEngineFailure(provider: GlMapProvider): boolean {
  if (failures.has(provider)) return true;
  try {
    return globalThis.sessionStorage?.getItem(sessionKey(provider)) === '1';
  } catch {
    return false;
  }
}

export function subscribeGlEngineFailure(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function reportGlEngineFailure(provider: GlMapProvider): void {
  if (hasGlEngineFailure(provider)) return;
  failures.add(provider);
  try {
    globalThis.sessionStorage?.setItem(sessionKey(provider), '1');
  } catch {
    // A browser that blocks storage still falls back on this page.
  }
  for (const listener of listeners) listener();
}

export function clearGlEngineFailure(provider: GlMapProvider): void {
  if (!hasGlEngineFailure(provider)) return;
  failures.delete(provider);
  try {
    globalThis.sessionStorage?.removeItem(sessionKey(provider));
  } catch {
    // The in-memory flag has already been cleared.
  }
  for (const listener of listeners) listener();
}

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
  let lastLoss: number | undefined;
  const report = () => reportGlEngineFailure(provider);
  const visible = () => {
    const container = map.getContainer();
    return container.clientWidth > 0 && container.clientHeight > 0;
  };
  const onRestore = () => clearTimeout(lossTimer);
  const onLoss = () => {
    const now = Date.now();
    onRestore();
    if (lastLoss !== undefined && now - lastLoss < REPEATED_LOSS_MS) report();
    else lossTimer = setTimeout(report, RESTORE_GRACE_MS);
    lastLoss = now;
  };

  canvas.addEventListener('webglcontextlost', onLoss);
  canvas.addEventListener('webglcontextrestored', onRestore);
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
  });
}
