import type mapboxgl from 'mapbox-gl';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../i18n';
import { focusedLegOf, useRouteLegFocusStore } from '../../store/routeLegFocusStore';
import { focusDayLeg, isDayLegHit, LEG_HIT_LAYER_ID, selectDayTour, setDayLegs, setDayTours } from './dayLineLayers';
import './dayLines.css';
import { canHover, legLabelElement, TOUR_POINTS_ZOOM, tourMarkHtml } from './dayLineStyle';
import type { DayLegLine, DayTourTrack } from './dayMapLines';
import { resetMapCursor } from './glMapTeardown';
import { GPX_HIT_LAYER_ID } from './gpxTrackLayers';
import { useReleaseLostLeg } from './useLegFocus';

/** What the hook takes of the map library, handed in as the other GL overlays do. */
interface GlLibrary {
  Marker: new (options: { element: HTMLElement; anchor: 'center' }) => mapboxgl.Marker;
  Popup: new (options: mapboxgl.PopupOptions) => mapboxgl.Popup;
}

interface DayLines {
  legs: readonly DayLegLine[] | undefined;
  tours: readonly DayTourTrack[] | undefined;
  selectedPlaceId: number | null;
}

const NO_LEGS: readonly DayLegLine[] = [];
const NO_TOURS: readonly DayTourTrack[] = [];

/** Writes the leg's figures into the card, or takes the card away where there are none to show. */
function fillCard(popup: mapboxgl.Popup, leg: DayLegLine | undefined): boolean {
  const content = leg ? legLabelElement(leg) : null;
  if (content) popup.setDOMContent(content);
  else popup.remove();
  return content !== null;
}

/** The leg under the pointer lights up with its two stops and its figures; a click keeps it. */
function useLegPointer(
  mapRef: { current: mapboxgl.Map | null },
  mapReady: boolean,
  gl: GlLibrary | null | undefined,
  legs: readonly DayLegLine[]
): void {
  const legsRef = useRef(legs);
  const cardRef = useRef<{ popup: mapboxgl.Popup; key: string } | null>(null);
  useEffect(() => {
    legsRef.current = legs;
    const card = cardRef.current;
    if (!card) return;
    const leg = legs.find((item) => item.key === card.key);
    if (!fillCard(card.popup, leg)) cardRef.current = null;
  }, [legs]);
  useReleaseLostLeg(legs);
  const active = legs.length > 0;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !gl || !active) return undefined;
    const { setHovered, pin } = useRouteLegFocusStore.getState();
    const popup = new gl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 14,
      maxWidth: '280px',
      className: 'trek-map-popup',
    });
    const show = (key: string, at: mapboxgl.LngLat) => {
      const leg = legsRef.current.find((item) => item.key === key);
      if (!fillCard(popup, leg)) {
        cardRef.current = null;
        return;
      }
      popup.setLngLat(at).addTo(map);
      cardRef.current = { popup, key };
    };
    const hide = () => {
      popup.remove();
      cardRef.current = null;
    };
    const onPin = (event: mapboxgl.MapMouseEvent) => {
      const target = event.originalEvent?.target;
      return target instanceof Element && !!target.closest('.mapboxgl-marker, .maplibregl-marker');
    };
    const onLeave = () => {
      resetMapCursor(map);
      setHovered(null);
      hide();
    };
    const onMove = (event: mapboxgl.MapMouseEvent) => {
      const key: unknown = event.features?.[0]?.properties?.leg;
      if (typeof key !== 'string' || !canHover()) return;
      if (onPin(event)) {
        onLeave();
        return;
      }
      map.getCanvas().style.cursor = 'pointer';
      setHovered(key);
      show(key, event.lngLat);
    };
    const onClick = (event: mapboxgl.MapMouseEvent) => {
      if (onPin(event)) return;
      if (!isDayLegHit(map, event.point)) {
        pin(null);
        hide();
        return;
      }
      const key: unknown = map.queryRenderedFeatures(event.point, { layers: [LEG_HIT_LAYER_ID] })[0]?.properties?.leg;
      if (typeof key !== 'string') return;
      pin(key);
      // A finger has no hover: the tap is what shows the figures, and the second one puts them away.
      if (useRouteLegFocusStore.getState().pinned === key) show(key, event.lngLat);
      else hide();
    };
    map.on('mousemove', LEG_HIT_LAYER_ID, onMove);
    map.on('mouseleave', LEG_HIT_LAYER_ID, onLeave);
    map.on('click', onClick);
    return () => {
      map.off('mousemove', LEG_HIT_LAYER_ID, onMove);
      map.off('mouseleave', LEG_HIT_LAYER_ID, onLeave);
      map.off('click', onClick);
      onLeave();
      pin(null);
    };
  }, [active, gl, mapReady, mapRef]);
}

/** The turn and the points of the day's tours, as HTML so their names read alike on every basemap. */
function useTourMarks(
  mapRef: { current: mapboxgl.Map | null },
  mapReady: boolean,
  gl: GlLibrary | null | undefined,
  tours: readonly DayTourTrack[],
  selectedPlaceId: number | null
): void {
  const { t } = useTranslation();
  const [close, setClose] = useState(false);
  const active = tours.length > 0;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !active) return undefined;
    const read = () => setClose(map.getZoom() >= TOUR_POINTS_ZOOM);
    read();
    map.on('zoomend', read);
    return () => {
      map.off('zoomend', read);
    };
  }, [active, mapReady, mapRef]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !gl) return undefined;
    const markers = tours.flatMap((tour) => {
      if (!close && tour.placeId !== selectedPlaceId) return [];
      const marks = [
        ...tour.points.map((point) => ({ point, kind: 'point' as const })),
        ...(tour.turn ? [{ point: tour.turn, kind: 'turn' as const }] : []),
      ];
      return marks.map(({ point, kind }) => {
        const element = document.createElement('div');
        element.style.pointerEvents = 'none';
        element.innerHTML = tourMarkHtml(point, kind, tour.color, t);
        return new gl.Marker({ element, anchor: 'center' }).setLngLat([point.lng, point.lat]).addTo(map);
      });
    });
    return () => markers.forEach((marker) => marker.remove());
  }, [close, gl, mapReady, mapRef, selectedPlaceId, t, tours]);
}

/**
 * The selected day's legs and tours on the Mapbox/MapLibre map (the Leaflet map draws
 * them in DayLinesLeaflet). A rebuilt map starts without the layers and gets them again.
 */
export function useDayLinesGL(
  mapRef: { current: unknown },
  mapReady: boolean,
  gl: GlLibrary | null | undefined,
  { legs = NO_LEGS, tours = NO_TOURS, selectedPlaceId }: DayLines
): void {
  const ref = mapRef as { current: mapboxgl.Map | null };
  const focused = useRouteLegFocusStore(focusedLegOf);
  const shown = focused !== null && legs.some((leg) => leg.key === focused) ? focused : null;
  useEffect(() => {
    if (ref.current && mapReady) setDayLegs(ref.current, legs);
  }, [legs, mapReady, ref]);
  useEffect(() => {
    if (ref.current && mapReady && legs.length > 0) focusDayLeg(ref.current, shown);
  }, [legs, mapReady, ref, shown]);
  useEffect(() => {
    if (ref.current && mapReady) setDayTours(ref.current, tours, GPX_HIT_LAYER_ID);
  }, [mapReady, ref, tours]);
  useEffect(() => {
    if (ref.current && mapReady && tours.length > 0) selectDayTour(ref.current, selectedPlaceId);
  }, [mapReady, ref, selectedPlaceId, tours]);
  useLegPointer(ref, mapReady, gl, legs);
  useTourMarks(ref, mapReady, gl, tours, selectedPlaceId);
}
