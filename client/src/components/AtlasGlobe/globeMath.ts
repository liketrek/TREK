/**
 * The Atlas globe projection, in plain numbers. The vertex shaders in
 * globeShaders.ts run the same formula on the GPU; this copy places labels,
 * hit-tests the camera and is what the unit tests pin.
 *
 * One parameter `t` morphs an orthographic globe (t = 0) into an
 * equirectangular map (t = 1) without a cut: the sphere first turns so the
 * centre latitude sits on the equator by (1 - t), then the hemisphere unrolls
 * with x = sin(k·λ)/k, which is the globe at k = 1 and the flat map as k → 0.
 */

export const RAD = Math.PI / 180;
const TAU = Math.PI * 2;

/** Zoom where the globe starts to unroll and where it lies flat. */
export const MORPH_START = 1.35;
export const MORPH_END = 2.6;
export const MIN_ZOOM = 0.85;
export const MAX_ZOOM = 32;

export interface GlobeCamera {
  /** Centre longitude and latitude in degrees. */
  lon: number;
  lat: number;
  /** 1 = the whole globe fits; higher zooms in. */
  zoom: number;
}

export interface GlobeViewport {
  /** Size in CSS pixels. */
  width: number;
  height: number;
  /** Globe radius at zoom 1, CSS pixels. */
  baseRadius: number;
  /** Screen position of the globe centre at t = 0 and of the map centre at t = 1. */
  globeY: number;
  flatY: number;
}

export function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function morphOf(zoom: number): number {
  return smoothstep(MORPH_START, MORPH_END, zoom);
}

export function wrapPi(a: number): number {
  return a - TAU * Math.floor((a + Math.PI) / TAU);
}

export interface FrameParams {
  t: number;
  k: number;
  scale: number;
  originX: number;
  originY: number;
  centerLon: number;
  centerLat: number;
}

export function frameParams(cam: GlobeCamera, vp: GlobeViewport): FrameParams {
  const t = morphOf(cam.zoom);
  return {
    t,
    k: 1 - t * 0.9995,
    scale: vp.baseRadius * cam.zoom,
    originX: vp.width / 2,
    originY: vp.globeY + (vp.flatY - vp.globeY) * t,
    centerLon: cam.lon * RAD,
    centerLat: cam.lat * RAD,
  };
}

/**
 * How far south and north the view's centre may go, in degrees. On the globe a
 * fixed 80; as it unrolls into the flat map, as far as keeps the map's cut
 * edges at the poles off the screen (the middle when the map is lower than the
 * screen, where nothing hides them).
 */
export function latLimits(zoom: number, vp: GlobeViewport): [number, number] {
  const t = morphOf(zoom);
  if (t <= 0) return [-80, 80];
  const scale = vp.baseRadius * zoom;
  let north = 90 - vp.flatY / scale / RAD;
  let south = -90 + (vp.height - vp.flatY) / scale / RAD;
  if (south > north) north = south = (north + south) / 2;
  return [-80 + (south + 80) * t, 80 + (north - 80) * t];
}

export interface ScreenPoint {
  x: number;
  y: number;
  /** Positive while the point is on the visible side; larger is further from the edge. */
  visible: number;
  /** 1 facing the viewer, 0 at the limb (globe); 1 everywhere once flat. */
  shade: number;
}

/**
 * Projects a point given in degrees. `refLon/refLat` is the point the
 * longitude is unwrapped against (the polygon or segment it belongs to), so a
 * shape that crosses the back of the globe never tears across the screen.
 */
export function projectPoint(
  lonDeg: number,
  latDeg: number,
  f: FrameParams,
  refLonDeg = lonDeg,
  refLatDeg = latDeg
): ScreenPoint {
  const lon = lonDeg * RAD;
  const lat = latDeg * RAD;
  const refLon = refLonDeg * RAD;
  const refLat = refLatDeg * RAD;
  const phiR = f.centerLat * (1 - f.t);
  const cphi = Math.cos(phiR);
  const sphi = Math.sin(phiR);

  const dlr = wrapPi(refLon - f.centerLon);
  const dl = dlr + wrapPi(lon - f.centerLon - dlr);

  const cl = Math.cos(lat);
  const px = cl * Math.sin(dl);
  const py = Math.sin(lat);
  const pz = cl * Math.cos(dl);
  const qy = py * cphi - pz * sphi;
  const qz = py * sphi + pz * cphi;
  let lam = Math.atan2(px, qz);
  const phi = Math.asin(Math.max(-1, Math.min(1, qy)));

  const cr = Math.cos(refLat);
  const rx = cr * Math.sin(dlr);
  const rz = Math.sin(refLat) * sphi + cr * Math.cos(dlr) * cphi;
  const lamR = Math.atan2(rx, rz);
  lam = lamR + wrapPi(lam - lamR);

  const x = (Math.sin(f.k * lam) / f.k) * (Math.cos(phi) * (1 - f.t) + f.t) * xSqueeze(f);
  const y = Math.sin(phi) * (1 - f.t) + phi * f.t;
  const c = Math.acos(Math.max(-1, Math.min(1, Math.cos(phi) * Math.cos(lam))));
  const lim = Math.min(Math.PI, (0.5 * Math.PI) / f.k);
  return {
    x: f.originX + x * f.scale,
    y: f.originY - (y - f.centerLat * f.t) * f.scale,
    visible: Math.abs(lam) <= Math.PI ? lim - c : -1,
    shade: Math.max(0, Math.cos(c)) * (1 - f.t) + f.t,
  };
}

/** How much the flat map squeezes longitude: the cosine of the centre latitude. */
export function xSqueeze(f: FrameParams): number {
  return 1 + (Math.max(0.3, Math.cos(f.centerLat)) - 1) * f.t;
}

/** Great-circle distance in radians between two points given in degrees. */
export function angularDistance(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const a1 = lat1 * RAD;
  const a2 = lat2 * RAD;
  const d = (lon2 - lon1) * RAD;
  const c = Math.sin(a1) * Math.sin(a2) + Math.cos(a1) * Math.cos(a2) * Math.cos(d);
  return Math.acos(Math.max(-1, Math.min(1, c)));
}

/** Point along the great circle from a to b at fraction s (degrees in, degrees out). */
export function interpolateGreatCircle(
  lon1: number,
  lat1: number,
  lon2: number,
  lat2: number,
  s: number
): [number, number] {
  const p1 = [
    Math.cos(lat1 * RAD) * Math.cos(lon1 * RAD),
    Math.cos(lat1 * RAD) * Math.sin(lon1 * RAD),
    Math.sin(lat1 * RAD),
  ];
  const p2 = [
    Math.cos(lat2 * RAD) * Math.cos(lon2 * RAD),
    Math.cos(lat2 * RAD) * Math.sin(lon2 * RAD),
    Math.sin(lat2 * RAD),
  ];
  const d = angularDistance(lon1, lat1, lon2, lat2);
  if (d < 1e-9) return [lon1, lat1];
  const a = Math.sin((1 - s) * d) / Math.sin(d);
  const b = Math.sin(s * d) / Math.sin(d);
  const x = a * p1[0] + b * p2[0];
  const y = a * p1[1] + b * p2[1];
  const z = a * p1[2] + b * p2[2];
  return [Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD];
}

/**
 * Unit vector to the sun in earth-fixed coordinates (x towards 0°/0°, z north)
 * for a moment in time. Low-precision solar position, good to a fraction of a
 * degree, which is plenty for a day/night line.
 */
export function sunVector(date: Date): [number, number, number] {
  const d = date.getTime() / 86400000 - 10957.5; // days since J2000
  const g = (357.529 + 0.98560028 * d) * RAD;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const decl = Math.asin(Math.sin(e) * Math.sin(L));
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const gmst = ((280.46061837 + 360.98564736629 * d) % 360) * RAD;
  const lon = ra - gmst;
  return [Math.cos(decl) * Math.cos(lon), Math.cos(decl) * Math.sin(lon), Math.sin(decl)];
}

/** Moon phase 0..1 (0 new, 0.5 full) and illuminated share, for a moment in time. */
export function moonPhase(date: Date): { phase: number; lit: number } {
  const synodic = 29.530588853;
  const ref = Date.UTC(2000, 0, 6, 18, 14);
  const days = (date.getTime() - ref) / 86400000;
  const phase = (((days % synodic) + synodic) % synodic) / synodic;
  return { phase, lit: (1 - Math.cos(phase * 2 * Math.PI)) / 2 };
}

/**
 * A flight arc as instanced segments for the line shader: per segment
 * a.lon, a.lat, b.lon, b.lat (radians), lift at a and b, and the share of the
 * arc reached at a and b (so the arc can draw itself in).
 */
export function arcSegments(
  routes: Array<{ a: [number, number]; b: [number, number] }>,
  steps = 48
): { data: Float32Array; count: number } {
  const out = new Float32Array(routes.length * steps * 8);
  let o = 0;
  for (const r of routes) {
    const d = angularDistance(r.a[0], r.a[1], r.b[0], r.b[1]);
    const peak = 0.015 + d * 0.06;
    let prev = interpolateGreatCircle(r.a[0], r.a[1], r.b[0], r.b[1], 0);
    for (let i = 1; i <= steps; i++) {
      const s0 = (i - 1) / steps;
      const s1 = i / steps;
      const next = interpolateGreatCircle(r.a[0], r.a[1], r.b[0], r.b[1], s1);
      out[o++] = prev[0] * RAD;
      out[o++] = prev[1] * RAD;
      out[o++] = next[0] * RAD;
      out[o++] = next[1] * RAD;
      out[o++] = peak * Math.sin(Math.PI * s0);
      out[o++] = peak * Math.sin(Math.PI * s1);
      out[o++] = s0;
      out[o++] = s1;
      prev = next;
    }
  }
  return { data: out, count: o / 8 };
}
