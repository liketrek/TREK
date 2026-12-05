import { MAX_BOOK_VIEW_LNG, type BookMapElement, type BookMapView } from '@trek/shared';
import { countryDetailShapes } from '../countryDetail';
import { COUNTRY_SHAPES, projectMercator, unprojectMercator } from '../countryShapes';
import { fitMapWindow, mapBows, mapWantsDetail, projectMapRoute, viewBox, type MapBox } from './mapFit';

/*
 * A map framed by hand (#3239): the window it shows as a projected box, moved
 * and zoomed in the inspector and stored as a view in degrees. Pure, so the
 * inspector only draws what these answer.
 */

const MIN_SPAN = 0.002;
const MAX_LAT = 85;

/** What the map shows by itself, fitted to its route: the box a hand-framed view starts from. */
function autoMapBox(el: BookMapElement): MapBox {
  const plain = { ...el, view: null };
  const route = projectMapRoute(plain);
  const drawLand = (el.source === 'vector' && el.showLand) || el.clip === 'country';
  const detail = countryDetailShapes(mapWantsDetail(plain, route) ? el.countries : []);
  const shapes = drawLand
    ? el.countries.map((code) => detail.get(code.toUpperCase()) ?? COUNTRY_SHAPES[code.toUpperCase()]).filter(Boolean)
    : [];
  const win = fitMapWindow({
    el: plain,
    route,
    bows: mapBows(plain, route),
    shapes,
    cutToLand: el.clip === 'country' && shapes.length > 0,
    w: el.frame.w,
    h: el.frame.h,
  });
  return { minX: win.minX, minY: win.minY, maxX: win.maxX, maxY: win.maxY };
}

/** The box a map shows now: its own view, or the fitted one. */
export function currentMapBox(el: BookMapElement): MapBox {
  return el.view ? viewBox(el.view) : autoMapBox(el);
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A projected box as a view the schema takes: west to east at most once round, inside the poles. */
export function boxToView(box: MapBox): BookMapView {
  const top = projectMercator(0, MAX_LAT).y;
  const bottom = projectMercator(0, -MAX_LAT).y;
  const minY = clamp(box.minY, top, bottom - MIN_SPAN);
  const maxY = clamp(box.maxY, minY + MIN_SPAN, bottom);
  const span = clamp(box.maxX - box.minX, MIN_SPAN, 360);
  const west = clamp((box.minX + box.maxX - span) / 2, -180, MAX_BOOK_VIEW_LNG - span);
  const east = Math.min(west + span, MAX_BOOK_VIEW_LNG);
  const nw = unprojectMercator(west, minY);
  const se = unprojectMercator(east, maxY);
  return { west: nw.lng, north: nw.lat, east: se.lng, south: se.lat };
}

/** The same box seen closer (factor above 1) or from further away, around its middle. */
export function zoomBox(box: MapBox, factor: number): MapBox {
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  const hw = Math.max((box.maxX - box.minX) / 2 / factor, MIN_SPAN);
  const hh = Math.max((box.maxY - box.minY) / 2 / factor, MIN_SPAN);
  return { minX: cx - hw, maxX: cx + hw, minY: cy - hh, maxY: cy + hh };
}

/** The box moved by a share of its own width and height. */
export function moveBox(box: MapBox, dx: number, dy: number): MapBox {
  const w = box.maxX - box.minX;
  const h = box.maxY - box.minY;
  return { minX: box.minX + dx * w, maxX: box.maxX + dx * w, minY: box.minY + dy * h, maxY: box.maxY + dy * h };
}
