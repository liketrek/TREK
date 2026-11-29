import type { ReactNode } from 'react';
import MDancingTrek, { type TrekScene } from '../../components/MDancingTrek';

/*
 * The filter chips, their dropdown panel and the empty note of the phone's places
 * screens: the lists and "All places" (PLC-07) wear the same ones.
 */

export const FILTER_CHIP =
  'flex min-w-0 flex-1 items-center justify-center gap-[5px] rounded-full py-2 text-[0.75rem] font-semibold';

export const CHIP_IDLE = 'border border-m-rowbr bg-m-sheetop text-m-ink';
export const CHIP_ON = 'border border-transparent bg-m-act text-m-actfg';

export const DROP_PANEL = 'rounded-[14px] border border-m-rowbr bg-m-sheetop shadow-xl';

/** One row of the status or category dropdown: icon, name, count. */
export function DropRow({
  icon,
  label,
  count,
  on,
  onPick,
}: {
  icon: ReactNode;
  label: string;
  count?: number;
  on: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      className={`flex w-full items-center gap-[9px] rounded-[11px] p-[10px] text-[0.8125rem] font-semibold text-m-ink ${on ? 'bg-m-ic' : ''}`}
    >
      {icon}
      <span dir="auto" className="min-w-0 flex-1 truncate text-start">
        {label}
      </span>
      {count != null && <span className="font-geist text-[0.6875rem] font-bold text-m-faint">{count}</span>}
    </button>
  );
}

export function EmptyNote({ icon, scene, title }: { icon?: ReactNode; scene?: TrekScene; title: string }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-[6px] px-6 text-center">
      {scene ? (
        <MDancingTrek scene={scene} className="mb-2" />
      ) : (
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-m-ic text-m-faint">{icon}</span>
      )}
      <p className="font-geist text-[0.8125rem] font-medium text-m-muted">{title}</p>
    </div>
  );
}
