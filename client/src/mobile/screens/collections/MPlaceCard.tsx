import type { ReactNode } from 'react';

/** A row inside a card on the phone: one step lower than the card's own ground. */
export const M_ROW =
  'flex w-full items-center gap-[10px] rounded-[14px] border border-m-inbr bg-m-inner p-[10px] text-start';
export const M_ICO = 'flex h-[34px] w-[34px] flex-none items-center justify-center rounded-[10px] bg-m-ic text-m-muted';

/**
 * One group of the place view on the phone (tags, visits, notes, tours, pictures,
 * changes), the desktop card's twin: its own ground, a head of icon, title, count
 * and action, then its rows.
 */
export default function MPlaceCard({
  icon,
  title,
  count,
  action,
  children,
}: {
  icon: ReactNode;
  title: string;
  count?: number;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-[10px] rounded-[20px] border border-m-rowbr bg-m-sheet p-3"
    >
      <header className="flex min-h-[28px] items-center gap-2">
        <span
          aria-hidden="true"
          className="flex h-7 w-7 flex-none items-center justify-center rounded-[9px] bg-m-ic text-m-muted"
        >
          {icon}
        </span>
        <span className="text-body font-bold text-m-ink">{title}</span>
        {!!count && (
          <span className="rounded-full bg-m-ic px-[7px] py-px text-caption font-bold text-m-muted">{count}</span>
        )}
        {action && <span className="ms-auto flex items-center gap-1">{action}</span>}
      </header>
      {children}
    </section>
  );
}
