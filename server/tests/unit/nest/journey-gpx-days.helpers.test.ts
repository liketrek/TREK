/**
 * Cutting a GPX file into the local days a journey keeps (#3085): pure, no DB,
 * no container. JRNGPX-CUT-001 to JRNGPX-CUT-007.
 */
import { cutGpxDays, recordedZoneOffsets } from '../../../src/nest/journey-recordings/journey-gpx-days.helpers';
import type { GpxTrackPoint } from '../../../src/nest/place-import/place-import.types';

import { describe, expect, it } from 'vitest';

const at = (iso: string) => Date.parse(iso);
const point = (lat: number, lng: number, time: string | null): GpxTrackPoint => ({
  lat,
  lng,
  at: time === null ? null : at(time),
});
/** Venice in May: two hours east of UTC. */
const venice = () => 120;

describe('cutGpxDays', () => {
  it('JRNGPX-CUT-001: a point names its day by its time in the zone of where it was recorded', () => {
    const cut = cutGpxDays(
      {
        segments: [
          [
            point(45.43, 12.33, '2026-05-14T21:40:00Z'),
            point(45.431, 12.331, '2026-05-14T21:50:00Z'),
            // 00:05 on the 15th in Venice: the next day, though still the 14th in UTC.
            point(45.432, 12.332, '2026-05-14T22:05:00Z'),
            point(45.433, 12.333, '2026-05-14T22:15:00Z'),
          ],
        ],
      },
      {},
      venice,
    );

    expect(cut.days.map((day) => day.date)).toEqual(['2026-05-14', '2026-05-15']);
    expect(cut.days[0]).toMatchObject({
      utcOffsetMinutes: 120,
      window: { from: '2026-05-13T22:00:00.000Z', to: '2026-05-14T22:00:00.000Z' },
      segments: [{ startedAt: '2026-05-14T21:40:00.000Z', endedAt: '2026-05-14T21:50:00.000Z', mode: null }],
    });
    expect(cut.days[1]?.window).toEqual({ from: '2026-05-14T22:00:00.000Z', to: '2026-05-15T22:00:00.000Z' });
    expect(cut).toMatchObject({ untimedPoints: 0, timedPoints: 4 });
  });

  it('JRNGPX-CUT-002: one zone fixed by the caller cuts every day in it', () => {
    const cut = cutGpxDays(
      {
        segments: [[point(45.43, 12.33, '2026-05-14T22:05:00Z'), point(45.431, 12.331, '2026-05-14T22:15:00Z')]],
      },
      { utcOffsetMinutes: 0 },
      venice,
    );
    expect(cut.days.map((day) => [day.date, day.utcOffsetMinutes])).toEqual([['2026-05-14', 0]]);
  });

  it('JRNGPX-CUT-003: silence that ends somewhere else is a gap, silence in one place is none', () => {
    const cut = cutGpxDays(
      {
        segments: [
          [
            point(45.43, 12.33, '2026-05-14T08:00:00Z'),
            point(45.431, 12.331, '2026-05-14T08:05:00Z'),
            // An hour at the same café table: no gap.
            point(45.431, 12.3313, '2026-05-14T09:05:00Z'),
            // An hour later and kilometres away: a gap.
            point(45.5, 12.4, '2026-05-14T10:05:00Z'),
            point(45.501, 12.401, '2026-05-14T10:10:00Z'),
          ],
        ],
      },
      {},
      venice,
    );
    expect(cut.days).toHaveLength(1);
    expect(cut.days[0]?.segments.map((segment) => segment.points.length)).toEqual([3, 2]);
    expect(cut.days[0]?.segments[0]?.distanceMeters).toBeGreaterThan(100);
  });

  it('JRNGPX-CUT-004: the track segments stay apart, earliest first, a lone fix is no line', () => {
    const cut = cutGpxDays(
      {
        segments: [
          [point(45.5, 12.4, '2026-05-14T12:00:00Z'), point(45.501, 12.401, '2026-05-14T12:05:00Z')],
          [point(45.43, 12.33, '2026-05-14T08:00:00Z'), point(45.431, 12.331, '2026-05-14T08:05:00Z')],
          [point(45.6, 12.5, '2026-05-14T14:00:00Z')],
        ],
      },
      {},
      venice,
    );
    expect(cut.days[0]?.segments.map((segment) => segment.startedAt)).toEqual([
      '2026-05-14T08:00:00.000Z',
      '2026-05-14T12:00:00.000Z',
    ]);
  });

  it('JRNGPX-CUT-005: points without a time are counted and left out; points out of order are put in order', () => {
    const cut = cutGpxDays(
      {
        segments: [
          [
            point(45.431, 12.331, '2026-05-14T08:05:00Z'),
            point(45.43, 12.33, null),
            point(45.43, 12.33, '2026-05-14T08:00:00Z'),
          ],
        ],
      },
      {},
      venice,
    );
    expect(cut).toMatchObject({ untimedPoints: 1, timedPoints: 2 });
    expect(cut.days[0]?.segments[0]?.points).toEqual([
      [45.43, 12.33],
      [45.431, 12.331],
    ]);

    const untimed = cutGpxDays({ segments: [[point(45.43, 12.33, null)]] }, {}, venice);
    expect(untimed).toEqual({ days: [], untimedPoints: 1, timedPoints: 0 });
  });

  it('JRNGPX-CUT-006: a date keeps that one day, and a long recording is thinned for the map', () => {
    const long = Array.from({ length: 5000 }, (_, i) =>
      point(
        45.43 + i * 0.0001 * Math.sin(i),
        12.33 + i * 0.0001,
        new Date(at('2026-05-15T06:00:00Z') + i * 1000).toISOString(),
      ),
    );
    const short = [point(45.43, 12.33, '2026-05-14T08:00:00Z'), point(45.44, 12.34, '2026-05-14T08:05:00Z')];
    const cut = cutGpxDays({ segments: [short, long] }, { date: '2026-05-15' }, venice);
    expect(cut.days.map((day) => day.date)).toEqual(['2026-05-15']);
    const points = cut.days[0]?.segments.reduce((sum, segment) => sum + segment.points.length, 0) ?? 0;
    expect(points).toBeGreaterThan(1);
    expect(points).toBeLessThanOrEqual(600);
  });
});

describe('recordedZoneOffsets', () => {
  it('JRNGPX-CUT-007: reads the offset of where and when a point was recorded', () => {
    const offsetAt = recordedZoneOffsets();
    expect(offsetAt(45.43, 12.33, at('2026-05-14T12:00:00Z'))).toBe(120);
    expect(offsetAt(45.43, 12.33, at('2026-01-14T12:00:00Z'))).toBe(60);
    expect(offsetAt(40.71, -74.0, at('2026-05-14T12:00:00Z'))).toBe(-240);
    // Asked again, the same answer from what it read before.
    expect(offsetAt(45.43, 12.33, at('2026-05-14T12:30:00Z'))).toBe(120);
  });
});
