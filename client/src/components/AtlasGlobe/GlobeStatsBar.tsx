import type { LucideIcon } from 'lucide-react';
import React from 'react';

export interface GlobeStat {
  key: string;
  icon: LucideIcon;
  value: React.ReactNode;
  label: string;
  onClick?: () => void;
}

const CARD =
  'ag-liquid-card flex w-[132px] flex-none flex-col justify-between gap-2 rounded-[14px] px-3 py-2.5 text-start transition-colors';

/**
 * The Atlas numbers in the bottom corner: the frosted card every floating map
 * control in TREK uses, holding one small card per number (badge in badge).
 * A number with an action is a button.
 */
export default function GlobeStatsBar({
  stats,
  className = 'atlas-globe-stats bottom-[22px] start-[var(--atlas-control-inset)] max-w-[calc(100%-120px)]',
}: {
  stats: GlobeStat[];
  className?: string;
}): React.ReactElement {
  return (
    <div
      className={`ag-liquid pointer-events-auto absolute flex gap-1.5 overflow-x-auto rounded-[20px] p-1.5 ${className}`}
      style={{ scrollbarWidth: 'none' }}
    >
      {stats.map((s) => {
        const Icon = s.icon;
        const body = (
          <>
            <span className="flex items-start justify-between gap-2">
              <span className="text-title font-semibold tabular-nums leading-none text-content">{s.value}</span>
              <Icon size={16} strokeWidth={1.9} className="mt-0.5 flex-none text-content-muted" />
            </span>
            <span className="whitespace-nowrap text-caption text-content-muted">{s.label}</span>
          </>
        );
        return s.onClick ? (
          <button key={s.key} type="button" onClick={s.onClick} className={CARD}>
            {body}
          </button>
        ) : (
          <div key={s.key} className={CARD}>
            {body}
          </div>
        );
      })}
    </div>
  );
}
