import { ChevronRight, type LucideIcon } from 'lucide-react';
import React from 'react';
import DawarichIcon from '../../components/shared/DawarichIcon';
import { fs } from '../../components/shared/DialogShell';

/**
 * The building blocks every tab of the Atlas hub is made of, so Statistics,
 * Badges, Wishlist, Lists, Tours and Travellers read as one piece: a card, a
 * hero figure with the accent glow, tiles set into a card, section heads with
 * a count, rows set into a card, and one empty state.
 */

export const HUB_CARD = 'rounded-[18px] border border-edge-faint bg-surface-card';
export const HUB_INSET = 'rounded-[13px] border border-edge-faint bg-surface-tertiary';
export const HUB_FIELD =
  'w-full rounded-[11px] border border-edge bg-surface-secondary px-3 py-2 text-content outline-none placeholder:text-content-faint focus:border-content-muted';

/** The soft accent light in the corner of a hero card. */
export function HubGlow({ color = 'var(--accent)' }: { color?: string }): React.ReactElement {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -end-16 -top-16 size-48 rounded-full opacity-60"
      style={{ background: `radial-gradient(circle, color-mix(in srgb, ${color} 20%, transparent), transparent 70%)` }}
    />
  );
}

/** One large figure with its unit, and whatever explains it underneath. */
export function HubHero({
  value,
  unit,
  glow,
  className = '',
  children,
}: {
  value: React.ReactNode;
  unit?: React.ReactNode;
  glow?: string;
  className?: string;
  children?: React.ReactNode;
}): React.ReactElement {
  return (
    <div className={`${HUB_CARD} relative overflow-hidden px-5 py-5 ${className}`}>
      <HubGlow color={glow} />
      <div className="relative flex items-end gap-2">
        <span className="font-bold tabular-nums leading-none tracking-tight text-content" style={fs(56, 'title')}>
          {value}
        </span>
        {unit && (
          <span className="mb-1.5 font-medium text-content-secondary" style={fs(16, 'subtitle')}>
            {unit}
          </span>
        )}
      </div>
      {children && <div className="relative mt-4">{children}</div>}
    </div>
  );
}

/** A thin progress bar in the accent (or a list's own colour). */
export function HubBar({ share, color }: { share: number; color?: string }): React.ReactElement {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-surface-tertiary">
      <div
        className={`h-full rounded-full transition-[width] duration-700 ${color ? '' : 'bg-accent'}`}
        style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%`, background: color }}
      />
    </div>
  );
}

export interface HubTileData {
  Icon: LucideIcon;
  value: React.ReactNode;
  label: string;
}

/** Small figures set into one card: the "badge in a badge" of the Atlas. */
export function HubTiles({
  tiles,
  cols = 'grid-cols-2 sm:grid-cols-4',
  className = '',
}: {
  tiles: HubTileData[];
  cols?: string;
  className?: string;
}): React.ReactElement {
  return (
    <div className={`${HUB_CARD} grid gap-1.5 p-1.5 ${cols} ${className}`}>
      {tiles.map(({ Icon, value, label }) => (
        <div key={label} className={`${HUB_INSET} flex items-center gap-3 px-3 py-2.5`}>
          <Icon size={16} strokeWidth={1.9} className="flex-none text-content-muted" />
          <span className="min-w-0">
            <span className="block font-semibold tabular-nums leading-tight text-content" style={fs(17, 'subtitle')}>
              {value}
            </span>
            <span className="block truncate text-content-muted" style={fs(11.5, 'caption')}>
              {label}
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}

/** A section with its title, a count on the right and an optional action. */
export function HubSection({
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
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3 border-b border-edge-faint pb-2">
        <h3 className="m-0 font-semibold text-content" style={fs(14.5, 'body')}>
          {title}
        </h3>
        <div className="flex items-center gap-2">
          {meta != null && (
            <span className="tabular-nums text-content-muted" style={fs(12, 'caption')}>
              {meta}
            </span>
          )}
          {action}
        </div>
      </div>
      {children}
    </section>
  );
}

/** Rows set into one card, each on its own inset. */
export function HubRows({ children }: { children: React.ReactNode }): React.ReactElement {
  return <ul className={`${HUB_CARD} m-0 flex list-none flex-col gap-1.5 p-1.5`}>{children}</ul>;
}

export function HubRow({
  children,
  muted = false,
  className = '',
}: {
  children: React.ReactNode;
  muted?: boolean;
  className?: string;
}): React.ReactElement {
  return (
    <li className={`${HUB_INSET} group flex items-center gap-3 px-3 py-2.5 ${muted ? 'opacity-70' : ''} ${className}`}>
      {children}
    </li>
  );
}

/** A round icon button for row actions. */
export function HubIconButton({
  label,
  onClick,
  danger = false,
  children,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`grid size-8 flex-none place-items-center rounded-full text-content-muted transition-colors hover:bg-surface-card ${danger ? 'hover:text-danger' : 'hover:text-content'}`}
    >
      {children}
    </button>
  );
}

/** The small text pill rows carry (a month, a country). */
export function HubPill({ children, tone }: { children: React.ReactNode; tone?: string }): React.ReactElement {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-edge-faint bg-surface-card px-2 py-0.5 text-content-secondary"
      style={{ ...fs(11, 'caption'), color: tone }}
    >
      {children}
    </span>
  );
}

/** One empty state for every tab: an icon in a soft disc, what is missing and what to do. */
export function HubEmpty({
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
    <div className={`${HUB_CARD} relative flex flex-col items-center gap-2 overflow-hidden px-6 py-9 text-center`}>
      <HubGlow />
      <span className="relative grid size-12 place-items-center rounded-full bg-surface-tertiary text-content-secondary">
        <Icon size={20} strokeWidth={1.8} />
      </span>
      <div className="relative font-semibold text-content" style={fs(14.5, 'body')}>
        {title}
      </div>
      {hint && (
        <div className="relative max-w-sm text-content-muted" style={fs(12.5, 'caption')}>
          {hint}
        </div>
      )}
      {action && <div className="relative mt-2">{action}</div>}
    </div>
  );
}

/** A way out to Dawarich (addon): its logo, what it does here, and the arrow. */
export function HubDawarichEntry({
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
      className={`${HUB_CARD} group flex items-center gap-3.5 px-4 py-3 text-start transition-colors hover:bg-surface-hover`}
    >
      <span className="flex size-9 flex-none overflow-hidden rounded-full">
        <DawarichIcon size={36} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-content" style={fs(13.5, 'body')}>
          {title}
        </span>
        <span className="block truncate text-content-muted" style={fs(11.5, 'caption')}>
          {hint}
        </span>
      </span>
      <ChevronRight
        size={16}
        className="flex-none text-content-faint transition-transform group-hover:translate-x-0.5"
      />
    </button>
  );
}

/** The one primary action of a tab, in the accent. */
export function HubPrimary({
  onClick,
  disabled,
  Icon,
  children,
  type = 'button',
}: {
  onClick?: () => void;
  disabled?: boolean;
  Icon?: LucideIcon;
  children: React.ReactNode;
  type?: 'button' | 'submit';
}): React.ReactElement {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center justify-center gap-1.5 rounded-[11px] bg-accent px-3.5 py-2 font-medium text-accent-text transition-opacity hover:opacity-90 disabled:opacity-40"
      style={fs(13, 'body')}
    >
      {Icon && <Icon size={14} strokeWidth={2.2} />}
      {children}
    </button>
  );
}

export function HubGhost({
  onClick,
  Icon,
  children,
}: {
  onClick: () => void;
  Icon?: LucideIcon;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium text-content-secondary transition-colors hover:bg-surface-hover hover:text-content"
      style={fs(12.5, 'caption')}
    >
      {Icon && <Icon size={14} />}
      {children}
    </button>
  );
}
