import { Check, ChevronDown, Coins, Search } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from '../../../../i18n';
import MSheet from '../../../components/MSheet';
import { FormSheetHeader } from './PlSheetChrome';

export default function MCurrencyPicker({
  value,
  options,
  onChange,
  label,
  title,
  className,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (currency: string) => void;
  label?: string;
  title?: string;
  className?: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const found = query ? options.filter((option) => option.label.toLowerCase().includes(query)) : options;
  const current = found.find((option) => option.value === value);
  const shown = current ? [current, ...found.filter((option) => option !== current)] : found;
  const heading = title ?? t('costs.showIn');

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setSearch('');
          setOpen(true);
        }}
        aria-label={label ?? heading}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={
          className ??
          'm-round-control inline-flex min-h-11 flex-none items-center gap-2 rounded-full px-3 text-body font-semibold text-m-ink active:bg-[color:var(--m-ic)]'
        }
      >
        {value}
        <ChevronDown size={14} className="text-m-muted" aria-hidden />
      </button>
      <MSheet open={open} onClose={() => setOpen(false)} variant="bottom" wideWidth="compact" ariaLabel={heading}>
        <FormSheetHeader icon={Coins} title={heading} onClose={() => setOpen(false)} closeLabel={t('common.close')} />
        <label className="trek-field-focus mx-4 my-2 flex min-h-11 flex-none items-center gap-2 rounded-xl bg-[color:var(--m-ic)] px-3 text-m-muted">
          <Search size={16} aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('common.search')}
            aria-label={t('common.search')}
            className="min-w-0 flex-1 bg-transparent py-2 text-body text-m-ink outline-none placeholder:text-m-muted"
          />
        </label>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-4">
          {shown.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={option.value === value}
              onClick={() => {
                onChange(option.value);
                setOpen(false);
              }}
              className="flex min-h-11 w-full items-center justify-between gap-3 border-b border-[color:var(--m-rowbr)] px-2 py-2 text-start text-body font-medium text-m-ink last:border-b-0 active:bg-[color:var(--m-ic)]"
            >
              <span dir="auto">{option.label}</span>
              {option.value === value && <Check size={17} className="flex-none" aria-hidden />}
            </button>
          ))}
          {shown.length === 0 && (
            <p role="status" className="px-2 py-4 text-caption text-m-muted">
              {t('common.none')}
            </p>
          )}
        </div>
      </MSheet>
    </>
  );
}
