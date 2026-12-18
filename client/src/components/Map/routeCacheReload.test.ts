import { renderHook, waitFor } from '@testing-library/react';
import { encodePolyline6 } from '@trek/shared';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildAssignment, buildDay, buildPlace } from '../../../tests/helpers/factories';
import { server } from '../../../tests/helpers/msw/server';
import type { AssignmentsMap, Settings } from '../../types';

const RELAY = '/api/routing/valhalla/route';
const FOSSGIS_OSRM = 'https://routing.openstreetmap.de/routed-car/route/v1/driving';
const OWN_OSRM = 'https://osrm.example.org';
const OWN_VALHALLA = 'https://valhalla.example.org';

type Point = { lat: number; lon: number };

/** Valhalla's trip through some points: one leg per pair. */
function valhallaTrip(points: Point[]) {
  const legs = points.slice(1).map((to, i) => ({
    shape: encodePolyline6([points[i], to]),
    summary: { length: 2, time: 300, has_toll: false, has_highway: false, has_ferry: false },
  }));
  return { trip: { legs, summary: { length: 2 * legs.length, time: 300 * legs.length } } };
}

/** OSRM's answer for a request's coordinates: one leg per pair. */
function osrmAnswer(coords: string) {
  const points = coords.split(';').map((pair) => pair.split(',').map(Number));
  const legs = points.slice(1).map(() => ({ distance: 1000, duration: 120 }));
  return {
    code: 'Ok',
    routes: [{ geometry: { coordinates: points }, distance: 1000 * legs.length, duration: 120 * legs.length, legs }],
    waypoints: points.map((location) => ({ location, distance: 0 })),
  };
}

/** Every routing host answering, the relay as `relay` says; each request is counted. */
function listen(relay: (locations: Point[]) => Response) {
  const asked: string[] = [];
  const valhalla =
    (name: string, answer: (locations: Point[]) => Response) =>
    async ({ request }: { request: Request }) => {
      asked.push(name);
      const body = (await request.json()) as { locations: Point[] };
      return answer(body.locations);
    };
  const osrm =
    (name: string) =>
    ({ params }: { params: Record<string, unknown> }) => {
      asked.push(name);
      return HttpResponse.json(osrmAnswer(String(params.coords)));
    };
  const ok = (locations: Point[]) => HttpResponse.json(valhallaTrip(locations));
  server.use(
    http.post(RELAY, valhalla('relay', relay)),
    http.post('https://valhalla1.openstreetmap.de/route', valhalla('fossgis-valhalla', ok)),
    http.post(`${OWN_VALHALLA}/route`, valhalla('own-valhalla', ok)),
    http.get(`${FOSSGIS_OSRM}/:coords`, osrm('fossgis-osrm')),
    http.get(`${OWN_OSRM}/route/v1/driving/:coords`, osrm('own-osrm'))
  );
  return asked;
}

let seed = 0;
/** A trip of three days with three stops each, at points no other test asked for. */
function freshTrip() {
  seed += 1;
  const days = [1, 2, 3].map((n) => buildDay({ id: seed * 10 + n, day_number: n }));
  const assignments: AssignmentsMap = {};
  for (const day of days) {
    assignments[String(day.id)] = [0, 1, 2].map((i) =>
      buildAssignment({
        day_id: day.id,
        order_index: i,
        place: buildPlace({ lat: 30 + seed / 10 + (day.day_number ?? 0) / 100, lng: 5 + i / 100 }),
      })
    );
  }
  return { days, assignments, reservations: [], accommodations: [], optimizeFromAccommodation: false };
}

/** A fresh page: every module, the routes in memory and the relay's rest start over; the device keeps its database. */
async function reload(settings: Partial<Settings>) {
  vi.resetModules();
  const { useSettingsStore } = await import('../../store/settingsStore');
  useSettingsStore.setState((st) => ({ settings: { ...st.settings, ...settings } }));
  return import('./tripRouteGeometry');
}

/** Lets the writes to the device cache, which nobody awaits, land. */
async function settle() {
  const { offlineDb } = await import('../../db/offlineDb');
  await offlineDb.routeCache.count();
  await new Promise((resolve) => setTimeout(resolve, 20));
}

afterEach(() => {
  vi.restoreAllMocks();
  // The relay's rest is kept on the device; each test starts from a relay never asked.
  localStorage.clear();
});

const PROVIDERS: [string, Partial<Settings>, (locations: Point[]) => Response][] = [
  ['the TREK services', {}, (locations) => HttpResponse.json(valhallaTrip(locations))],
  ['the TREK services, not set up here', {}, () => HttpResponse.json({ error: 'not available' }, { status: 503 })],
  ['the TREK services, too slow', {}, () => HttpResponse.json({ error: 'too slow' }, { status: 504 })],
  ['FOSSGIS', { routing_valhalla_provider: 'fossgis' }, () => HttpResponse.json({}, { status: 500 })],
  ['an own OSRM', { routing_base_url: OWN_OSRM }, () => HttpResponse.json({}, { status: 500 })],
  ['an own Valhalla', { valhalla_base_url: OWN_VALHALLA }, () => HttpResponse.json({}, { status: 500 })],
];

describe('a routed trip after a reload (#3228)', () => {
  it.each(PROVIDERS)(
    'RCR-001: with %s every day is drawn from the device without asking a router',
    async (_name, settings, relay) => {
      const asked = listen(relay);
      const trip = freshTrip();

      const first = await reload(settings);
      const plan = first.planTripRoute(trip, 'driving');
      const routed = await first.routeTripLegs(plan, { tripId: 1 });
      expect(routed.flat(2).every(Boolean)).toBe(true);
      expect(asked.length).toBeGreaterThan(0);
      await settle();

      asked.length = 0;
      const second = await reload(settings);
      const again = await second.routeTripLegs(second.planTripRoute(trip, 'driving'), { tripId: 1 });
      expect(again.flat(2).every(Boolean)).toBe(true);
      expect(asked).toEqual([]);
    },
    30_000
  );

  it('RCR-002: legs the device answers are not paced like requests, however long the device takes to read', async () => {
    // A reload empties the routes in memory, so every leg is read back from the device,
    // and on a page busy drawing the map such a read takes well past 60 ms. Paced as a
    // request, each leg then waited 1.1 s and the trip filled in as slowly as a cold one.
    const asked = listen((locations) => HttpResponse.json(valhallaTrip(locations)));
    const trip = freshTrip();
    const first = await reload({ routing_valhalla_provider: 'fossgis' });
    await first.routeTripLegs(first.planTripRoute(trip, 'driving'), { tripId: 1 });
    await settle();

    asked.length = 0;
    const second = await reload({ routing_valhalla_provider: 'fossgis' });
    const { routeCacheRepo } = await import('../../repo/routeCacheRepo');
    const read = routeCacheRepo.get.bind(routeCacheRepo);
    vi.spyOn(routeCacheRepo, 'get').mockImplementation(async (key, maxAgeMs) => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      return read(key, maxAgeMs);
    });
    const startedAt = performance.now();
    const again = await second.routeTripLegs(second.planTripRoute(trip, 'driving'), { tripId: 1 });

    expect(again.flat(2).every(Boolean)).toBe(true);
    expect(asked).toEqual([]);
    expect(performance.now() - startedAt).toBeLessThan(1000);
  }, 30_000);

  const REFUSING: [string, Partial<Settings>, (locations: Point[]) => Response][] = [
    PROVIDERS[1],
    [
      'the TREK services, over their allowance',
      {},
      () => HttpResponse.json({ error: 'slow down' }, { status: 429, headers: { 'Retry-After': '600' } }),
    ],
  ];

  it.each(REFUSING)(
    'RCR-003: with %s a new tab does not put a day to the relay again while it rests',
    async (_name, settings, relay) => {
      // The relay said no for this instance, not for one tab. Kept for the tab alone, a new
      // tab or a reopened app asked it again and the next day waited for the refusal.
      const asked = listen(relay);
      const first = await reload(settings);
      await first.routeTripLegs(first.planTripRoute(freshTrip(), 'driving'), { tripId: 1 });
      expect(asked.filter((name) => name === 'relay')).toHaveLength(1);
      await settle();

      asked.length = 0;
      sessionStorage.clear();
      const second = await reload(settings);
      const again = await second.routeTripLegs(second.planTripRoute(freshTrip(), 'driving'), { tripId: 1 });
      expect(again.flat(2).every(Boolean)).toBe(true);
      expect(asked.filter((name) => name === 'relay')).toEqual([]);
    },
    30_000
  );

  const ASKING: [string, Partial<Settings>, string][] = [
    ['the TREK services', {}, 'relay'],
    ['an own Valhalla', { valhalla_base_url: OWN_VALHALLA }, 'own-valhalla'],
    ['an own OSRM', { routing_base_url: OWN_OSRM }, 'own-osrm'],
  ];

  it.each(ASKING)(
    'RCR-004: with %s the days a router is asked for go out a request apart',
    async (_name, settings, host) => {
      // The other side of RCR-002: a leg that did go out keeps its pause, or the public
      // routers get a burst and answer 429 from the second request on.
      const at: number[] = [];
      const asked = listen((locations) => HttpResponse.json(valhallaTrip(locations)));
      const trip = freshTrip();
      const page = await reload(settings);
      const startedAt = performance.now();
      await page.routeTripLegs(page.planTripRoute(trip, 'driving'), {
        tripId: 1,
        onProgress: (done) => {
          if (done > 0) at.push(performance.now() - startedAt);
        },
      });
      expect(asked).toEqual([host, host, host]);
      expect(at[1] - at[0]).toBeGreaterThanOrEqual(1000);
      expect(at[2] - at[1]).toBeGreaterThanOrEqual(1000);
    },
    30_000
  );

  it.each([
    ['the TREK services', {}],
    ['an own OSRM', { routing_base_url: OWN_OSRM }],
  ] as [string, Partial<Settings>][])(
    'RCR-005: with %s a round that reaches no router ends at once',
    async (_name, settings) => {
      // Offline, or a host that is not there: nothing went out, so nothing waits a pause.
      server.use(
        http.post(RELAY, () => HttpResponse.error()),
        http.get(`${FOSSGIS_OSRM}/:coords`, () => HttpResponse.error()),
        http.get(`${OWN_OSRM}/route/v1/driving/:coords`, () => HttpResponse.error())
      );
      const page = await reload(settings);
      const startedAt = performance.now();
      await page.routeTripLegs(page.planTripRoute(freshTrip(), 'driving'), { tripId: 1 });
      expect(performance.now() - startedAt).toBeLessThan(1000);
    },
    30_000
  );
});

describe('a reopened trip draws its kept roads at once (#3228)', () => {
  it.each(PROVIDERS)(
    'RCR-006: with %s the whole trip opens on its roads, never on straight lines',
    async (_name, settings, relay) => {
      // The legs were on the device and no router was asked, yet the overview drew every
      // day straight first and read the legs back one after another, so the trip still
      // redrew itself over a few seconds after every reload.
      const asked = listen(relay);
      const trip = freshTrip();
      const first = await reload(settings);
      await first.routeTripLegs(first.planTripRoute(trip, 'driving'), { tripId: 1 });
      await settle();

      asked.length = 0;
      await reload(settings);
      const { useTripRouteOverview } = await import('./useTripRouteOverview');
      const seen: { lines: number; unrouted: number; loading: boolean }[] = [];
      const { result } = renderHook(() => {
        const overview = useTripRouteOverview(1, trip.days, trip.assignments, [], [], 'driving', true);
        seen.push({ lines: overview.lines.length, unrouted: overview.unroutedLegs ?? 0, loading: overview.loading });
        return overview;
      });
      await waitFor(() => expect(result.current.lines.length).toBe(3));
      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(asked).toEqual([]);
      expect(result.current.unroutedLegs).toBe(0);
      expect(seen.filter((frame) => frame.lines > 0 && frame.unrouted > 0)).toEqual([]);
    },
    30_000
  );

  it.each(PROVIDERS)(
    'RCR-007: with %s a day opens on its roads, never on straight lines',
    async (_name, settings, relay) => {
      const asked = listen(relay);
      const trip = freshTrip();
      const day = trip.days[1];
      const first = await reload(settings);
      await first.routeTripLegs(first.planTripRoute(trip, 'driving'), { tripId: 1 });
      await settle();

      asked.length = 0;
      await reload(settings);
      const { useTripStore } = await import('../../store/tripStore');
      useTripStore.setState({ days: trip.days, assignments: trip.assignments, reservations: [] } as never);
      const { useRouteCalculation } = await import('../../hooks/useRouteCalculation');
      const seen: { drawn: boolean; legs: number }[] = [];
      const { result } = renderHook(() => {
        const route = useRouteCalculation({ assignments: trip.assignments }, day.id);
        seen.push({ drawn: !!route.route?.length, legs: route.routeSegments.length });
        return route;
      });
      await waitFor(() => expect(result.current.routeSegments).toHaveLength(2));

      expect(asked).toEqual([]);
      // A frame with lines but no legs is the straight-line stand-in.
      expect(seen.filter((frame) => frame.drawn && frame.legs === 0)).toEqual([]);
    },
    30_000
  );
});
