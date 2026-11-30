import {
  MAX_PATH_POINTS,
  MAX_PATH_SEGMENTS,
  bookMapStopFor,
  refreshPatch,
  type BookElement,
  type BookMapElement,
  type BookMapView,
  type JourneyStats,
} from '@trek/shared';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Minus, Plus } from 'lucide-react';
import { useRef, useState, type PointerEvent } from 'react';
import { useTranslation } from '../../i18n';
import { Choice, Line, Section } from './StudioControls';
import { TravelElementView } from './TravelElements';
import { boxToView, currentMapBox, moveBox, zoomBox } from './travel/mapViewEdit';

type T = (key: string, params?: Record<string, string | number>) => string;
type Kind = 'journey' | 'trip' | 'country' | 'day' | 'stop';
interface Parts {
  tripId: number | null;
  country: string | null;
  dayDate: string | null;
  stop: BookMapElement['stop'];
}

const NONE: Parts = { tripId: null, country: null, dayDate: null, stop: null };

function kindOf(el: BookMapElement): Kind {
  if (el.stop) return 'stop';
  if (el.dayDate) return 'day';
  if (el.country) return 'country';
  return el.tripId != null ? 'trip' : 'journey';
}

/** The days the route passes through, in order. */
function daysOf(stats: JourneyStats): string[] {
  const days = stats.points.map((p) => p.date?.slice(0, 10)).filter((date): date is string => !!date);
  return [...new Set(days)].sort((a, b) => a.localeCompare(b));
}

/**
 * What a map is of (#3024, #3239): the whole journey, one trip, one country,
 * one day or one stop. Picking one re-cuts the route on the spot with the
 * engine's own refresh, so the map is what a newly placed map of that scope
 * would be, and a later refresh keeps it to that scope.
 */
export function MapScopeSection({
  el,
  set,
  t,
  stats,
  journeyPath,
}: {
  el: BookMapElement;
  set: (patch: Partial<BookElement>) => void;
  t: T;
  stats: JourneyStats | null;
  journeyPath: [number, number][][];
}) {
  const { locale } = useTranslation();
  if (!stats || stats.points.length === 0) return null;
  const trips = stats.trips.filter((trip) => trip.points > 0);
  const days = daysOf(stats);
  const stops = stats.points.filter((p) => p.entryId != null);
  const kind = kindOf(el);

  const apply = (parts: Parts) => {
    const whole = parts.tripId == null && !parts.country && !parts.dayDate && !parts.stop;
    set({
      ...refreshPatch({ ...el, ...parts } as BookElement, stats),
      ...parts,
      // The recorded way belongs to the whole journey; the roads went with the old legs.
      path: whole ? journeyPath.slice(0, MAX_PATH_SEGMENTS).map((seg) => seg.slice(0, MAX_PATH_POINTS)) : [],
      roads: [],
    } as Partial<BookElement>);
  };

  const pickKind = (next: Kind) => {
    if (next === kind) return;
    if (next === 'journey') apply(NONE);
    else if (next === 'trip' && trips[0]) apply({ ...NONE, tripId: trips[0].id });
    else if (next === 'country' && stats.countries[0]) apply({ ...NONE, country: stats.countries[0].code });
    else if (next === 'day' && days[0]) apply({ ...NONE, dayDate: days[0] });
    else if (next === 'stop' && stops[0]?.entryId != null) {
      const stop = bookMapStopFor(stats, [], stops[0].entryId);
      if (stop) apply({ ...NONE, stop });
    }
  };

  const dayLabel = (day: string) =>
    new Date(`${day}T00:00:00`).toLocaleDateString(locale || undefined, { day: 'numeric', month: 'short' });

  const kinds: { value: Kind; label: string }[] = [
    { value: 'journey', label: t('journey.studio.mapWholeJourney') },
    ...(trips.length > 1 ? [{ value: 'trip' as const, label: t('journey.studio.mapScopeTrip') }] : []),
    ...(stats.countries.length > 0 ? [{ value: 'country' as const, label: t('journey.studio.mapScopeCountry') }] : []),
    ...(days.length > 0 ? [{ value: 'day' as const, label: t('journey.studio.mapScopeDay') }] : []),
    ...(stops.length > 0 ? [{ value: 'stop' as const, label: t('journey.studio.mapScopeStop') }] : []),
  ];

  return (
    <Section label={t('journey.studio.mapScope')}>
      <Choice value={kind} options={kinds} onPick={pickKind} ariaLabel={t('journey.studio.mapScope')} />
      {/* The one it is of, when there is more than one to choose from. */}
      <div className="mt-2 max-h-[132px] overflow-y-auto">
        {kind === 'trip' && trips.length > 1 && (
          <Choice
            value={el.tripId ?? 0}
            options={trips.map((trip) => ({ value: trip.id, label: trip.title || t('journey.studio.untitled') }))}
            onPick={(tripId) => apply({ ...NONE, tripId })}
          />
        )}
        {kind === 'country' && stats.countries.length > 1 && (
          <Choice
            value={el.country ?? ''}
            options={stats.countries.map((c) => ({ value: c.code, label: c.name }))}
            onPick={(country) => apply({ ...NONE, country })}
          />
        )}
        {kind === 'day' && days.length > 1 && (
          <Choice
            value={el.dayDate ?? ''}
            options={days.map((day) => ({ value: day, label: dayLabel(day) }))}
            onPick={(dayDate) => apply({ ...NONE, dayDate })}
          />
        )}
        {kind === 'stop' && stops.length > 1 && (
          <Choice
            value={el.stop?.entryId ?? 0}
            options={stops.map((p) => ({ value: p.entryId ?? 0, label: p.label }))}
            onPick={(entryId) => {
              const stop = bookMapStopFor(stats, [], entryId);
              if (stop) apply({ ...NONE, stop });
            }}
          />
        )}
      </div>
    </Section>
  );
}

const NUDGE = 0.15;
const ZOOM = 1.4;

function MapDragPreview({ el, onCommit }: { el: BookMapElement; onCommit: (view: BookMapView) => void }) {
  const [preview, setPreview] = useState<BookMapView | null>(null);
  const drag = useRef<{ x: number; y: number; box: ReturnType<typeof currentMapBox> } | null>(null);
  const viewAt = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    const { clientWidth, clientHeight } = event.currentTarget;
    if (!start || clientWidth === 0 || clientHeight === 0) return null;
    return boxToView(
      moveBox(start.box, (start.x - event.clientX) / clientWidth, (start.y - event.clientY) / clientHeight)
    );
  };

  return (
    <div
      aria-hidden="true"
      className="relative mt-2 max-w-56 cursor-grab touch-none overflow-hidden rounded-lg border border-edge active:cursor-grabbing"
      style={{ aspectRatio: el.frame.w / el.frame.h }}
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, y: event.clientY, box: currentMapBox(el) };
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) setPreview(viewAt(event));
      }}
      onPointerUp={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const view = viewAt(event);
        drag.current = null;
        setPreview(null);
        if (view) onCommit(view);
      }}
      onLostPointerCapture={() => {
        drag.current = null;
        setPreview(null);
      }}
    >
      <TravelElementView
        el={{ ...el, id: `${el.id}-framing-preview`, view: preview ?? el.view, source: 'vector' }}
        frameStyle={{ width: '100%', height: '100%', pointerEvents: 'none' }}
      />
    </div>
  );
}

/**
 * The window a map shows (#3239): fitted to its route by itself, or framed by
 * hand, nudged and zoomed in steps from what it showed. Back to automatic
 * forgets the hand-framed view.
 */
export function MapViewLine({ el, set, t }: { el: BookMapElement; set: (patch: Partial<BookElement>) => void; t: T }) {
  const own = !!el.view;
  const setView = (view: BookMapView) => set({ view } as Partial<BookElement>);
  const change = (step: (box: ReturnType<typeof currentMapBox>) => ReturnType<typeof currentMapBox>) =>
    setView(boxToView(step(currentMapBox(el))));

  const nudges = [
    { label: t('journey.studio.mapViewLeft'), icon: ArrowLeft, run: () => change((b) => moveBox(b, -NUDGE, 0)) },
    { label: t('journey.studio.mapViewUp'), icon: ArrowUp, run: () => change((b) => moveBox(b, 0, -NUDGE)) },
    { label: t('journey.studio.mapViewDown'), icon: ArrowDown, run: () => change((b) => moveBox(b, 0, NUDGE)) },
    { label: t('journey.studio.mapViewRight'), icon: ArrowRight, run: () => change((b) => moveBox(b, NUDGE, 0)) },
    { label: t('journey.studio.zoomOut'), icon: Minus, run: () => change((b) => zoomBox(b, 1 / ZOOM)) },
    { label: t('journey.studio.zoomIn'), icon: Plus, run: () => change((b) => zoomBox(b, ZOOM)) },
  ];

  return (
    <>
      <Line label={t('journey.studio.mapView')}>
        <Choice
          value={own ? 'own' : 'auto'}
          options={[
            { value: 'auto' as const, label: t('journey.studio.folioAuto') },
            { value: 'own' as const, label: t('journey.studio.mapViewOwn') },
          ]}
          onPick={(v) => {
            if (v === 'auto') set({ view: null } as Partial<BookElement>);
            else if (!own) change((b) => b);
          }}
        />
      </Line>
      {own && (
        <>
          <MapDragPreview el={el} onCommit={setView} />
          <div className="st-row mt-2">
            {nudges.map(({ label, icon: Icon, run }) => (
              <button key={label} type="button" className="st-chip" aria-label={label} title={label} onClick={run}>
                <Icon size={13} />
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
