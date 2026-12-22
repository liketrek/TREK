import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TranslationProvider } from '../../i18n';
import { localToday } from '../Planner/today';
import RoadtripSidebar from './RoadtripSidebar';
import type { RoadtripDay, RoadtripRoutes } from './useRoadtripRoutes';

vi.mock('../../hooks/useElementSize', () => ({
  useElementSize: () => ({ ref: () => {}, width: 0, height: 0 }),
}));

function isoIn(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return localToday(d);
}

function card(dayId: number, dayNumber: number, date: string | null): RoadtripDay {
  return {
    dayId,
    dayNumber,
    date,
    title: null,
    stops: [
      {
        assignmentId: dayId * 10 + 1,
        placeId: dayId * 100 + 1,
        name: `Start ${dayNumber}`,
        ownerDayId: dayId,
        ownerIndex: 0,
        lat: 53.5,
        lng: 9.9,
        time: null,
        dwellMinutes: null,
        legMode: null,
        incomingLegMode: null,
        stopType: null,
      },
      {
        assignmentId: dayId * 10 + 2,
        placeId: dayId * 100 + 2,
        name: `End ${dayNumber}`,
        ownerDayId: dayId,
        ownerIndex: 1,
        lat: 52.5,
        lng: 13.4,
        time: null,
        dwellMinutes: null,
        legMode: null,
        incomingLegMode: null,
        stopType: null,
      },
    ],
    legs: [undefined],
    legVias: [],
    driveWarnings: [],
    dayWarning: null,
    schedule: { entries: [], warnings: [] },
    geometry: [],
    distance: 0,
    duration: 0,
  };
}

function routesAround(offsets: (number | null)[]): RoadtripRoutes {
  return {
    days: offsets.map((o, i) => card(10 + i, i + 1, o == null ? null : isoIn(o))),
    lines: [],
    lineDays: [],
    lineJoins: [],
    segments: [],
    accessLines: [],
    vias: [],
    totalDistance: 0,
    totalDuration: 0,
    totalStops: offsets.length * 2,
    quietDays: [],
    loading: false,
  };
}

const nextFrame = () =>
  act(async () => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  });

describe('RoadtripSidebar opens on today (#1567)', () => {
  beforeEach(() => {
    Element.prototype.scrollTo = vi.fn();
  });

  it('FE-ROADTRIP-SIDEBAR-081: a running trip selects today and scrolls the rail to it, as the day plan does', async () => {
    const onSelectDay = vi.fn();
    render(
      <TranslationProvider>
        <RoadtripSidebar routes={routesAround([-1, 0, 1])} selectedDayId={null} onSelectDay={onSelectDay} />
      </TranslationProvider>
    );

    expect(onSelectDay).toHaveBeenCalledTimes(1);
    expect(onSelectDay).toHaveBeenCalledWith(11, true);
    await nextFrame();
    expect(Element.prototype.scrollTo).toHaveBeenCalled();
  });

  it('FE-ROADTRIP-SIDEBAR-082: a day already selected, by a deep link or an earlier pick, wins', async () => {
    const onSelectDay = vi.fn();
    render(
      <TranslationProvider>
        <RoadtripSidebar routes={routesAround([-1, 0, 1])} selectedDayId={10} onSelectDay={onSelectDay} />
      </TranslationProvider>
    );

    await nextFrame();
    expect(onSelectDay).not.toHaveBeenCalled();
    expect(Element.prototype.scrollTo).not.toHaveBeenCalled();
  });

  it('FE-ROADTRIP-SIDEBAR-083: only once per mount, and a folded today is unfolded on the way', () => {
    const onSelectDay = vi.fn();
    const onToggleDay = vi.fn();
    const { rerender } = render(
      <TranslationProvider>
        <RoadtripSidebar
          routes={routesAround([-1, 0, 1])}
          selectedDayId={null}
          onSelectDay={onSelectDay}
          collapsedDayIds={new Set([11])}
          onToggleDay={onToggleDay}
        />
      </TranslationProvider>
    );
    expect(onToggleDay).toHaveBeenCalledWith(11);
    rerender(
      <TranslationProvider>
        <RoadtripSidebar
          routes={routesAround([-1, 0, 1, 2])}
          selectedDayId={null}
          onSelectDay={onSelectDay}
          onToggleDay={onToggleDay}
        />
      </TranslationProvider>
    );
    expect(onSelectDay).toHaveBeenCalledTimes(1);
    expect(onToggleDay).toHaveBeenCalledTimes(1);
  });

  it('FE-ROADTRIP-SIDEBAR-084: a trip that is not running, or has no dates, is left alone', () => {
    const onSelectDay = vi.fn();
    render(
      <TranslationProvider>
        <RoadtripSidebar routes={routesAround([3, 4])} selectedDayId={null} onSelectDay={onSelectDay} />
      </TranslationProvider>
    );
    render(
      <TranslationProvider>
        <RoadtripSidebar routes={routesAround([null, null])} selectedDayId={null} onSelectDay={onSelectDay} />
      </TranslationProvider>
    );
    expect(onSelectDay).not.toHaveBeenCalled();
  });

  it('FE-ROADTRIP-SIDEBAR-085: a drive that spills past the last stored day does not hand its placeholder id to the planner', () => {
    const onSelectDay = vi.fn();
    const routes = routesAround([-2, -1]);
    routes.days.push(card(-1000000003, 3, isoIn(0)));
    render(
      <TranslationProvider>
        <RoadtripSidebar routes={routes} selectedDayId={null} onSelectDay={onSelectDay} />
      </TranslationProvider>
    );
    expect(onSelectDay).not.toHaveBeenCalled();
  });

  it('FE-ROADTRIP-SIDEBAR-086: a ?day= link the page takes after the rail mounted wins, with no fold or scroll to today', async () => {
    const onSelectDay = vi.fn();
    const onToggleDay = vi.fn();
    window.history.pushState({}, '', '/trips/1?day=10');
    try {
      render(
        <TranslationProvider>
          <RoadtripSidebar
            routes={routesAround([-1, 0, 1])}
            selectedDayId={null}
            onSelectDay={onSelectDay}
            collapsedDayIds={new Set([11])}
            onToggleDay={onToggleDay}
          />
        </TranslationProvider>
      );
      await nextFrame();
      expect(onSelectDay).not.toHaveBeenCalled();
      expect(onToggleDay).not.toHaveBeenCalled();
      expect(Element.prototype.scrollTo).not.toHaveBeenCalled();
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });
});
