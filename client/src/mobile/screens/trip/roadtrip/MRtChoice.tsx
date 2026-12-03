import { ArrowRight, Check, type LucideIcon } from 'lucide-react';
import { selectionHaptic } from '../../../../native/haptics';

export default function MRtChoice({
  active,
  onClick,
  children,
  icon: Icon,
  disabled,
}: {
  active: boolean;
  onClick: () => void;
  children: string;
  icon: LucideIcon;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      onClick={() => {
        selectionHaptic();
        onClick();
      }}
      className={`flex min-h-11 min-w-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-start text-caption font-semibold leading-tight disabled:opacity-40 ${
        active ? 'border-m-act bg-m-sheetop text-m-ink' : 'border-transparent bg-m-ic text-m-ink'
      }`}
    >
      <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-m-ic text-m-ink" aria-hidden>
        <Icon size={14} strokeWidth={2} className={Icon === ArrowRight ? 'rtl:rotate-180' : undefined} />
      </span>
      <span className="min-w-0 flex-1 hyphens-auto [overflow-wrap:anywhere]">{children}</span>
      <span className="grid size-3.5 shrink-0 place-items-center" aria-hidden>
        {active && <Check size={14} strokeWidth={2} />}
      </span>
    </button>
  );
}
