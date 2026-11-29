import { useState, type ReactNode } from 'react'
import { Check, ChevronDown, ChevronUp } from 'lucide-react'
import type { Category, TranslationFn } from '../../../types'
import { categoryMeta, NO_CATEGORY_META, tint } from './collectionsMobileModel'

interface MCollCategoryPickerProps {
  categories: Category[]
  value: number | null
  onChange: (id: number | null) => void
  /**
   * `tile` puts the category in front of the place's name as a tinted tile, with the
   * name field (the children) beside it: the category belongs to the place, and the
   * form loses a whole row. `row` is the full-width trigger.
   */
  variant?: 'row' | 'tile'
  children?: ReactNode
  t: TranslationFn
}

/**
 * Category dropdown of the add/edit-place sheets: a trigger row with the tinted
 * 26px icon chip and an overlay list of "No category" + the admin categories.
 */
export default function MCollCategoryPicker({ categories, value, onChange, variant = 'row', children, t }: MCollCategoryPickerProps) {
  const [open, setOpen] = useState(false)

  const selected = value != null ? categories.find(c => c.id === value) ?? null : null
  const selectedMeta = (selected && categoryMeta(selected)) || NO_CATEGORY_META
  const SelectedIcon = selectedMeta.icon
  const Chevron = open ? ChevronUp : ChevronDown

  const options: { id: number | null; name: string }[] = [
    { id: null, name: t('collections.noCategory') },
    ...categories.map(c => ({ id: c.id, name: c.name })),
  ]

  const trigger = variant === 'tile' ? (
    <button
      type="button"
      onClick={() => setOpen(v => !v)}
      aria-expanded={open}
      aria-label={`${t('collections.category')}: ${selected?.name ?? t('collections.noCategory')}`}
      className="flex h-[42px] w-[42px] flex-none items-center justify-center rounded-full border border-m-rowbr"
      style={{ background: tint(selectedMeta.color, '1f'), color: selectedMeta.color }}
    >
      <SelectedIcon size={17} strokeWidth={2.2} />
    </button>
  ) : (
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="flex h-[42px] w-full items-center gap-[9px] rounded-full border border-[color:var(--m-rowbr)] bg-[color:var(--m-ic)] pe-[14px] ps-[8px] text-start"
      >
        <span
          className="flex h-[28px] w-[28px] flex-none items-center justify-center rounded-full"
          style={{ background: tint(selectedMeta.color, '1f'), color: selectedMeta.color }}
        >
          <SelectedIcon size={14} strokeWidth={2.2} />
        </span>
        <span className="min-w-0 flex-1 truncate text-[0.8125rem] font-semibold text-m-ink">
          {selected?.name ?? t('collections.noCategory')}
        </span>
        <Chevron size={15} strokeWidth={2.2} className="flex-none text-m-faint" />
      </button>
  )

  return (
    <div className="relative">
      {variant === 'tile' ? <div className="flex items-center gap-2">{trigger}<div className="min-w-0 flex-1">{children}</div></div> : trigger}
      {open && (
        <div className="absolute inset-x-0 top-[calc(100%+6px)] z-[5] max-h-[210px] overflow-y-auto rounded-[14px] border border-[color:var(--m-rowbr)] bg-m-sheetop shadow-[0_20px_44px_-18px_rgba(0,0,0,.45)]">
          {options.map((opt, i) => {
            const cat = opt.id != null ? categories.find(c => c.id === opt.id) ?? null : null
            const meta = (cat && categoryMeta(cat)) || NO_CATEGORY_META
            const Icon = meta.icon
            const sel = value === opt.id
            return (
              <button
                key={opt.id ?? 'none'}
                type="button"
                onClick={() => { onChange(opt.id); setOpen(false) }}
                className={`flex w-full items-center gap-[10px] px-[13px] py-[10px] text-start ${i > 0 ? 'border-t border-[color:var(--m-rowbr)]' : ''}`}
                style={sel ? { background: tint(meta.color, '10') } : undefined}
              >
                <span
                  className="flex h-[26px] w-[26px] flex-none items-center justify-center rounded-lg"
                  style={{ background: tint(meta.color, '1f'), color: meta.color }}
                >
                  <Icon size={14} strokeWidth={2.2} />
                </span>
                <span className="min-w-0 flex-1 truncate text-[0.8125rem] font-semibold text-m-ink">{opt.name}</span>
                {sel && <Check size={15} strokeWidth={2.6} style={{ color: meta.color }} />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
