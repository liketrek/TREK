import { Pause, Play, X } from 'lucide-react';
import React from 'react';
import { fs } from '../../components/shared/DialogShell';
import type { AtlasGlobeState } from './useAtlasGlobe';

/**
 * The time scrubber: drag through the years you travelled and the globe colours
 * the countries in the order you reached them. Play runs it like a film.
 */
export default function AtlasGlobeTimeline({
  s,
  className = 'start-1/2 top-[72px] w-[min(520px,calc(100%-44px))] -translate-x-1/2 rtl:translate-x-1/2',
}: {
  s: AtlasGlobeState;
  className?: string;
}): React.ReactElement | null {
  const first = s.totals.firstYear;
  const last = new Date().getFullYear();
  const [playing, setPlaying] = React.useState(false);
  const { year, setYear, timelineOpen, setTimelineOpen } = s;

  React.useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setYear((y) => {
        const next = (y ?? (first ?? last) - 1) + 1;
        if (next >= last) {
          setPlaying(false);
          return last;
        }
        return next;
      });
    }, 700);
    return () => window.clearInterval(id);
  }, [playing, first, last, setYear]);

  if (!timelineOpen || !first) return null;
  const value = year ?? last;
  const newThisYear = s.totals.perYear.get(value) ?? 0;
  const upTo = [...s.totals.perYear.entries()].filter(([y]) => y <= value).reduce((n, [, c]) => n + c, 0);

  return (
    <div
      className={`ag-liquid pointer-events-auto absolute z-30 flex items-center gap-3 rounded-[18px] px-3 py-2 ${className}`}
    >
      <button
        type="button"
        onClick={() => {
          if (!playing && value >= last) setYear(first);
          setPlaying((p) => !p);
        }}
        className="grid size-9 flex-none place-items-center rounded-full bg-accent text-accent-text"
        aria-label={playing ? 'Pause' : 'Play'}
      >
        {playing ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <span className="w-[54px] flex-none font-semibold tabular-nums text-content" style={fs(20, 'title')}>
        {value}
      </span>
      <input
        type="range"
        min={first}
        max={last}
        value={value}
        onChange={(e) => {
          setPlaying(false);
          setYear(Number(e.target.value));
        }}
        className="min-w-0 flex-1 accent-[color:var(--accent)]"
        aria-label={s.t('atlas.year')}
      />
      <span className="hidden flex-none flex-col items-end sm:flex">
        <span className="font-semibold tabular-nums text-content" style={fs(13, 'body')}>
          {upTo}
        </span>
        <span className="text-content-muted" style={fs(10.5, 'caption')}>
          {newThisYear ? `+${newThisYear}` : ''}
        </span>
      </span>
      <button
        type="button"
        onClick={() => {
          setPlaying(false);
          setYear(null);
          setTimelineOpen(false);
        }}
        className="grid size-8 flex-none place-items-center rounded-full text-content-muted hover:bg-surface-hover"
        aria-label="Close"
      >
        <X size={15} />
      </button>
    </div>
  );
}
