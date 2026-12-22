import type mapboxgl from 'mapbox-gl';
import {
  ARROW_SPACING,
  arrowImage,
  ARROWS_ZOOM,
  DIMMED,
  LANE_GAP,
  LANES_CLOSED_ZOOM,
  LANES_OPEN_ZOOM,
  LEG_LINE,
  LIFTED,
  RIM,
  WIDTH,
  type ArrowKind,
} from './dayLineStyle';
import type { DayLegLine, DayTourTrack } from './dayMapLines';
import { laneOffset, type LaneSection } from './routeLanes';

const LEGS = 'trip-leg';
const TOURS = 'trip-day-tour';
export const LEG_HIT_LAYER_ID = 'trip-leg-hit';
/** The tracks' layers, which a day's legs go under. */
const TRACKS_LAYER_ID = 'trip-gpx-casing';

type Expression = mapboxgl.ExpressionSpecification;
type Filter = mapboxgl.FilterSpecification;

const ROUND = { 'line-cap': 'round', 'line-join': 'round' } as const;
const WALKED = ['==', ['get', 'walks'], true] as Filter;
const DRIVEN = ['!=', ['get', 'walks'], true] as Filter;

/** A lane's place beside the road, opening as the map comes closer. */
const LANE_OFFSET = [
  'interpolate',
  ['linear'],
  ['zoom'],
  LANES_CLOSED_ZOOM,
  0,
  LANES_OPEN_ZOOM,
  ['get', 'offset'],
] as Expression;

/** The same for an arrow, whose offset is a point: one per lane, as an array cannot be read off a feature. */
const ARROW_OFFSET = [
  'interpolate',
  ['linear'],
  ['zoom'],
  LANES_CLOSED_ZOOM,
  ['literal', [0, 0]],
  LANES_OPEN_ZOOM,
  [
    'match',
    ['get', 'lane'],
    ...[1, 2, 3, 4, -1, -2, -3, -4].flatMap((lane) => [lane, ['literal', [0, laneOffset(lane, LANE_GAP)]]]),
    ['literal', [0, 0]],
  ],
] as Expression;

/** `lifted` for the line being looked at, `rest` for the others. */
const byFocus = (property: string, value: string | number, lifted: number, rest: number) =>
  ['case', ['==', ['get', property], value], lifted, rest] as Expression;

const arrowId = (kind: ArrowKind, color: string) => `trek-arrow-${kind}-${color}`;

function addArrowImage(map: mapboxgl.Map, kind: ArrowKind, color: string): void {
  const id = arrowId(kind, color);
  if (map.hasImage(id)) return;
  const image = arrowImage(kind, color);
  if (image) map.addImage(id, image, { pixelRatio: 2 });
}

function addArrowLayer(map: mapboxgl.Map, id: string, source: string, before: string | undefined): void {
  map.addLayer(
    {
      id,
      type: 'symbol',
      source,
      minzoom: ARROWS_ZOOM,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': ARROW_SPACING,
        'icon-image': ['get', 'arrow'],
        'icon-offset': ARROW_OFFSET,
        'icon-rotation-alignment': 'map',
        'icon-keep-upright': false,
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    },
    before
  );
}

function sectionFeatures(sections: readonly LaneSection[], properties: Record<string, unknown>) {
  return sections.map(({ coords, lane }) => ({
    type: 'Feature' as const,
    properties: { ...properties, lane, offset: laneOffset(lane, LANE_GAP) },
    geometry: { type: 'LineString' as const, coordinates: coords.map(([lat, lng]) => [lng, lat]) },
  }));
}

function setLines(map: mapboxgl.Map, source: string, features: ReturnType<typeof sectionFeatures>): void {
  (map.getSource(source) as mapboxgl.GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features });
}

const EMPTY = { type: 'geojson' as const, data: { type: 'FeatureCollection' as const, features: [] } };

function addLegLayers(map: mapboxgl.Map): void {
  const before = map.getLayer(TRACKS_LAYER_ID) ? TRACKS_LAYER_ID : undefined;
  map.addSource(LEGS, EMPTY);
  const line = (id: string, filter: Filter, paint: mapboxgl.LineLayerSpecification['paint']) =>
    map.addLayer(
      { id, type: 'line', source: LEGS, filter, layout: ROUND, paint: { 'line-offset': LANE_OFFSET, ...paint } },
      before
    );
  line(`${LEGS}-casing`, DRIVEN, { 'line-color': RIM, 'line-width': WIDTH.casing });
  line(`${LEGS}-line`, DRIVEN, { 'line-color': LEG_LINE, 'line-width': WIDTH.line });
  // Walked, so dashed and without the casing: the drive is the solid line (#2532).
  line(`${LEGS}-walk`, WALKED, { 'line-color': LEG_LINE, 'line-width': WIDTH.walk, 'line-dasharray': [0.1, 2.2] });
  addArrowLayer(map, `${LEGS}-arrow`, LEGS, before);
  map.addLayer(
    {
      id: LEG_HIT_LAYER_ID,
      type: 'line',
      source: LEGS,
      layout: ROUND,
      paint: { 'line-color': LEG_LINE, 'line-opacity': 0, 'line-width': WIDTH.hit, 'line-offset': LANE_OFFSET },
    },
    before
  );
}

/** The day's legs into their source; the layers come with the first leg there is. */
export function setDayLegs(map: mapboxgl.Map, legs: readonly DayLegLine[]): void {
  if (!map.getSource(LEGS)) {
    if (legs.length === 0) return;
    addLegLayers(map);
  }
  if (legs.length > 0) {
    addArrowImage(map, 'drive', LEG_LINE);
    addArrowImage(map, 'badge', LEG_LINE);
  }
  setLines(
    map,
    LEGS,
    legs.flatMap(({ key, sections, walks }) =>
      sectionFeatures(sections, { leg: key, walks, arrow: arrowId(walks ? 'badge' : 'drive', LEG_LINE) })
    )
  );
}

/** One leg in full strength over the faded others, or all alike for null. */
export function focusDayLeg(map: mapboxgl.Map, key: string | null): void {
  if (!map.getLayer(`${LEGS}-line`)) return;
  const opacity = key === null ? 1 : byFocus('leg', key, 1, DIMMED);
  const widths = { casing: WIDTH.casing, line: WIDTH.line, walk: WIDTH.walk };
  for (const [part, width] of Object.entries(widths)) {
    map.setPaintProperty(`${LEGS}-${part}`, 'line-opacity', opacity);
    map.setPaintProperty(
      `${LEGS}-${part}`,
      'line-width',
      key === null ? width : byFocus('leg', key, width + LIFTED, width)
    );
    map.setLayoutProperty(`${LEGS}-${part}`, 'line-sort-key', key === null ? 0 : byFocus('leg', key, 1, 0));
  }
  map.setPaintProperty(`${LEGS}-arrow`, 'icon-opacity', opacity);
}

function addTourLayers(map: mapboxgl.Map, before: string | undefined): void {
  map.addSource(TOURS, EMPTY);
  // A trail on a light rim, broken in long dashes: walked for its own sake, neither the drive nor the way to a stop.
  map.addLayer(
    {
      id: `${TOURS}-rim`,
      type: 'line',
      source: TOURS,
      layout: ROUND,
      paint: { 'line-color': RIM, 'line-opacity': 0.95, 'line-width': WIDTH.tourRim, 'line-offset': LANE_OFFSET },
    },
    before
  );
  map.addLayer(
    {
      id: `${TOURS}-line`,
      type: 'line',
      source: TOURS,
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': WIDTH.tour,
        'line-dasharray': [3, 1],
        'line-offset': LANE_OFFSET,
      },
    },
    before
  );
  addArrowLayer(map, `${TOURS}-arrow`, TOURS, before);
}

/** The day's tours into their source, over the other tracks and under what takes the click on them. */
export function setDayTours(map: mapboxgl.Map, tours: readonly DayTourTrack[], hitLayerId: string): void {
  if (!map.getSource(TOURS)) {
    if (tours.length === 0) return;
    addTourLayers(map, map.getLayer(hitLayerId) ? hitLayerId : undefined);
  }
  for (const { color } of tours) addArrowImage(map, 'badge', color);
  setLines(
    map,
    TOURS,
    tours.flatMap(({ placeId, color, sections }) =>
      sectionFeatures(sections, { place_id: placeId, color, arrow: arrowId('badge', color) })
    )
  );
}

/** PR1-08 for a tour of the day: the picked one stands out. */
export function selectDayTour(map: mapboxgl.Map, placeId: number | null): void {
  if (!map.getLayer(`${TOURS}-line`)) return;
  const widths = { rim: WIDTH.tourRim, line: WIDTH.tour };
  for (const [part, width] of Object.entries(widths))
    map.setPaintProperty(
      `${TOURS}-${part}`,
      'line-width',
      placeId === null ? width : byFocus('place_id', placeId, width + LIFTED, width)
    );
}

/** Whether a click landed on a leg of the day, which keeps that leg instead of opening the map's own menu. */
export function isDayLegHit<Point>(map: unknown, point: Point): boolean {
  const gl = map as {
    getLayer?: (id: string) => unknown;
    queryRenderedFeatures?: (at: Point, options: { layers: string[] }) => unknown[];
  };
  if (!gl.getLayer?.(LEG_HIT_LAYER_ID) || !gl.queryRenderedFeatures) return false;
  return (gl.queryRenderedFeatures(point, { layers: [LEG_HIT_LAYER_ID] }) ?? []).length > 0;
}
