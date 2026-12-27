import type { TourWaypoint } from '@trek/shared';
import { describe, expect, it } from 'vitest';
import { buildAssignment, buildPlace } from '../../../tests/helpers/factories';
import type { Accommodation, RouteSegment } from '../../types';
import { LEG_COLORS, LEG_LINE } from './dayLineStyle';
import { dayLegLines, dayTourTrack, routeLegKey, tourLine, type TourLine } from './dayMapLines';
import { routedLegs, type DayRouteLeg } from './dayRoutePlan';
import type { LatLng } from './routeLanes';

const HOTEL: LatLng = [32.65, -16.9];
const A: LatLng = [32.66, -16.9];
const B: LatLng = [32.67, -16.9];

function straight(from: LatLng, to: LatLng): LatLng[] {
  return Array.from({ length: 21 }, (_, i) => [
    from[0] + ((to[0] - from[0]) * i) / 20,
    from[1] + ((to[1] - from[1]) * i) / 20,
  ]);
}

function leg(from: LatLng, to: LatLng, segment: Partial<RouteSegment> | null = {}, walks = false): DayRouteLeg {
  return {
    line: straight(from, to),
    walks,
    from,
    to,
    segment:
      segment &&
      ({ from, to, drivingText: '5 min', walkingText: '20 min', distanceText: '1.1 km', ...segment } as RouteSegment),
  };
}

const stop = (id: number, [lat, lng]: LatLng, order: number) =>
  buildAssignment({ id, day_id: 1, order_index: order, place: buildPlace({ id, name: `Stop ${id}`, lat, lng }) });
const stops = {
  assignments: [stop(1, A, 0), stop(2, B, 1), stop(3, A, 2)],
  places: [],
  accommodations: [{ place_lat: HOTEL[0], place_lng: HOTEL[1], place_name: 'Casa' } as Accommodation],
  toursEnabled: false,
};

describe('routedLegs', () => {
  it('FE-MAP-DAYLINES-001: cuts a road at its stops, ends included', () => {
    const road = [...straight(HOTEL, A), ...straight(A, B).slice(1)];
    const points = [HOTEL, A, B].map(([lat, lng]) => ({ lat, lng }));
    const [out, on] = routedLegs(road, points, true);
    expect(out).toMatchObject({ from: HOTEL, to: A, walks: true, segment: null });
    expect(out.line[0]).toEqual(HOTEL);
    expect(out.line[out.line.length - 1]).toEqual(on.line[0]);
    expect(on.line[on.line.length - 1]).toEqual(road[road.length - 1]);
    expect(routedLegs(road, points.slice(0, 2), false).map((leg) => leg.line)).toEqual([road]);
  });
});

describe('dayLegLines', () => {
  it('FE-MAP-DAYLINES-002: names a leg by the numbers of its pins, a place visited twice by the visit', () => {
    const lines = dayLegLines([leg(A, B), leg(B, A)], stops, true);
    expect(lines.map((line) => line.ends?.map((end) => end.name))).toEqual([
      ['1', '2'],
      ['2', '3'],
    ]);
    expect(lines[0].key).toBe(routeLegKey({ from: A, to: B }));
    expect(lines.map((line) => line.sections[0].lane)).toEqual([1, 1]);
  });

  it('FE-MAP-DAYLINES-003: names the hotel a day leaves from and leaves a nameless end out', () => {
    const [out, unknown] = dayLegLines(
      [leg(HOTEL, A, { hotelBookend: 'morning' }), leg([40, 5], [40.01, 5])],
      stops,
      true
    );
    expect(out.ends).toEqual([
      { kind: 'hotel', name: 'Casa' },
      { kind: 'stop', name: '1' },
    ]);
    expect(unknown.ends).toBeNull();
  });

  it('FE-MAP-DAYLINES-004: gives the figures of how the leg is travelled, and none for a straight stand-in', () => {
    const [drive, walk, routed, plain] = dayLegLines(
      [leg(A, B), leg(A, B, {}, true), leg(A, B, { durationText: '7 min' }), leg(A, B, null)],
      stops,
      true
    );
    expect([drive, walk, routed, plain].map(({ mode, time, distance }) => [mode, time, distance])).toEqual([
      ['driving', '5 min', '1.1 km'],
      ['walking', '20 min', '1.1 km'],
      ['driving', '7 min', '1.1 km'],
      ['driving', '', ''],
    ]);
  });

  it('FE-MAP-DAYLINES-009: gives each leg the next colour, the same way again its first one, and all the one blue when off', () => {
    const legs = [leg(HOTEL, A), leg(A, B), leg(B, A), leg(A, B)];
    const colors = (colored: boolean) => dayLegLines(legs, stops, colored).map((line) => line.color);
    expect(colors(true)).toEqual([LEG_COLORS[0], LEG_COLORS[1], LEG_COLORS[2], LEG_COLORS[1]]);
    expect(new Set(colors(false))).toEqual(new Set([LEG_LINE]));
  });

  it('FE-MAP-DAYLINES-010: starts over after the last colour', () => {
    const many = Array.from({ length: LEG_COLORS.length + 1 }, (_, i) => leg([40 + i, 5], [40.01 + i, 5]));
    const drawn = dayLegLines(many, stops, true).map((line) => line.color);
    expect(drawn[LEG_COLORS.length]).toBe(LEG_COLORS[0]);
    expect(new Set(drawn).size).toBe(LEG_COLORS.length);
  });
});

describe('dayTourTrack', () => {
  const lineOf = (line: LatLng[]) => tourLine(JSON.stringify(line)) as TourLine;
  const place = buildPlace({ id: 9, lat: A[0], lng: A[1], route_color: '#123456' } as never);
  const point = (at: LatLng, extra: Partial<TourWaypoint> = {}) =>
    ({ lat: at[0], lng: at[1], role: 'via', sequence: 0, ...extra }) as TourWaypoint;

  it('FE-MAP-DAYLINES-005: turns an out and back at its far stop, which gives the turn its name', () => {
    const line = lineOf([...straight(A, B), ...straight(B, A).slice(1)]);
    const hut: LatLng = [32.665, -16.9];
    const track = dayTourTrack(
      place,
      line,
      [
        point(A),
        point(hut, { linked_place_id: 4 }),
        point([32.667, -16.9], { shaping: true }),
        point(B, { name: 'Lake' }),
      ],
      [buildPlace({ id: 4, name: 'Hut' })]
    );
    expect(track.turn).toMatchObject({ name: 'Lake' });
    expect(track.points).toEqual([{ lat: hut[0], lng: hut[1], name: 'Hut' }]);
    expect(track.sections.map((section) => section.lane)).toEqual([1]);
    expect(track.color).toBe('#123456');
  });

  it('FE-MAP-DAYLINES-006: a one-way tour has no turn and stays on its way', () => {
    const track = dayTourTrack(place, lineOf(straight(A, B)), [], []);
    expect(track.turn).toBeNull();
    expect(track.sections[0].lane).toBe(0);
  });

  it('FE-MAP-DAYLINES-007: measures a track once and has none for a broken one', () => {
    const geometry = JSON.stringify(straight(A, B));
    expect(tourLine(geometry)).toBe(tourLine(geometry));
    expect(tourLine('not a track')).toBeNull();
    expect(tourLine(null)).toBeNull();
  });
});
