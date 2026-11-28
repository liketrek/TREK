/**
 * Map paint for the Atlas globe. These are rendering colours for WebGL, not UI
 * surfaces, so they are numbers here rather than appearance tokens; the accent
 * is read from the live --accent token so the globe follows the user's scheme.
 */
import type { GlobeTheme, Rgb } from './GlobeRenderer';

export function hexToRgb(hex: string): Rgb {
  const h = hex.replace('#', '').trim();
  const full =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h.slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [0.5, 0.5, 0.5];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function rgbToBytes(c: Rgb): [number, number, number] {
  return [Math.round(c[0] * 255), Math.round(c[1] * 255), Math.round(c[2] * 255)];
}

function readCssColor(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return /^#[0-9a-f]{3,8}$/i.test(v) ? v : fallback;
}

export function globeTheme(dark: boolean): GlobeTheme {
  const accent = hexToRgb(readCssColor('--accent', dark ? '#e4e4e7' : '#111827'));
  if (dark) {
    return {
      land: [0.15, 0.18, 0.27],
      ocean: [0.07, 0.11, 0.22],
      oceanDeep: [0.025, 0.04, 0.09],
      space0: [0.008, 0.012, 0.03],
      space1: [0.04, 0.06, 0.13],
      glow: [0.49, 0.78, 0.99],
      border: [0.03, 0.04, 0.09, 0.9],
      coast: [0.55, 0.75, 1.0, 0.16],
      regionBorder: [0.9, 0.95, 1.0, 0.32],
      selection: [1, 1, 1, 0.95],
      arc: [0.88, 0.95, 1.0, 0.95],
      dark: true,
    };
  }
  // Daylight: a clear sky, a bright sea, warm grey land and white borders.
  return {
    land: [0.985, 0.985, 0.98],
    ocean: [0.72, 0.84, 0.96],
    oceanDeep: [0.55, 0.7, 0.88],
    space0: [0.88, 0.93, 0.98],
    space1: [0.75, 0.85, 0.96],
    glow: [0.62, 0.8, 1.0],
    border: [0.72, 0.78, 0.86, 0.9],
    coast: [0.3, 0.45, 0.65, 0.3],
    regionBorder: [0.75, 0.8, 0.88, 0.75],
    selection: [accent[0], accent[1], accent[2], 0.95],
    arc: [0.16, 0.32, 0.72, 0.9],
    dark: false,
  };
}
