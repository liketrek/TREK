import { fs } from '../shared/DialogShell';

/** The number the stop's pin wears on the map, on the corner of its avatar in the day plan. */
export function StopNumber({ value }: { value: number | undefined }) {
  if (value === undefined) return null;
  return (
    <span
      data-testid="day-plan-stop-number"
      aria-hidden="true"
      className="pointer-events-none absolute -bottom-1 -start-1 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 font-geist font-bold tabular-nums leading-none text-accent-text ring-[1.5px] ring-surface-card"
      style={fs(9)}
    >
      {value}
    </span>
  );
}
