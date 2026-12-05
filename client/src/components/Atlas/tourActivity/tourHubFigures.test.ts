// FE-ATLAS2-PAINT-301 to FE-ATLAS2-PAINT-318: the tours page figures of the Atlas hub
// and the readings and labels the tour activity views share.
import { act, renderHook } from '@testing-library/react';
import type { TourActivityStatsResponse, TourActivitySum, TourActivitySummary, TourActivityTotals } from '@trek/shared';
import { Bike, Layers, Mountain, Route } from 'lucide-react';
import { afterEach, describe, expect, it } from 'vitest';
import { useSettingsStore } from '../../../store/settingsStore';
import {
  distanceReading,
  heightReading,
  partialHint,
  periodLabel,
  typeIcon,
  typeLabel,
  useDistanceUnit,
} from './tourActivityReading';
import { tourHubFigures } from './tourHubFigures';

const echoT = (key: string, params?: Record<string, unknown>): string =>
  params ? `${key}:${JSON.stringify(params)}` : key;

function sum(value: number | null, known = 1, of = known): TourActivitySum {
  return { value, known, of };
}

function totals(over: Partial<TourActivityTotals> = {}): TourActivityTotals {
  return {
    count: 3,
    distanceKm: sum(42.5, 3),
    ascentM: sum(1200, 3),
    descentM: sum(1100, 3),
    byBasis: { plan: 2, track: 1 },
    ...over,
  };
}

function summary(over: Partial<TourActivitySummary> = {}): TourActivitySummary {
  return { totals: totals(), types: [], done: [], upcoming: 0, ...over };
}

const initialSettings = useSettingsStore.getState();

afterEach(() => {
  useSettingsStore.setState(initialSettings, true);
});

describe('tourHubFigures', () => {
  it('FE-ATLAS2-PAINT-301: leads with the distance split into number and unit, with the climbs beside it', () => {
    const figures = tourHubFigures(summary(), null, 'metric');
    expect(figures.hero).toEqual({ value: '42.5', unit: 'km' });
    expect(figures.ascent).toEqual({ text: '1200 m', partial: false });
    expect(figures.descent).toEqual({ text: '1100 m', partial: false });
  });

  it('FE-ATLAS2-PAINT-302: marks a distance some tours lack as at least that much', () => {
    const figures = tourHubFigures(summary({ totals: totals({ distanceKm: sum(10, 1, 3) }) }), null, 'metric');
    expect(figures.hero).toEqual({ value: '≥ 10', unit: 'km' });
  });

  it('FE-ATLAS2-PAINT-303: leads with the tour count when no tour knows its distance', () => {
    const figures = tourHubFigures(
      summary({ totals: totals({ count: 7, distanceKm: sum(null, 0, 7), ascentM: sum(null, 0, 7) }) }),
      null,
      'metric'
    );
    expect(figures.hero).toEqual({ value: '7', unit: '' });
    expect(figures.ascent).toBeNull();
  });

  it('FE-ATLAS2-PAINT-304: reads in miles and feet for imperial', () => {
    const figures = tourHubFigures(summary(), null, 'imperial');
    expect(figures.hero).toEqual({ value: '26.4', unit: 'mi' });
    expect(figures.ascent?.text).toBe('3937 ft');
  });

  it('FE-ATLAS2-PAINT-305: scales the types to the longest one', () => {
    const types = [
      { ...totals({ distanceKm: sum(30) }), type: 'hike' as const },
      { ...totals({ distanceKm: sum(120) }), type: 'bike' as const },
      { ...totals({ distanceKm: sum(null, 0, 1) }), type: 'kayak' as const },
    ];
    const figures = tourHubFigures(summary({ types }), null, 'metric');
    expect(figures.types).toBe(types);
    expect(figures.maxKm).toBe(120);
  });

  it('FE-ATLAS2-PAINT-306: never scales against zero, with no types or none with a distance', () => {
    expect(tourHubFigures(summary(), null, 'metric').maxKm).toBe(1e-9);
    const types = [{ ...totals({ distanceKm: sum(null, 0, 2) }), type: 'run' as const }];
    expect(tourHubFigures(summary({ types }), null, 'metric').maxKm).toBe(1e-9);
  });

  it('FE-ATLAS2-PAINT-307: says which tours are left out of the sums, none before the data loads', () => {
    expect(tourHubFigures(summary(), null, 'metric').uncounted).toEqual({ unassigned: 0, undated: 0 });
    const data: TourActivityStatsResponse = { entries: [], uncounted: { unassigned: 2, undated: 1 } };
    expect(tourHubFigures(summary(), data, 'metric').uncounted).toEqual({ unassigned: 2, undated: 1 });
  });
});

describe('tourActivityReading', () => {
  it('FE-ATLAS2-PAINT-308: reads the distance unit from the user settings', () => {
    useSettingsStore.setState({ settings: { ...initialSettings.settings, distance_unit: 'imperial' } });
    const { result } = renderHook(() => useDistanceUnit());
    expect(result.current).toBe('imperial');
    act(() => {
      useSettingsStore.setState({ settings: { ...initialSettings.settings, distance_unit: 'metric' } });
    });
    expect(result.current).toBe('metric');
  });

  it('FE-ATLAS2-PAINT-309: falls back to metric when the setting is missing', () => {
    useSettingsStore.setState({ settings: { ...initialSettings.settings, distance_unit: undefined } });
    const { result } = renderHook(() => useDistanceUnit());
    expect(result.current).toBe('metric');
  });

  it('FE-ATLAS2-PAINT-310: names every type at once apart from a single type', () => {
    expect(typeLabel('all', echoT)).toBe('tours.stats.allTypes');
    expect(typeLabel('hike', echoT)).toBe('tourTypes.hike');
  });

  it('FE-ATLAS2-PAINT-311: draws every type at once as a stack and a single type with its own icon', () => {
    expect(typeIcon('all')).toBe(Layers);
    expect(typeIcon('bike')).toBe(Bike);
    expect(typeIcon('hike')).toBe(Mountain);
    expect(typeIcon('food')).toBe(Route);
  });

  it('FE-ATLAS2-PAINT-312: reads a distance, short ones in metres, and none without a value', () => {
    expect(distanceReading({ distanceKm: sum(0.3) }, 'metric')).toEqual({ text: '300 m', partial: false });
    expect(distanceReading({ distanceKm: sum(5, 2, 4) }, 'metric')).toEqual({ text: '≥ 5 km', partial: true });
    expect(distanceReading({ distanceKm: sum(null, 0, 4) }, 'metric')).toBeNull();
  });

  it('FE-ATLAS2-PAINT-313: reads a height sum in metres or feet', () => {
    expect(heightReading(sum(500), 'metric')).toEqual({ text: '500 m', partial: false });
    expect(heightReading(sum(500, 1, 2), 'imperial')).toEqual({ text: '≥ 1640 ft', partial: true });
    expect(heightReading(sum(null, 0, 2), 'imperial')).toBeNull();
  });

  it('FE-ATLAS2-PAINT-314: explains a short sum with how many tours know their value', () => {
    expect(partialHint(sum(5, 2, 4), echoT)).toBe('tours.scope.partialBody:{"known":2,"of":4}');
  });

  it('FE-ATLAS2-PAINT-315: names each period of the filter, an earlier year by its number', () => {
    expect(periodLabel('all', echoT)).toBe('tours.stats.period.all');
    expect(periodLabel('thisYear', echoT)).toBe('tours.stats.period.thisYear');
    expect(periodLabel('last12', echoT)).toBe('tours.stats.period.last12');
    expect(periodLabel('year:2023', echoT)).toBe('2023');
  });
});
