import { Check, ChevronRight } from 'lucide-react';
import type { ComponentType, ReactNode } from 'react';

interface MMenuRowProps {
  icon?: ComponentType<{ size?: number; strokeWidth?: number }>;
  label: string;
  value?: number;
  valueLabel?: string;
  trailing?: ReactNode;
  current?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export default function MMenuRow({
  icon: Icon,
  label,
  value,
  valueLabel,
  trailing,
  current,
  disabled,
  onClick,
}: MMenuRowProps) {
  return (
    <button
      type="button"
      aria-current={current ? 'page' : undefined}
      disabled={disabled}
      onClick={onClick}
      className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-start active:bg-[color:var(--m-ic)]"
    >
      <span
        className="grid size-8 flex-none place-items-center rounded-lg bg-[color:var(--m-ic)] text-m-muted"
        aria-hidden="true"
      >
        {Icon && <Icon size={17} strokeWidth={2} />}
      </span>
      <span dir="auto" className="min-w-0 flex-1 break-words text-body font-semibold text-m-ink">
        {label}
      </span>
      {value != null && (
        <span className="flex-none text-caption font-semibold tabular-nums text-m-muted">
          <span aria-hidden={Boolean(valueLabel)}>{value}</span>
          {valueLabel && <span className="sr-only">{valueLabel}</span>}
        </span>
      )}
      {trailing}
      {current ? (
        <Check size={16} aria-hidden="true" className="flex-none text-m-ink" />
      ) : (
        <ChevronRight size={16} aria-hidden="true" className="flex-none text-m-muted rtl:rotate-180" />
      )}
    </button>
  );
}
