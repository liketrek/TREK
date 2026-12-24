import { tripTagKey } from '@trek/shared';
import { Check, ChevronDown, Tag } from 'lucide-react';
import React from 'react';
import type { TranslationFn } from '../../types';
import { useDropdownOpen } from './useDropdownOpen';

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
  const { open, setOpen, ref } = useDropdownOpen();

  if (tags.length === 0) return null;
  const label =
    picked.length === 0
      ? t('placeTags.filterAll')
      : picked.length === 1
        ? picked[0]
        : t('placeTags.filterCount', { count: picked.length });
  const name = `${t('placeTags.title')}: ${label}`;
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
        <Tag size={13} />
        <span className="col-filter-lbl">{label}</span>
        <ChevronDown size={14} className="col-filter-chev" />
      </button>
      {open && (
        <div className="col-filter-pop" role="listbox" aria-multiselectable="true">
          {tags.map((tag) => {
            const on = picked.some((name) => tripTagKey(name) === tripTagKey(tag.name));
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
