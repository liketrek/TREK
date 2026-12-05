import { Check, CircleCheck, Minus } from 'lucide-react';
import { useId } from 'react';
import MProgress from '../../../components/MProgress';

/** Checkbox-sized icon in a full touch target, separate from the row that opens details. */
export default function MChecklistCheck({
  label,
  checked,
  partial = false,
  onToggle,
  disabled,
}: {
  label: string;
  checked: boolean;
  partial?: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={checked}
      disabled={disabled}
      onClick={onToggle}
      className="grid size-11 flex-none place-items-center rounded-xl disabled:opacity-65"
    >
      <span
        className={`grid size-[22px] place-items-center rounded-[7px] border-[1.5px] ${
          checked ? 'border-m-act bg-m-act text-m-actfg' : 'border-[color:var(--m-checkbr)] text-m-ink'
        }`}
      >
        {checked && <Check size={12} strokeWidth={3} aria-hidden />}
        {!checked && partial && <Minus size={13} strokeWidth={2.5} aria-hidden />}
      </span>
    </button>
  );
}

export function MChecklistProgress({ label, done, total }: { label: string; done: number; total: number }) {
  const id = useId();
  return (
    <div className="min-w-0 flex-1 space-y-1.5">
      <div id={id} className="flex items-center gap-1.5 text-caption font-medium tabular-nums text-m-muted">
        <CircleCheck size={14} className="flex-none" aria-hidden />
        <span>{label}</span>
      </div>
      <div role="progressbar" aria-labelledby={id} aria-valuemax={total} aria-valuenow={done}>
        <MProgress value={(done / total) * 100} />
      </div>
    </div>
  );
}
