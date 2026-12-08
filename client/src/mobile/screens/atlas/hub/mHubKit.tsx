import { ChevronRight, type LucideIcon } from 'lucide-react';
import React from 'react';
import DawarichIcon from '../../../../components/shared/DawarichIcon';
import { fs } from '../../../../components/shared/DialogShell';

/**
 * The phone's own pieces for the Atlas hub, on the mobile tokens (--m-*): a
 * glass card, a large figure, tiles set into a card, a section head and an
 * empty state. Sized for a thumb and a narrow column, not shrunk desktop parts.
 */

export const M_CARD = 'rounded-[22px] border border-[color:var(--m-cbr)] bg-[color:var(--m-card)]';
export const M_INNER = 'rounded-[16px] border border-[color:var(--m-inbr)] bg-[color:var(--m-inner)]';
export const M_FIELD =
  'w-full rounded-[14px] border border-[color:var(--m-rowbr)] bg-[color:var(--m-inner)] px-3.5 py-3 text-body text-m-ink outline-none trek-field-focus placeholder:text-m-faint';

export function MHubHero({
  value,
  unit,
  children,
}: {
  value: React.ReactNode;
  unit?: React.ReactNode;
  children?: React.ReactNode;
}): React.ReactElement {
  return (
    <div className={`${M_CARD} relative overflow-hidden px-5 pb-5 pt-4`}>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -end-12 -top-12 size-40 rounded-full opacity-70"
        style={{
          background: 'radial-gradient(circle, color-mix(in srgb, var(--m-act) 14%, transparent), transparent 70%)',
        }}
      />
      <div className="relative flex items-end gap-2">
        <span className="font-bold tabular-nums leading-none tracking-tight text-m-ink" style={fs(52, 'title')}>
          {value}
        </span>
        {unit && <span className="mb-1 text-subtitle font-semibold text-m-muted">{unit}</span>}
      </div>
      {children && <div className="relative mt-3.5">{children}</div>}
    </div>
  );
}

export interface MHubTileData {
  Icon: LucideIcon;
  value: React.ReactNode;
  label: string;
}

export function MHubTiles({ tiles, cols = 2 }: { tiles: MHubTileData[]; cols?: 2 | 3 }): React.ReactElement {
  return (
    <div className={`${M_CARD} grid gap-1.5 p-1.5 ${cols === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
      {tiles.map(({ Icon, value, label }, i) => {
        // An odd tile out takes the whole row instead of leaving a hole beside it.
        const wide = cols === 2 && tiles.length % 2 === 1 && i === tiles.length - 1;
        if (cols === 3) {
          // Three across leaves a third of a phone: no symbol, the value on one
          // line, the label allowed two lines instead of an ellipsis.
          return (
            <div key={label} className={`${M_INNER} flex min-w-0 flex-col gap-1 px-2.5 py-2.5`}>
              <span className="whitespace-nowrap text-body font-bold tabular-nums leading-tight text-m-ink">
                {value}
              </span>
              <span className="line-clamp-2 leading-tight text-m-muted" style={fs(11, 'caption')}>
                {label}
              </span>
            </div>
          );
        }
        return (
          <div
            key={label}
            className={`${M_INNER} relative flex min-h-[78px] items-center gap-2 overflow-hidden px-3.5 py-3 ${wide ? 'col-span-2' : ''}`}
          >
            <span className="relative min-w-0 flex-1">
              <span className="block text-title font-bold tabular-nums leading-tight text-m-ink">{value}</span>
              <span className="block truncate text-caption text-m-muted">{label}</span>
            </span>
            <Icon size={30} strokeWidth={1.6} className="flex-none text-m-faint opacity-70" aria-hidden="true" />
          </div>
        );
      })}
    </div>
  );
}

export function MHubSection({
  title,
  meta,
  action,
  children,
}: {
  title: string;
  meta?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-3 px-1">
        <h3 className="m-0 text-body font-bold text-m-ink">{title}</h3>
        <div className="flex items-center gap-2">
          {meta != null && <span className="text-caption font-semibold tabular-nums text-m-muted">{meta}</span>}
          {action}
        </div>
      </div>
      {children}
    </section>
  );
}

export function MHubEmpty({
  Icon,
  title,
  hint,
  action,
}: {
  Icon: LucideIcon;
  title: string;
  hint?: string;
  action?: React.ReactNode;
}): React.ReactElement {
  return (
    <div className={`${M_CARD} flex flex-col items-center gap-2 px-6 py-9 text-center`}>
      <span className="grid size-12 place-items-center rounded-full bg-[color:var(--m-ic)] text-m-muted">
        <Icon size={21} strokeWidth={1.8} />
      </span>
      <div className="text-body font-bold text-m-ink">{title}</div>
      {hint && <div className="text-caption text-m-muted">{hint}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** The way to Dawarich (addon) on the phone: logo, what it does here, chevron. */
export function MHubDawarichEntry({
  title,
  hint,
  onClick,
}: {
  title: string;
  hint: string;
  onClick: () => void;
}): React.ReactElement {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${M_CARD} flex items-center gap-3 px-4 py-3.5 text-start active:opacity-80`}
    >
      <span className="flex size-10 flex-none overflow-hidden rounded-full">
        <DawarichIcon size={40} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 block text-body font-semibold leading-tight text-m-ink">{title}</span>
        <span className="mt-0.5 line-clamp-2 block text-caption leading-snug text-m-muted">{hint}</span>
      </span>
      <ChevronRight size={17} className="flex-none text-m-faint" />
    </button>
  );
}

/** The one strong action of a tab, full width, in the phone's action colour. */
export function MHubAction({
  onClick,
  Icon,
  children,
  disabled,
}: {
  onClick: () => void;
  Icon?: LucideIcon;
  children: React.ReactNode;
  disabled?: boolean;
}): React.ReactElement {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center justify-center gap-2 rounded-[16px] bg-m-act px-4 py-3.5 text-body font-semibold text-m-actfg disabled:opacity-40"
    >
      {Icon && <Icon size={16} strokeWidth={2.2} />}
      {children}
    </button>
  );
}
