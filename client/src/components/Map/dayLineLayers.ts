import type mapboxgl from 'mapbox-gl';
import {
  ARROW_SPACING,
  arrowImage,
  ARROWS_ZOOM,
  DIMMED,
  LANE_GAP,
  LANE_SCALE,
  LIFTED,
  LINE_SCALE,
  RIM,
  WALK_STEP,
  WIDTH,
  type ArrowKind,
  type ZoomStops,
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

/** A paint value that follows the zoom through `stops`. */
const byZoom = (stops: ZoomStops, value: (scale: number) => unknown) =>
  ['interpolate', ['linear'], ['zoom'], ...stops.flatMap(([zoom, scale]) => [zoom, value(scale)])] as Expression;

/** A lane's place beside the road, opening as the map comes closer. */
const LANE_OFFSET = byZoom(LANE_SCALE, (scale) => ['*', ['get', 'offset'], scale]);

/** The same for an arrow, whose offset is a point: one per lane, as an array cannot be read off a feature. */
const ARROW_OFFSET = byZoom(LANE_SCALE, (scale) => [
  'match',
  ['get', 'lane'],
  ...[1, 2, 3, 4, -1, -2, -3, -4].flatMap((lane) => [lane, ['literal', [0, laneOffset(lane, LANE_GAP) * scale]]]),
  ['literal', [0, 0]],
]);

const lineWidth = (width: number) => byZoom(LINE_SCALE, (scale) => width * scale);

/** The width with the line being looked at lifted over the others. */
const liftedWidth = (width: number, property: string, value: string | number) =>
  byZoom(LINE_SCALE, (scale) => byFocus(property, value, (width + LIFTED) * scale, width * scale));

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
  line(`${LEGS}-casing`, DRIVEN, { 'line-color': RIM, 'line-width': lineWidth(WIDTH.casing) });
  line(`${LEGS}-line`, DRIVEN, { 'line-color': ['get', 'color'], 'line-width': lineWidth(WIDTH.line) });
  // Walked, so dotted, each dot on a rim of its own: the drive is the solid line (#2532).
  const dots = (width: number) => ({
    'line-width': lineWidth(width),
    'line-dasharray': [0.1, WALK_STEP / width - 0.1],
  });
  line(`${LEGS}-walkRim`, WALKED, { 'line-color': RIM, ...dots(WIDTH.walkRim) });
  line(`${LEGS}-walk`, WALKED, { 'line-color': ['get', 'color'], ...dots(WIDTH.walk) });
  addArrowLayer(map, `${LEGS}-arrow`, LEGS, before);
  map.addLayer(
    {
      id: LEG_HIT_LAYER_ID,
      type: 'line',
      source: LEGS,
      layout: ROUND,
      paint: { 'line-color': RIM, 'line-opacity': 0, 'line-width': WIDTH.hit, 'line-offset': LANE_OFFSET },
    },
    before
  );
}

const legArrow = (walks: boolean): ArrowKind => (walks ? 'badge' : 'drive');

/** The day's legs into their source; the layers come with the first leg there is. */
export function setDayLegs(map: mapboxgl.Map, legs: readonly DayLegLine[]): void {
  if (!map.getSource(LEGS)) {
    if (legs.length === 0) return;
    addLegLayers(map);
  }
  for (const { walks, color } of legs) addArrowImage(map, legArrow(walks), color);
  setLines(
    map,
    LEGS,
    legs.flatMap(({ key, sections, walks, color }) =>
      sectionFeatures(sections, { leg: key, walks, color, arrow: arrowId(legArrow(walks), color) })
    )
  );
}

/**
 * One leg in full strength over the faded others, or all alike for null. A faded leg gives up
 * its rim and its arrows: seen through each other they left a pattern of stripes.
 */
export function focusDayLeg(map: mapboxgl.Map, key: string | null): void {
  if (!map.getLayer(`${LEGS}-line`)) return;
  const fadedTo = (rest: number) => (key === null ? 1 : byFocus('leg', key, 1, rest));
  const { casing, line, walk, walkRim } = WIDTH;
  for (const [part, width] of Object.entries({ casing, line, walkRim, walk })) {
    const rim = part === 'casing' || part === 'walkRim';
    map.setPaintProperty(`${LEGS}-${part}`, 'line-opacity', fadedTo(rim ? 0 : DIMMED));
    map.setPaintProperty(
      `${LEGS}-${part}`,
      'line-width',
      key === null ? lineWidth(width) : liftedWidth(width, 'leg', key)
    );
    map.setLayoutProperty(`${LEGS}-${part}`, 'line-sort-key', key === null ? 0 : byFocus('leg', key, 1, 0));
  }
  map.setPaintProperty(`${LEGS}-arrow`, 'icon-opacity', fadedTo(0));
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
      paint: {
        'line-color': RIM,
        'line-opacity': 0.95,
        'line-width': lineWidth(WIDTH.tourRim),
        'line-offset': LANE_OFFSET,
      },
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
        'line-width': lineWidth(WIDTH.tour),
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
      placeId === null ? lineWidth(width) : liftedWidth(width, 'place_id', placeId)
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
