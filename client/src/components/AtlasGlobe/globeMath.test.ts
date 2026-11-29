import { describe, expect, it } from 'vitest';
import {
  angularDistance,
  arcSegments,
  frameParams,
  interpolateGreatCircle,
  latLimits,
  moonPhase,
  MORPH_END,
  MORPH_START,
  morphOf,
  projectPoint,
  sunVector,
  wrapPi,
  xSqueeze,
  type GlobeViewport,
} from './globeMath';

const VP: GlobeViewport = { width: 1000, height: 800, baseRadius: 300, globeY: 400, flatY: 400 };

describe('globeMath', () => {
  it('wraps angles into [-pi, pi)', () => {
    expect(wrapPi(0)).toBe(0);
    expect(wrapPi(Math.PI * 3)).toBeCloseTo(-Math.PI);
    expect(wrapPi(-Math.PI * 1.5)).toBeCloseTo(Math.PI / 2);
  });

  it('is a globe below the morph and a flat map above it', () => {
    expect(morphOf(1)).toBe(0);
    expect(morphOf(MORPH_START)).toBe(0);
    expect(morphOf(MORPH_END)).toBe(1);
    const mid = morphOf((MORPH_START + MORPH_END) / 2);
    expect(mid).toBeGreaterThan(0.4);
    expect(mid).toBeLessThan(0.6);
  });

  it('puts the centre of the camera on the screen centre, on the globe and flat', () => {
    for (const zoom of [1, 6]) {
      const f = frameParams({ lon: 10, lat: 45, zoom }, VP);
      const p = projectPoint(10, 45, f);
      expect(p.x).toBeCloseTo(500, 3);
      expect(p.y).toBeCloseTo(400, 3);
      expect(p.visible).toBeGreaterThan(0);
    }
  });

  it('hides the far side of the globe', () => {
    const f = frameParams({ lon: 0, lat: 0, zoom: 1 }, VP);
    expect(projectPoint(180, 0, f).visible).toBeLessThan(0);
    expect(projectPoint(60, 0, f).visible).toBeGreaterThan(0);
    // An orthographic globe: 90 degrees east sits on the limb, one radius away.
    expect(projectPoint(89.9, 0, f).x).toBeCloseTo(800, 0);
  });

  it('keeps proportions at the centre latitude once flat', () => {
    const f = frameParams({ lon: 10, lat: 50, zoom: 8 }, VP);
    const a = projectPoint(10, 50, f);
    const east = projectPoint(11, 50, f);
    const north = projectPoint(10, 51, f);
    const dx = east.x - a.x;
    const dy = a.y - north.y;
    // One degree east is cos(50 deg) of one degree north, as on the ground.
    expect(dx / dy).toBeCloseTo(Math.cos((50 * Math.PI) / 180), 2);
    expect(xSqueeze(f)).toBeCloseTo(Math.cos((50 * Math.PI) / 180), 3);
  });

  it('does not tear a shape across the back of the globe', () => {
    const f = frameParams({ lon: 0, lat: 0, zoom: 1 }, VP);
    // Both sides of the antimeridian, unwrapped against one reference, stay apart by
    // their real distance rather than flipping to opposite screen edges.
    const a = projectPoint(179, 10, f, 179, 10);
    const b = projectPoint(-179, 10, f, 179, 10);
    expect(Math.abs(a.x - b.x)).toBeLessThan(20);
  });

  it('measures great circles', () => {
    expect(angularDistance(0, 0, 90, 0)).toBeCloseTo(Math.PI / 2);
    const [lon, lat] = interpolateGreatCircle(0, 0, 90, 0, 0.5);
    expect(lon).toBeCloseTo(45);
    expect(lat).toBeCloseTo(0);
  });

  it('cuts an arc into lifted, ordered segments', () => {
    const { data, count } = arcSegments([{ a: [8.57, 50.03], b: [-73.78, 40.64] }], 10);
    expect(count).toBe(10);
    // Lift is zero at both airports and highest in the middle.
    expect(data[4]).toBe(0);
    expect(data[(count - 1) * 8 + 5]).toBeCloseTo(0, 6);
    expect(data[5 * 8 + 4]).toBeGreaterThan(data[1 * 8 + 4]);
    // Progress runs from 0 to 1.
    expect(data[6]).toBe(0);
    expect(data[(count - 1) * 8 + 7]).toBe(1);
  });

  it('points the sun at the right hemisphere through the year', () => {
    const june = sunVector(new Date(Date.UTC(2026, 5, 21, 12)));
    const december = sunVector(new Date(Date.UTC(2026, 11, 21, 12)));
    expect(Math.hypot(...june)).toBeCloseTo(1);
    expect(june[2]).toBeGreaterThan(0.38);
    expect(december[2]).toBeLessThan(-0.38);
    // Around noon UTC the sun stands near the Greenwich meridian.
    const lon = (Math.atan2(june[1], june[0]) * 180) / Math.PI;
    expect(Math.abs(lon)).toBeLessThan(10);
  });

  it('knows the moon phase', () => {
    const full = moonPhase(new Date(Date.UTC(2026, 0, 3, 10)));
    expect(full.lit).toBeGreaterThan(0.95);
    const fresh = moonPhase(new Date(Date.UTC(2026, 0, 18, 19)));
    expect(fresh.lit).toBeLessThan(0.05);
  });

  describe('latLimits', () => {
    it('lets the globe tilt to 80 degrees either way', () => {
      expect(latLimits(1, VP)).toEqual([-80, 80]);
    });

    it('keeps the cut edges of the flat map off the screen', () => {
      const zoom = MORPH_END * 2;
      const [south, north] = latLimits(zoom, VP);
      const scale = VP.baseRadius * zoom;
      // At the northern limit the top of the screen shows exactly the pole, and no further.
      expect(north + VP.flatY / scale / (Math.PI / 180)).toBeCloseTo(90);
      expect(south - (VP.height - VP.flatY) / scale / (Math.PI / 180)).toBeCloseTo(-90);
    });

    it('holds a flat map lower than the screen in the middle', () => {
      const [south, north] = latLimits(MORPH_END, { ...VP, height: 4000, flatY: 2000 });
      expect(south).toBeCloseTo(0);
      expect(north).toBeCloseTo(0);
    });

    it('narrows the range as the globe unrolls', () => {
      const half = (MORPH_START + MORPH_END) / 2;
      const [, mid] = latLimits(half, VP);
      const [, flat] = latLimits(MORPH_END, VP);
      expect(mid).toBeLessThan(80);
      expect(mid).toBeGreaterThan(flat);
    });
  });
});
