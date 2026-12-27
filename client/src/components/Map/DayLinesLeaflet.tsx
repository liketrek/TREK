import L from 'leaflet';
import { useEffect, useMemo, useState } from 'react';
import { Marker, Polyline, useMap, useMapEvents } from 'react-leaflet';
import { useTranslation } from '../../i18n';
import { focusedLegOf, useRouteLegFocusStore } from '../../store/routeLegFocusStore';
import { frameLine, frameLng } from '../../utils/lngFrame';
import './dayLines.css';
import {
  ARROW_SIZE,
  ARROW_SPACING,
  ARROWS_ZOOM,
  arrowSvg,
  atZoom,
  canHover,
  DIMMED,
  LANE_GAP,
  LANE_SCALE,
  legLabelElement,
  LIFTED,
  LINE_SCALE,
  RIM,
  TOUR_POINTS_ZOOM,
  tourMarkHtml,
  WALK_STEP,
  WIDTH,
  type ArrowKind,
} from './dayLineStyle';
import type { DayLegLine, DayTourTrack } from './dayMapLines';
import { useLngFrame } from './lngFrameContext';
import { arrowsAlong, offsetLine } from './offsetLine';
import { laneOffset, type LaneSection, type LatLng } from './routeLanes';
import { useReleaseLostLeg } from './useLegFocus';

/** Leaflet counts its zoom on 256 px tiles, one step further in than the GL maps the shared zooms are given for. */
const GL_ZOOM_STEP = 1;
const ROUND = { lineCap: 'round', lineJoin: 'round' } as const;

interface DrawnSection {
  positions: LatLng[];
  arrows: { at: LatLng; angle: number }[];
}

function draw(map: L.Map, view: L.LatLngBounds, sections: readonly LaneSection[]): DrawnSection[] {
  const zoom = map.getZoom();
  const glZoom = zoom - GL_ZOOM_STEP;
  const seen = L.bounds(map.project(view.getNorthWest(), zoom), map.project(view.getSouthEast(), zoom));
  const toLatLng = ({ x, y }: { x: number; y: number }): LatLng => {
    const { lat, lng } = map.unproject([x, y], zoom);
    return [lat, lng];
  };
  return sections.map(({ coords, lane }) => {
    const offset = laneOffset(lane, LANE_GAP) * atZoom(LANE_SCALE, glZoom);
    const line = offsetLine(
      coords.map(([lat, lng]) => map.project([lat, lng], zoom)),
      offset
    );
    const arrows = glZoom < ARROWS_ZOOM ? [] : arrowsAlong(line, ARROW_SPACING, ({ x, y }) => seen.contains([x, y]));
    return {
      positions: offset === 0 ? coords : line.map(toLatLng),
      arrows: arrows.map((arrow) => ({ at: toLatLng(arrow), angle: arrow.angle })),
    };
  });
}

/** How much of their width the lines have at the zoom shown. */
const useLineScale = () => atZoom(LINE_SCALE, useMap().getZoom() - GL_ZOOM_STEP);

/** The sections moved into their lanes for the zoom shown, with the arrows in view; redone when the map rests. */
function useDrawnSections(lines: readonly { sections: LaneSection[] }[]): DrawnSection[][] {
  const map = useMap();
  const frame = useLngFrame();
  const [view, setView] = useState(() => map.getBounds());
  useMapEvents({ moveend: () => setView(map.getBounds()) });
  return useMemo(
    () =>
      lines.map(({ sections }) =>
        draw(
          map,
          view,
          sections.map((section) => ({ ...section, coords: frameLine(frame, section.coords) }))
        )
      ),
    [frame, lines, map, view]
  );
}

function Arrows({ sections, kind, color }: { sections: readonly DrawnSection[]; kind: ArrowKind; color: string }) {
  return sections.flatMap(({ arrows }, i) =>
    arrows.map(({ at, angle }) => (
      <Marker
        key={`${i}:${at[0]}:${at[1]}`}
        position={at}
        interactive={false}
        keyboard={false}
        // Under every pin: an arrow belongs to the line, not to the places on it.
        zIndexOffset={-2000}
        icon={L.divIcon({
          className: '',
          html: `<div style="transform:rotate(${angle}deg);width:${ARROW_SIZE}px;height:${ARROW_SIZE}px">${arrowSvg(kind, color)}</div>`,
          iconSize: [ARROW_SIZE, ARROW_SIZE],
          iconAnchor: [ARROW_SIZE / 2, ARROW_SIZE / 2],
        })}
      />
    ))
  );
}

/** One leg under the pointer: it lights up with its two stops and its figures, and a click keeps it. */
function LegHitBand({ leg, sections }: { leg: DayLegLine; sections: readonly DrawnSection[] }) {
  const map = useMap();
  const label = useMemo(
    () => L.tooltip({ direction: 'top', offset: [0, -8], opacity: 1, className: 'map-tooltip' }),
    []
  );
  useEffect(() => () => void label.remove(), [label]);
  useEffect(() => {
    if (!map.hasLayer(label)) return;
    const content = legLabelElement(leg);
    if (content) label.setContent(content);
    else label.remove();
  }, [label, leg, map]);
  const show = (at: L.LatLng) => {
    const content = legLabelElement(leg);
    if (content) label.setContent(content).setLatLng(at).addTo(map);
  };
  const { setHovered, pin } = useRouteLegFocusStore.getState();
  return sections.map(({ positions }, i) => (
    <Polyline
      key={i}
      positions={positions}
      bubblingMouseEvents={false}
      pathOptions={{ ...ROUND, color: 'transparent', opacity: 0, weight: WIDTH.hit }}
      eventHandlers={{
        mouseover: () => {
          if (canHover()) setHovered(leg.key);
        },
        mousemove: (event: L.LeafletMouseEvent) => {
          if (canHover()) show(event.latlng);
        },
        mouseout: () => {
          setHovered(null);
          label.remove();
        },
        click: (event: L.LeafletMouseEvent) => {
          event.originalEvent.stopPropagation();
          pin(leg.key);
          if (useRouteLegFocusStore.getState().pinned === leg.key) show(event.latlng);
          else label.remove();
        },
      }}
    />
  ));
}

/** The day's legs beside each other where they share a road, as useDayLinesGL draws them on the GL maps. */
export function DayLegLines({ legs }: { legs: readonly DayLegLine[] }) {
  const drawn = useDrawnSections(legs);
  const scale = useLineScale();
  const focused = useRouteLegFocusStore(focusedLegOf);
  const shown = legs.some((leg) => leg.key === focused) ? focused : null;
  const { setHovered, pin } = useRouteLegFocusStore.getState();
  useMapEvents({ click: () => pin(null) });
  useReleaseLostLeg(legs);
  useEffect(
    () => () => {
      setHovered(null);
      pin(null);
    },
    [setHovered, pin]
  );
  // The leg being looked at goes last, over the ones it shares its road with.
  const order = legs.map((leg, i) => ({ leg, sections: drawn[i] }));
  order.sort((a, b) => Number(a.leg.key === shown) - Number(b.leg.key === shown));
  return (
    <>
      {order.map(({ leg, sections }, i) => {
        const lifted = leg.key === shown;
        const opacity = shown === null || lifted ? 1 : DIMMED;
        const weight = (width: number) => (width + (lifted ? LIFTED : 0)) * scale;
        const paint = { ...ROUND, opacity };
        // A faded leg gives up its rim and its arrows, as on the GL maps.
        const rimmed = opacity === 1;
        const dots = `0.1 ${WALK_STEP * scale - 0.1}`;
        return [
          ...sections.map(({ positions }, at) => [
            rimmed && (
              <Polyline
                key={`${leg.key}:${i}:${at}:casing`}
                positions={positions}
                interactive={false}
                pathOptions={{
                  ...paint,
                  color: RIM,
                  weight: weight(leg.walks ? WIDTH.walkRim : WIDTH.casing),
                  dashArray: leg.walks ? dots : undefined,
                }}
              />
            ),
            // Walked, so dotted: the drive is the solid line (#2532).
            <Polyline
              key={`${leg.key}:${i}:${at}:line`}
              positions={positions}
              interactive={false}
              pathOptions={{
                ...paint,
                color: leg.color,
                weight: weight(leg.walks ? WIDTH.walk : WIDTH.line),
                dashArray: leg.walks ? dots : undefined,
              }}
            />,
          ]),
          rimmed && (
            <Arrows
              key={`${leg.key}:${i}:arrows`}
              sections={sections}
              kind={leg.walks ? 'badge' : 'drive'}
              color={leg.color}
            />
          ),
        ];
      })}
      {legs.map((leg, i) => (
        <LegHitBand key={`${leg.key}:${i}:hit`} leg={leg} sections={drawn[i]} />
      ))}
    </>
  );
}

/** The day's tours over their plain track: a dashed trail with its direction, its turn and its points. */
export function DayTourLines({
  tours,
  selectedPlaceId,
}: {
  tours: readonly DayTourTrack[];
  selectedPlaceId: number | null;
}) {
  const { t } = useTranslation();
  const map = useMap();
  const frame = useLngFrame();
  const drawn = useDrawnSections(tours);
  const scale = useLineScale();
  const close = map.getZoom() - GL_ZOOM_STEP >= TOUR_POINTS_ZOOM;
  return tours.map((tour, i) => {
    const wider = tour.placeId === selectedPlaceId ? LIFTED : 0;
    const marks =
      close || tour.placeId === selectedPlaceId
        ? [
            ...tour.points.map((point) => ({ point, kind: 'point' as const })),
            ...(tour.turn ? [{ point: tour.turn, kind: 'turn' as const }] : []),
          ]
        : [];
    return [
      ...drawn[i].map(({ positions }, at) => [
        <Polyline
          key={`${tour.placeId}:${at}:rim`}
          positions={positions}
          interactive={false}
          pathOptions={{ ...ROUND, color: RIM, opacity: 0.95, weight: (WIDTH.tourRim + wider) * scale }}
        />,
        <Polyline
          key={`${tour.placeId}:${at}:line`}
          positions={positions}
          interactive={false}
          pathOptions={{
            color: tour.color,
            lineCap: 'butt',
            lineJoin: 'round',
            opacity: 1,
            weight: (WIDTH.tour + wider) * scale,
            dashArray: `${10 * scale} ${4 * scale}`,
          }}
        />,
      ]),
      <Arrows key={`${tour.placeId}:arrows`} sections={drawn[i]} kind="badge" color={tour.color} />,
      ...marks.map(({ point, kind }) => (
        <Marker
          key={`${tour.placeId}:${kind}:${point.lat}:${point.lng}`}
          position={[point.lat, frameLng(frame, point.lng)]}
          interactive={false}
          keyboard={false}
          zIndexOffset={-1000}
          icon={L.divIcon({ className: '', html: tourMarkHtml(point, kind, tour.color, t), iconSize: [0, 0] })}
        />
      )),
    ];
  });
}
