// FE-ATLAS2-VIEWB-040 to FE-ATLAS2-VIEWB-047: the time scrubber over the years travelled.
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { viewState } from '../../../tests/helpers/atlasGlobeViews';
import AtlasGlobeTimeline from './AtlasGlobeTimeline';

const PER_YEAR = new Map<number, number>([
  [2022, 3],
  [2024, 2],
  [2026, 1],
]);

interface Probe {
  year: number | null;
  open: boolean;
}

/** The scrubber over real year state, so play and drag move what it shows. */
/** Hands the harness state to the test, after the render that produced it. */
function report(target: Probe, seen: Probe): void {
  Object.assign(target, seen);
}

function Harness({
  probe,
  initialYear = null,
  firstYear = 2022,
  open = true,
}: {
  probe: Probe;
  initialYear?: number | null;
  firstYear?: number | null;
  open?: boolean;
}): React.ReactElement {
  const [year, setYear] = React.useState<number | null>(initialYear);
  const [timelineOpen, setTimelineOpen] = React.useState(open);
  React.useEffect(() => report(probe, { year, open: timelineOpen }));
  const s = viewState({
    year,
    setYear,
    timelineOpen,
    setTimelineOpen,
    totals: { countries: 6, continents: 2, regions: 0, trips: 4, firstYear, perYear: PER_YEAR },
  });
  return <AtlasGlobeTimeline s={s} className="pos" />;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 5, 1));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('AtlasGlobeTimeline', () => {
  it('FE-ATLAS2-VIEWB-040: closed, or with no first year, it shows nothing', () => {
    const probe: Probe = { year: null, open: false };
    const closed = render(<Harness probe={probe} open={false} />);
    expect(closed.container).toBeEmptyDOMElement();
    closed.unmount();
    const noYear = render(<Harness probe={probe} firstYear={null} />);
    expect(noYear.container).toBeEmptyDOMElement();
  });

  it('FE-ATLAS2-VIEWB-041: with no year picked it stands on this year and counts every country', () => {
    const probe: Probe = { year: null, open: true };
    const { container } = render(<Harness probe={probe} />);
    const slider = screen.getByRole('slider', { name: 'atlas.year' });
    expect(slider).toHaveAttribute('min', '2022');
    expect(slider).toHaveAttribute('max', '2026');
    expect((slider as HTMLInputElement).value).toBe('2026');
    expect(screen.getByText('6')).toBeInTheDocument();
    expect(screen.getByText('+1')).toBeInTheDocument();
    expect(container.firstElementChild?.className).toContain('pos');
  });

  it('FE-ATLAS2-VIEWB-042: a year sums the countries up to it and shows no gain when none came that year', () => {
    const probe: Probe = { year: null, open: true };
    render(<Harness probe={probe} initialYear={2023} />);
    expect(screen.getByText('2023')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.queryByText(/^\+/)).not.toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-043: dragging the slider picks that year', () => {
    const probe: Probe = { year: null, open: true };
    render(<Harness probe={probe} />);
    fireEvent.change(screen.getByRole('slider'), { target: { value: '2024' } });
    expect(probe.year).toBe(2024);
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('+2')).toBeInTheDocument();
  });

  it('FE-ATLAS2-VIEWB-044: play from the end starts over at the first year and runs year by year to the end', () => {
    const probe: Probe = { year: null, open: true };
    render(<Harness probe={probe} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(probe.year).toBe(2022);
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(probe.year).toBe(2023);
    act(() => {
      vi.advanceTimersByTime(700 * 3);
    });
    expect(probe.year).toBe(2026);
    // Reaching this year stops the film.
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(700 * 3);
    });
    expect(probe.year).toBe(2026);
  });

  it('FE-ATLAS2-VIEWB-045: play from a past year carries on from it, pause holds it', () => {
    const probe: Probe = { year: null, open: true };
    render(<Harness probe={probe} initialYear={2023} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(probe.year).toBe(2023);
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(probe.year).toBe(2024);
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    act(() => {
      vi.advanceTimersByTime(700 * 4);
    });
    expect(probe.year).toBe(2024);
  });

  it('FE-ATLAS2-VIEWB-046: dragging while playing stops the film', () => {
    const probe: Probe = { year: null, open: true };
    render(<Harness probe={probe} initialYear={2022} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    fireEvent.change(screen.getByRole('slider'), { target: { value: '2023' } });
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(700 * 2);
    });
    expect(probe.year).toBe(2023);
  });

  it('FE-ATLAS2-VIEWB-047: close clears the year and closes the scrubber', () => {
    const probe: Probe = { year: null, open: true };
    const { container } = render(<Harness probe={probe} initialYear={2024} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(probe.year).toBeNull();
    expect(probe.open).toBe(false);
    expect(container).toBeEmptyDOMElement();
  });
});
