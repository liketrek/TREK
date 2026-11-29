import { Check, ChevronDown, Tag } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import type { TranslationFn } from '../../types';

/**
 * The tag filter of All places, shaped like the dropdowns beside it but with
 * several picks at once: a place shows when one of its lists or trips gives it a
 * tag of any of the picked names. Not drawn while no place has a tag.
 */
export default function TagFilterDropdown({
  tags,
  picked,
  onToggle,
  t,
}: {
  tags: readonly { name: string; color: string | null }[];
  picked: readonly string[];
  onToggle: (name: string) => void;
  t: TranslationFn;
}): React.ReactElement | null {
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

  if (tags.length === 0) return null;
  const label =
    picked.length === 0
      ? t('placeTags.filterAll')
      : picked.length === 1
        ? picked[0]
        : t('placeTags.filterCount', { count: picked.length });
  return (
    <div className="col-filter" ref={ref}>
      <button
        type="button"
        className={['col-filter-btn', open && 'open', picked.length === 0 && 'is-default'].filter(Boolean).join(' ')}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${t('placeTags.title')}: ${label}`}
      >
        <Tag size={13} />
        <span className="col-filter-lbl">{label}</span>
        <ChevronDown size={14} className="col-filter-chev" />
      </button>
      {open && (
        <div className="col-filter-pop" role="listbox" aria-multiselectable="true">
          {tags.map((tag) => {
            const on = picked.some((name) => name.toLowerCase() === tag.name.toLowerCase());
            return (
              <button
                key={tag.name}
                type="button"
                role="option"
                aria-selected={on}
                className={['col-filter-opt', on && 'on'].filter(Boolean).join(' ')}
                onClick={() => onToggle(tag.name)}
              >
                {/* The tag's own colour, the one data-driven value of the row. */}
                <span className="col-filter-dot" style={{ background: tag.color || 'var(--accent)' }} />
                <span className="col-filter-lbl">{tag.name}</span>
                {on && <Check size={13} className="col-filter-check" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
