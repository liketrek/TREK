import { useEffect, useMemo, useRef, useState } from 'react'
import { type RouteProfileKey } from './RouteCalculator'
import {
  assembleTripRoute, keptTripAnswers, planTripRoute, routeTripLegs, summariseTripRoute,
  type TripRouteAnswers, type TripRouteSummary,
} from './tripRouteGeometry'
import { useSettingsStore } from '../../store/settingsStore'
import { useTripAddonEnabled } from '../../store/tripAddonsStore'
import type { RoadtripVia } from '@trek/shared'
import type { Accommodation, AssignmentsMap, Day, Place, Reservation } from '../../types'
import type { TourStageStops } from './dayTourProjection'

export type { TripOverviewDay, TripRouteSummary } from './tripRouteGeometry'

export interface TripRouteOverview extends TripRouteSummary {
  /** True until every leg has answered — the totals are a partial sum until then. */
  loading: boolean
}

/** The overview as the planner reads it: also whether the trip has any stop to route at all. */
type PlannedTripRouteOverview = TripRouteOverview & { hasPlannedRoute: boolean }

const EMPTY: TripRouteOverview = { ...summariseTripRoute([]), loading: false }
const EMPTY_PLACES: Place[] = []

/** The road trip's vias and the stored day lists their anchors count in. */
interface TripRouteVias {
  storedAssignments: AssignmentsMap
  viasByDay: Record<number, RoadtripVia[]>
}

/**
 * Every travel day's route at once, each day in its own colour, with the trip's total
 * distance (#1736).
 *
 * The geometry is the day view's own — `buildDayRouteRuns` is the same builder
 * `useRouteCalculation` draws the selected day from, so a day looks identical whether
 * you are looking at it alone or at the whole trip. This hook is the React wrapper:
 * the planning and routing themselves live in `tripRouteGeometry`, so the PDF export
 * can draw the same trip without a component to hang a hook on. A road picked in the road
 * trip is drawn here too (#2580).
 */
export function useTripRouteOverview(
  tripId: number | null,
  days: Day[],
  assignments: AssignmentsMap,
  reservations: Reservation[],
  accommodations: Accommodation[],
  profile: RouteProfileKey,
  enabled: boolean,
  places: Place[] = EMPTY_PLACES,
  vias?: TripRouteVias,
  /** MDT-02: where the stages of the trip's multi-day tours run, so a day holding one draws that stage. */
  tourStageStops?: TourStageStops,
): PlannedTripRouteOverview {
  const optimizeFromAccommodation = useSettingsStore(s => s.settings.optimize_from_accommodation)
  const toursEnabled = useTripAddonEnabled(tripId, 'tours')
  // Leg text is formatted at compute time, so a km↔mi switch has to re-run (#1300).
  const distanceUnit = useSettingsStore(s => s.settings.distance_unit)
  const [result, setResult] = useState<TripRouteOverview>(EMPTY)
  const abortRef = useRef<AbortController | null>(null)
  // The map refits its camera whenever a NEW focusPoints array arrives, so the
  // array's identity is a camera command. A content edit — a place dropped onto
  // a day — re-plans the route, and if that published a fresh frame the map
  // would yank itself out from under the edit every time. A new frame is only
  // published when the overview is (re)activated or another trip loads; edits
  // while it is on reuse the reference and the camera stays where the user put it.
  const frameRef = useRef<{ tripId: number | null; points: [number, number][] } | null>(null)
  const wasEnabled = useRef(false)

  const storedAssignments = vias?.storedAssignments
  const viasByDay = vias?.viasByDay
  const plan = useMemo(
    () => (enabled
      ? planTripRoute({ days, assignments, reservations, accommodations, optimizeFromAccommodation, toursEnabled, places, storedAssignments, viasByDay, tourStageStops }, profile)
      : []),
    [enabled, days, assignments, reservations, accommodations, optimizeFromAccommodation, profile, toursEnabled, places, storedAssignments, viasByDay, tourStageStops],
  )

  // Only geometry and mode decide whether legs have to be fetched again: renaming a
  // place or editing its notes must not fire a routing round.
  const planKey = useMemo(
    () => plan.map(({ day, runs, tourLines }) => `${day.id}@${day.default_transport_mode ?? ''}:${runs
      .map(chunks => chunks.map(c => `${c.mode}>${c.waypoints.map(p => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join('|')}`).join('+'))
      .join('/')}:tours=${JSON.stringify(tourLines ?? [])}`).join(';'),
    [plan],
  )

  useEffect(() => {
    abortRef.current?.abort()
    if (!plan.length) {
      setResult(EMPTY)
      // Off (or nothing to draw): the next activation publishes a fresh frame.
      wasEnabled.current = false
      return
    }

    const controller = new AbortController()
    abortRef.current = controller

    // Reframe only on activation or a trip switch, never on a content edit (see
    // frameRef above).
    const reframe = frameRef.current === null || frameRef.current.tripId !== tripId || !wasEnabled.current
    wasEnabled.current = true

    // Published leg by leg: the legs go to the router one at a time with a pause between
    // them, so a cold trip takes a second per leg, and roads that fill in as they answer
    // read as progress where straight lines that all flip at once read as a hang.
    //
    // The frame is the exception. A fresh `focusPoints` array is what tells the map to
    // fit the camera, and a fit every second would take the map back from wherever the
    // reader has panned to. The frame set on the straight lines therefore holds while
    // the round answers; a reframe round ends on the routed roads (the two fits the
    // overview has always made on activation), an edit round ends on the frame it
    // started with and the camera never moves.
    let frame: [number, number][] = []
    const publish = (routed: TripRouteAnswers, loading: boolean): void => {
      if (controller.signal.aborted) return
      const next = summariseTripRoute(assembleTripRoute(plan, routed))
      if (!loading && reframe) frameRef.current = { tripId, points: next.focusPoints }
      setResult({ ...next, focusPoints: loading ? frame : frameRef.current!.points, loading })
    }

    // The roads this tab or the device already holds first, then straight lines for the
    // rest so the shape of the trip is on screen at once, then the router fills those in.
    // Drawn straight and read back one leg after another, a reopened trip filled in over
    // seconds as if it were routed again (#3228). The round counts as loading from the
    // start, while what is on screen stays until the kept roads are read.
    setResult(current => (current.loading ? current : { ...current, loading: true }))
    void keptTripAnswers(plan, { tripId, unit: distanceUnit }).then(kept => {
      if (controller.signal.aborted) return
      if (kept.every(runs => runs.every(chunks => chunks.every(Boolean)))) {
        publish(kept, false)
        return
      }
      const first = summariseTripRoute(assembleTripRoute(plan, kept))
      if (reframe) frameRef.current = { tripId, points: first.focusPoints }
      frame = frameRef.current!.points
      setResult({ ...first, focusPoints: frame, loading: true })
      return routeTripLegs(plan, { tripId, signal: controller.signal, unit: distanceUnit, kept, onAnswer: routed => publish(routed, true) })
        .then(routed => publish(routed, false))
    })

    return () => controller.abort()
    // planKey is derived from the same inputs as plan, so keying on the string is
    // equivalent while staying stable across unrelated renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey, tripId, distanceUnit])

  const hasPlannedRoute = plan.length > 0
  return useMemo(() => ({ ...result, hasPlannedRoute }), [result, hasPlannedRoute])
}
