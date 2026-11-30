import type { BookMapElement, BookMapView } from '@trek/shared';

import { haversineKm } from '../../../utils/geo';
import { COUNTRY_SHAPES, type CountryShape, countryParts, projectMercator } from '../countryShapes';

/**
 * Where a route map looks: the route projected, the bows its long legs take,
 * and the window the frame shows, fitted to the route or framed by hand.
 *
 * Moved out of the map element's view (TravelElements.tsx) so the print view
 * can ask the same questions before it renders (which countries want their
 * finer outline) and so the fit can be measured without drawing anything.
 */

interface MapXY {
  x: number;
  y: number;
}
/** A box in projected world units: longitude as x, Mercator y growing southwards. */
export interface MapBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}
/** How far a leg bows, as a share of its chord, and which way. */
interface MapBow {
  k: number;
  nx: number;
  ny: number;
}

/** The route of a map, projected: its stops, its recorded track, and every point its roads pass. */
interface MapRoute {
  points: (BookMapElement['points'][number] & MapXY)[];
  trail: MapXY[][];
  roads: MapXY[];
  /** Projects a coordinate the way everything on this map is, the antimeridian included. */
  project: (lng: number, lat: number) => MapXY;
  /** The longitude as this map draws it: lifted by a turn where its view runs past 180. */
  shift: (lng: number) => number;
}

const EMPTY_BOX = (): MapBox => ({ minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });

function grow(box: MapBox, p: MapXY) {
  box.minX = Math.min(box.minX, p.x);
  box.minY = Math.min(box.minY, p.y);
  box.maxX = Math.max(box.maxX, p.x);
  box.maxY = Math.max(box.maxY, p.y);
}

/**
 * The longitude a map draws a coordinate at. A view framed across the
 * antimeridian runs east past 180 (up to 540), so a stop at -175 on a map of
 * Fiji is drawn at 185, beside the stops at 178, rather than a world away.
 */
export function lngShift(view: BookMapView | null | undefined): (lng: number) => number {
  if (!view || view.east <= 180) return (lng) => lng;
  return (lng) => (lng < view.west ? lng + 360 : lng);
}

/** The copies of the outlines a view needs, in degrees: one more to the east where it runs past 180. */
export function landOffsets(view: BookMapView | null | undefined): number[] {
  if (!view) return [0];
  const out = [0];
  if (view.east > 180) out.push(360);
  // The outlines of a country across the antimeridian are lifted past 180 themselves (Fiji, Chukotka).
  if (view.west < -170) out.push(-360);
  return out;
}

/** A view framed by hand, as a projected box. */
export function viewBox(view: BookMapView): MapBox {
  const nw = projectMercator(view.west, view.north);
  const se = projectMercator(view.east, view.south);
  return { minX: nw.x, minY: nw.y, maxX: se.x, maxY: se.y };
}

/** A map's route, projected, the shift for its view applied. */
export function projectMapRoute(el: BookMapElement): MapRoute {
  const shift = lngShift(el.view);
  const project = (lng: number, lat: number) => projectMercator(shift(lng), lat);
  /*
   * Defended rather than assumed: an element built by hand somewhere in the
   * editor and cast rather than parsed can lack `path` or `roads`, and reading
   * `.map` off undefined would take the whole spread down in a renderer that
   * also has to run for print.
   */
  const path = el.path ?? [];
  const roads = el.roads ?? [];
  return {
    points: el.points.map((p) => ({ ...p, ...project(p.lng, p.lat) })),
    trail: path.map((seg) => seg.map(([lat, lng]) => project(lng, lat))),
    roads: roads.flatMap((road) => (road ? road.map(([lat, lng]) => project(lng, lat)) : [])),
    project,
    shift,
  };
}

/**
 * The box around what the route draws: the stops, the recorded track, and the
 * roads, which wander well outside the box around the two stops they join
 * (that is the whole point of drawing them). Infinite while there is nothing.
 */
export function routeBox(route: MapRoute): MapBox {
  const box = EMPTY_BOX();
  for (const p of route.points) grow(box, p);
  for (const seg of route.trail) for (const p of seg) grow(box, p);
  for (const p of route.roads) grow(box, p);
  return box;
}

/*
 * ── The country fit ───────────────────────────────────────────────────────
 *
 * A country is one path but not one landmass. France's is five rings, three
 * of them Kerguelen, French Guiana and New Caledonia, so unioning its whole
 * bounding box fitted a Paris-Lyon-Nice route to 221 degrees of longitude and
 * printed the three stops as a single dot. Britain does the same through South
 * Georgia, Norway through Svalbard, Ecuador through the Galapagos.
 *
 * So only the rings the journey is near are fitted to. The margin is the
 * route's own size, floored at two degrees, and that floor is the whole of the
 * judgement: at two degrees a Paris-Nice route still pulls in Corsica, which is
 * the picture that trip wants, while Kerguelen at 68 degrees east stays out.
 * Raise it far and the territories come back; drop it to zero and a coastal
 * route sitting just off a simplified coastline stops matching the country.
 *
 * The whole shape is still the fallback: with no route there is nothing to
 * measure against, and a country none of whose rings match is better drawn
 * whole than not at all. The outlines themselves are unchanged either way.
 */
function nearParts(shape: CountryShape, route: MapBox): [number, number, number, number][] {
  if (!Number.isFinite(route.minX)) return [];
  const margin = Math.max(route.maxX - route.minX, route.maxY - route.minY, 2);
  const x0 = route.minX - margin,
    y0 = route.minY - margin;
  const x1 = route.maxX + margin,
    y1 = route.maxY + margin;
  return countryParts(shape).filter((p) => p[0] <= x1 && p[2] >= x0 && p[1] <= y1 && p[3] >= y0);
}

function withLand(box: MapBox, shapes: readonly CountryShape[]): MapBox {
  const route = { ...box };
  const out = { ...box };
  for (const shape of shapes) {
    const near = nearParts(shape, route);
    for (const b of near.length > 0 ? near : [shape.b]) {
      grow(out, { x: b[0], y: b[1] });
      grow(out, { x: b[2], y: b[3] });
    }
  }
  return out;
}

/*
 * ── The bow ───────────────────────────────────────────────────────────────
 *
 * A straight line between two stops a continent apart is a claim about the
 * journey that is plainly false, and a shallow curve is how printed maps have
 * always said "this part was a flight". Two gates decide how much:
 *
 * **How far it was, in kilometres.** A fact about the journey rather than
 * about the zoom, so two cafes four kilometres apart stay straight at every
 * size and Tokyo to Los Angeles bows at every size. Ramped smoothly from 150km
 * to 15000km rather than switched at a threshold, or a route would have one
 * leg visibly curved and its neighbour dead straight.
 *
 * **Which way it runs.** A meridian is a great circle *and* a straight line in
 * Mercator, so bowing a due north-south leg draws a detour that never
 * happened. The east-west share of the leg damps it.
 *
 * The direction is poleward from the route's MEAN latitude, decided once for
 * the element: per leg, a chain crossing the equator would flip sides halfway
 * along and read as random rather than as drawn. A fraction of the chord
 * rather than a distance, so the same numbers are right on a 40mm inset and a
 * 400mm spread: what the eye reads is the angle the line leaves its marker at.
 */
export function mapBows(el: BookMapElement, route: MapRoute): MapBow[] {
  if (el.routeArc !== 'bow' || route.trail.length > 0 || route.points.length < 2) return [];
  const meanLat = el.points.reduce((sum, p) => sum + p.lat, 0) / el.points.length;
  const poleward = meanLat >= 0 ? -1 : 1;
  return el.points.slice(0, -1).map((a, i) => {
    const b = el.points[i + 1];
    const pa = route.points[i];
    const pb = route.points[i + 1];
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-6) return { k: 0, nx: 0, ny: 0 };
    const u = Math.min(1, Math.max(0, Math.log(haversineKm(a, b) / 150) / Math.log(10)));
    const ramp = u * u * (3 - 2 * u);
    // How much of the leg runs east-west, which is where a bow is truthful.
    const eastWest = 0.35 + 0.65 * Math.abs(dx / d);
    // The normal, turned to point away from the equator side the route is on.
    let nx = -dy / d;
    let ny = dx / d;
    if (Math.abs(ny) < 1e-9) {
      // A due north-south leg has no poleward side; break the tie east.
      nx = Math.abs(nx);
    } else if (Math.sign(ny) !== poleward) {
      nx = -nx;
      ny = -ny;
    }
    return { k: 0.07 * ramp * eastWest, nx, ny };
  });
}

/**
 * The apexes join the extent before it is fitted. Without this the tile window
 * and the vector fit are both cut to the straight chords, and a bowed leg is
 * clipped by the very frame it was fitted to.
 */
function withBows(box: MapBox, route: MapRoute, bows: readonly MapBow[]): MapBox {
  const out = { ...box };
  bows.forEach((bow, i) => {
    if (!bow.k) return;
    const a = route.points[i];
    const b = route.points[i + 1];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    grow(out, { x: (a.x + b.x) / 2 + bow.k * d * bow.nx, y: (a.y + b.y) / 2 + bow.k * d * bow.ny });
  });
  return out;
}

/**
 * One stop is a place, not an extent. The window around it used to be two
 * whole degrees, which put a single hotel on a map of half a country. A
 * hundredth of the projected world is roughly a large city and its
 * surroundings: near enough to see where it is, close enough that the pin
 * means something.
 */
function atLeastAPlace(box: MapBox): MapBox {
  const out = Number.isFinite(box.minX) ? { ...box } : { minX: -1, minY: -1, maxX: 1, maxY: 1 };
  const SINGLE = 0.01;
  if (out.maxX - out.minX < SINGLE) {
    const c = (out.minX + out.maxX) / 2;
    out.minX = c - SINGLE / 2;
    out.maxX = c + SINGLE / 2;
  }
  if (out.maxY - out.minY < SINGLE) {
    const c = (out.minY + out.maxY) / 2;
    out.minY = c - SINGLE / 2;
    out.maxY = c + SINGLE / 2;
  }
  return out;
}

/**
 * Room around the route, as a share of the route rather than of the frame. A
 * fixed margin in millimetres is the wrong shape twice over: on a wide route it
 * is a hairline, and on a short one it is most of the picture.
 */
function padded(box: MapBox, share: number): MapBox {
  // Same defence as `path`: undefined would make this NaN, and a NaN here reaches every coordinate on the map.
  const more = 1 + Math.max(0, share);
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  const halfX = ((box.maxX - box.minX) * more) / 2;
  const halfY = ((box.maxY - box.minY) * more) / 2;
  return { minX: cx - halfX, maxX: cx + halfX, minY: cy - halfY, maxY: cy + halfY };
}

/*
 * ── The window takes the frame's proportions ──────────────────────────────
 *
 * Two fits used to disagree about what the map was of. The outlines and the
 * route were *contained* in the frame, fitted whole with air on the long side,
 * while the imagery *covered* it, because a map with a strip of paper down one
 * edge is not a map. On a frame whose shape did not match the route's those are
 * different windows, and the tiles won: the picture filled the box and the
 * route ran off the top of it.
 *
 * Widening the window to the frame's own proportions makes the two the same
 * window. Cover and contain agree by construction, the route is inside
 * whatever shape the element is dragged to, and the imagery still reaches
 * every edge. A view framed by hand is widened the same way, about its centre.
 */
function framed(box: MapBox, w: number, h: number): MapBox {
  const aspect = w / h;
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  const haveW = box.maxX - box.minX;
  const haveH = box.maxY - box.minY;
  if (haveW / haveH < aspect) {
    const want = haveH * aspect;
    return { ...box, minX: cx - want / 2, maxX: cx + want / 2 };
  }
  const want = haveW / aspect;
  return { ...box, minY: cy - want / 2, maxY: cy + want / 2 };
}

/** The window a map shows, and how its projected world lands on the frame's millimetres. */
interface MapWindow extends MapBox {
  scale: number;
  offX: number;
  offY: number;
}

/**
 * The window a map shows. A view framed by hand is that view, widened to the
 * frame's proportions. Otherwise it is fitted to what the map has to show,
 * with a uniform scale so a route across Iceland is not stretched to fill a
 * spread-wide frame: the journey, not the geography (a trip that stayed inside
 * Berlin is a map of Berlin, not of Germany with two dots in it), unless
 * `fitToCountries` asks for the country entire or the map is cut to its
 * coastline, which only means anything with the coastline in view.
 */
export function fitMapWindow(input: {
  el: BookMapElement;
  route: MapRoute;
  bows: readonly MapBow[];
  shapes: readonly CountryShape[];
  cutToLand: boolean;
  w: number;
  h: number;
}): MapWindow {
  const { el, route, w, h } = input;
  let box: MapBox;
  if (el.view) {
    box = viewBox(el.view);
  } else {
    box = routeBox(route);
    const fitToLand = el.fitToCountries || input.cutToLand || (route.points.length === 0 && route.trail.length === 0);
    if (fitToLand) box = withLand(box, input.shapes);
    box = padded(atLeastAPlace(withBows(box, route, input.bows)), el.fitPadding ?? 0.18);
  }
  const win = framed(box, w, h);
  const scale = Math.min(w / (win.maxX - win.minX), h / (win.maxY - win.minY));
  const offX = (w - (win.maxX - win.minX) * scale) / 2 - win.minX * scale;
  const offY = (h - (win.maxY - win.minY) * scale) / 2 - win.minY * scale;
  return { ...win, scale, offX, offY };
}

/*
 * ── Which outline a map draws ─────────────────────────────────────────────
 *
 * The coarse set (countryShapes.ts) is cut for a whole country, and leaves out
 * the islands below a share of the mainland: Hawaii is a tenth of a percent of
 * the United States. The finer one (countryDetail.ts) is worth its download
 * where the map is regional, or where the route lies off every coarse ring of
 * its countries, which is the trip to Hawaii exactly. The decision reads the
 * route, never the fitted window: fitted to the countries, a Hawaii trip finds
 * no coarse ring near it and falls back to the whole United States, and a map
 * of the whole United States would never ask for the islands.
 */

/** A route this many projected degrees across, or less, is regional. */
const REGIONAL_SPAN = 30;

/** Whether a map draws the finer outlines of its countries. */
export function mapWantsDetail(el: BookMapElement, route: MapRoute = projectMapRoute(el)): boolean {
  // Outlines are drawn as land on the vector map, and as the stencil of a map cut to its countries.
  const drawsLand = (el.showLand && el.source === 'vector') || el.clip === 'country';
  if (!drawsLand || el.coastDetail === 'simple' || el.countries.length === 0) return false;
  if (el.coastDetail === 'detailed') return true;
  const box = el.view ? viewBox(el.view) : routeBox(route);
  if (!Number.isFinite(box.minX)) return false;
  if (Math.max(box.maxX - box.minX, box.maxY - box.minY) <= REGIONAL_SPAN) return true;
  const coarse = el.countries.map((c) => COUNTRY_SHAPES[c.toUpperCase()]).filter((s): s is CountryShape => !!s);
  return coarse.some((shape) => nearParts(shape, box).length === 0);
}
