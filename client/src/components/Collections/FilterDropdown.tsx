import { Check, ChevronDown } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';

export interface FilterOption {
  key: string | number;
  label: string;
  icon?: React.ReactNode;
  count?: number;
}

/** Small custom dropdown — compact trigger + click-away popover. */
export default function FilterDropdown({
  current,
  options,
  onSelect,
  lead,
}: {
  current: string | number;
  options: FilterOption[];
  onSelect: (key: string | number) => void;
  lead: React.ReactNode;
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const cur = options.find((o) => o.key === current) ?? options[0];
  return (
    <div className="col-filter" ref={ref}>
      <button
        type="button"
        className={['col-filter-btn', open && 'open', cur.key === options[0]?.key && 'is-default']
          .filter(Boolean)
          .join(' ')}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={cur.label}
      >
        {cur.icon ?? lead}
        <span className="col-filter-lbl">{cur.label}</span>
        <ChevronDown size={14} className="col-filter-chev" />
      </button>
      {open && (
        <div className="col-filter-pop" role="listbox">
          {options.map((o) => (
            <button
              key={o.key}
              type="button"
              role="option"
              aria-selected={o.key === current}
              className={['col-filter-opt', o.key === current && 'on'].filter(Boolean).join(' ')}
              onClick={() => {
                onSelect(o.key);
                setOpen(false);
              }}
            >
              {o.icon ?? <span className="col-filter-dot ghost" />}
              <span className="col-filter-lbl">{o.label}</span>
              {o.count != null && <span className="col-filter-count">{o.count}</span>}
              {o.key === current && <Check size={13} className="col-filter-check" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
