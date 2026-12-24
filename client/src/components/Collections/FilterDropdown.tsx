import { Check, ChevronDown } from 'lucide-react';
import React from 'react';
import { useDropdownOpen } from './useDropdownOpen';

export interface FilterOption {
  key: string | number;
  label: string;
  icon?: React.ReactNode;
  count?: number;
}

/** Small custom dropdown — compact trigger + click-away popover. */
export default function FilterDropdown({
  label,
  current,
  options,
  onSelect,
  lead,
}: {
  /** What the row filters or sorts by. Several triggers read "All" at once, so it is part of their name and tooltip. */
  label: string;
  current: string | number;
  options: FilterOption[];
  onSelect: (key: string | number) => void;
  lead: React.ReactNode;
}): React.ReactElement {
  const { open, setOpen, ref } = useDropdownOpen();

  const cur = options.find((o) => o.key === current) ?? options[0];
  const name = `${label}: ${cur.label}`;
  return (
    <div className="col-filter" ref={ref}>
      <button
        type="button"
        className={['col-filter-btn', open && 'open'].filter(Boolean).join(' ')}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={name}
        title={name}
      >
        {cur.icon ?? lead}
        <span className="col-filter-lbl">{cur.label}</span>
        <ChevronDown size={14} className="col-filter-chev" />
      </button>
      {open && (
        <div className="col-filter-pop" role="listbox" aria-label={label}>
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
