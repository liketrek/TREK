/**
 * FE-STUDIO-MAPFIT-001 to FE-STUDIO-MAPFIT-008
 *
 * Where a book map looks: the window fitted to its route or framed by hand,
 * the antimeridian, and when a map draws the finer coastline. Measured, not
 * drawn: what goes wrong here is a number, the box the frame shows.
 */
import { bookMapElementSchema } from '@trek/shared';
import { describe, expect, it } from 'vitest';

import { COUNTRY_SHAPES, projectMercator } from '../countryShapes';
import {
  fitMapWindow,
  landOffsets,
  lngShift,
  mapBows,
  mapWantsDetail,
  projectMapRoute,
  routeBox,
  viewBox,
} from './mapFit';

const FRAME = { x: 0, y: 0, w: 100, h: 50 };
const map = (over: Record<string, unknown> = {}) =>
  bookMapElementSchema.parse({ id: 'm', kind: 'map', frame: FRAME, ...over });

const HONOLULU = { lat: 21.31, lng: -157.86 };
const HILO = { lat: 19.72, lng: -155.09 };
const SUVA = { lat: -18.14, lng: 178.44 };
const TAVEUNI = { lat: -16.85, lng: -179.97 };

function windowOf(over: Record<string, unknown>) {
  const el = map(over);
  const route = projectMapRoute(el);
  const shapes = el.countries.map((c) => COUNTRY_SHAPES[c]).filter(Boolean);
  return fitMapWindow({ el, route, bows: mapBows(el, route), shapes, cutToLand: false, w: FRAME.w, h: FRAME.h });
}

describe('the window a map shows', () => {
  it('FE-STUDIO-MAPFIT-001: takes a view framed by hand as it is, widened to the frame, whatever the route', () => {
    const view = { west: -160, south: 18, east: -154, north: 23 };
    const win = windowOf({ view, points: [HONOLULU], countries: ['US'], fitToCountries: true });
    const box = viewBox(view);
    // A 2:1 frame: the box keeps its height and grows sideways about its centre.
    expect(win.minY).toBeCloseTo(box.minY, 6);
    expect(win.maxY).toBeCloseTo(box.maxY, 6);
    expect((win.minX + win.maxX) / 2).toBeCloseTo((box.minX + box.maxX) / 2, 6);
    expect((win.maxX - win.minX) / (win.maxY - win.minY)).toBeCloseTo(2, 6);
    expect(win.scale).toBeCloseTo(FRAME.h / (box.maxY - box.minY), 6);
  });

  it('FE-STUDIO-MAPFIT-002: without a view fits the route with room around it, never the whole country', () => {
    const win = windowOf({ points: [HONOLULU, HILO], fitToCountries: false, fitPadding: 0.5 });
    const a = projectMercator(HONOLULU.lng, HONOLULU.lat);
    const b = projectMercator(HILO.lng, HILO.lat);
    expect(win.minX).toBeLessThan(Math.min(a.x, b.x));
    expect(win.maxX).toBeGreaterThan(Math.max(a.x, b.x));
    expect(win.maxX - win.minX).toBeLessThan(20);
  });

  it('FE-STUDIO-MAPFIT-003: a single stop is a place, not the world', () => {
    const win = windowOf({ points: [HONOLULU], fitToCountries: false });
    expect(win.maxY - win.minY).toBeLessThan(0.1);
  });
});

describe('across the antimeridian', () => {
  it('FE-STUDIO-MAPFIT-004: lifts the longitudes west of a view past 180 by a turn, and leaves other maps alone', () => {
    const fiji = { west: 176, south: -20, east: 182, north: -15 };
    expect(lngShift(fiji)(-179.97)).toBeCloseTo(180.03, 6);
    expect(lngShift(fiji)(178.44)).toBe(178.44);
    expect(lngShift(null)(-179.97)).toBe(-179.97);
    expect(landOffsets(fiji)).toEqual([0, 360]);
    expect(landOffsets({ west: -180, south: 0, east: -170, north: 5 })).toEqual([0, -360]);
    expect(landOffsets(undefined)).toEqual([0]);
  });

  it('FE-STUDIO-MAPFIT-005: draws two islands either side of 180 next to each other on a map framed across it', () => {
    const el = map({ view: { west: 176, south: -20, east: 182, north: -15 }, points: [SUVA, TAVEUNI] });
    const route = projectMapRoute(el);
    const [suva, taveuni] = route.points;
    expect(Math.abs(taveuni.x - suva.x)).toBeLessThan(3);
    const box = routeBox(route);
    expect(box.maxX).toBeGreaterThan(180);
  });
});

describe('the route', () => {
  it('FE-STUDIO-MAPFIT-006: counts the roads into the extent, and bows only a chain of stops', () => {
    const roads = [
      [
        [21.3, -157.8],
        [20.5, -156.0],
        [19.7, -155.1],
      ],
      null,
    ];
    const el = map({ points: [HONOLULU, HILO, HONOLULU], roads, routeArc: 'bow' });
    const route = projectMapRoute(el);
    expect(route.roads).toHaveLength(3);
    expect(routeBox(route).maxY).toBeGreaterThanOrEqual(projectMercator(-155.1, 19.7).y);
    expect(mapBows(el, route)).toHaveLength(2);
    const tracked = map({
      points: [HONOLULU, HILO],
      routeArc: 'bow',
      path: [
        [
          [21.3, -157.8],
          [19.7, -155.1],
        ],
      ],
    });
    expect(mapBows(tracked, projectMapRoute(tracked))).toEqual([]);
    expect(routeBox(projectMapRoute(map())).minX).toBe(Infinity);
  });
});

describe('the finer coastline', () => {
  it('FE-STUDIO-MAPFIT-007: wants it for a regional route, read from the route rather than the country fit', () => {
    // Oahu to the Big Island: regional, and off every ring the coarse United States keeps.
    expect(mapWantsDetail(map({ countries: ['US'], points: [HONOLULU, HILO] }))).toBe(true);
    // Coast to coast is not regional, and its stops lie on the coarse outline.
    const across = map({
      countries: ['US'],
      points: [
        { lat: 40.71, lng: -74.0 },
        { lat: 34.05, lng: -118.24 },
      ],
    });
    expect(mapWantsDetail(across)).toBe(false);
    // A country of the map none of whose coarse rings is near the route: the finer one may have the island it is.
    const far = map({
      countries: ['US', 'NZ'],
      points: [
        { lat: 40.71, lng: -74.0 },
        { lat: 34.05, lng: -118.24 },
      ],
    });
    expect(mapWantsDetail(far)).toBe(true);
  });

  it('FE-STUDIO-MAPFIT-008: follows the coast it was told, and never asks over imagery or without countries', () => {
    const regional = { countries: ['US'], points: [HONOLULU, HILO] };
    expect(mapWantsDetail(map({ ...regional, coastDetail: 'simple' }))).toBe(false);
    const across = {
      countries: ['US'],
      points: [
        { lat: 40.71, lng: -74.0 },
        { lat: 34.05, lng: -118.24 },
      ],
    };
    expect(mapWantsDetail(map({ ...across, coastDetail: 'detailed' }))).toBe(true);
    expect(mapWantsDetail(map({ ...regional, source: 'tiles' }))).toBe(false);
    // Cut to its country, imagery still needs the outline as its stencil.
    expect(mapWantsDetail(map({ ...regional, source: 'tiles', clip: 'country' }))).toBe(true);
    expect(mapWantsDetail(map({ ...regional, showLand: false }))).toBe(false);
    expect(mapWantsDetail(map({ points: [HONOLULU, HILO] }))).toBe(false);
    expect(mapWantsDetail(map({ countries: ['US'] }))).toBe(false);
    // A view framed by hand decides by its own size.
    expect(mapWantsDetail(map({ countries: ['US'], view: { west: -160, south: 18, east: -154, north: 23 } }))).toBe(
      true
    );
  });
});
