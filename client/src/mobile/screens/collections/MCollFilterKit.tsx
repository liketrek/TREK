import { Check, ChevronRight, SlidersHorizontal, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { TranslationFn } from '../../../types';
import MDancingTrek, { type TrekScene } from '../../components/MDancingTrek';
import MSheet from '../../components/MSheet';
import { FormSheetBody, FormSheetHeader } from '../trip/sheets/PlSheetChrome';

export function CollFiltersSheet({
  open,
  onClose,
  t,
  children,
}: {
  open: boolean;
  onClose: () => void;
  t: TranslationFn;
  children: ReactNode;
}) {
  const title = t('places.filters');
  return (
    <MSheet open={open} onClose={onClose} variant="bottom" ariaLabel={title}>
      <FormSheetHeader icon={SlidersHorizontal} title={title} onClose={onClose} closeLabel={t('common.close')} />
      <FormSheetBody>{children}</FormSheetBody>
    </MSheet>
  );
}

export function CollFilterSection({
  icon: Icon,
  label,
  value,
  expanded,
  onToggle,
  children,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  expanded: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="border-b border-m-rowbr last:border-b-0">
      <button
        type="button"
        aria-label={`${label}, ${value}`}
        aria-expanded={expanded}
        onClick={onToggle}
        className="flex min-h-11 w-full items-center gap-2 rounded-xl px-2 py-2 text-start active:bg-m-ic"
      >
        <Icon size={16} className="flex-none text-m-muted" aria-hidden />
        <span className="min-w-0 flex-1 text-body font-semibold text-m-ink">{label}</span>
        <span dir="auto" className="max-w-[42%] truncate text-caption text-m-muted">
          {value}
        </span>
        <ChevronRight
          size={15}
          className={`flex-none text-m-muted ${expanded ? 'rotate-90' : 'rtl:rotate-180'}`}
          aria-hidden
        />
      </button>
      {expanded && <div className="mb-2 rounded-xl bg-m-card p-1">{children}</div>}
    </div>
  );
}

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
      aria-pressed={on}
      className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-2.5 py-2 text-control font-medium text-m-ink ${on ? 'bg-m-ic' : ''}`}
    >
      {icon}
      <span dir="auto" className="min-w-0 flex-1 truncate text-start">
        {label}
      </span>
      {count != null && <span className="font-geist text-caption font-bold text-m-faint">{count}</span>}
      {on && <Check size={15} strokeWidth={2.2} className="flex-none text-m-muted" aria-hidden />}
    </button>
  );
}

export function EmptyNote({ icon, scene, title }: { icon?: ReactNode; scene?: TrekScene; title: string }) {
  const compact = Boolean(icon) || scene === 'search';
  return (
    <div
      className={`flex flex-col items-center justify-center gap-2 px-6 text-center ${compact ? 'mt-2 rounded-2xl bg-m-sheetop py-6' : 'min-h-[60vh]'}`}
    >
      {scene ? (
        <MDancingTrek scene={scene} size={compact ? 64 : undefined} className="mb-2" />
      ) : (
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-m-ic text-m-faint">{icon}</span>
      )}
      <p className="font-geist text-control font-medium text-m-muted">{title}</p>
    </div>
  );
}
