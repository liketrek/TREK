import CustomSelect from '../../../components/shared/CustomSelect'
import type { Category, TranslationFn } from '../../../types'
import { categoryMeta, NO_CATEGORY_META, tint } from './collectionsMobileModel'

interface MCollCategoryPickerProps {
  categories: Category[]
  value: number | null
  onChange: (id: number | null) => void
  t: TranslationFn
}

function categoryIcon({ icon: Icon, color }: typeof NO_CATEGORY_META) {
  return (
    <span className="grid size-6 place-items-center rounded-lg" style={{ background: tint(color, '1f'), color }}>
      <Icon size={14} strokeWidth={2} aria-hidden />
    </span>
  )
}

export default function MCollCategoryPicker({ categories, value, onChange, t }: MCollCategoryPickerProps) {
  const noCategory = { value: '', label: t('collections.noCategory'), icon: categoryIcon(NO_CATEGORY_META) }
  const selected = categories.find(category => category.id === value)
  return (
    <CustomSelect
      value={selected?.id ?? noCategory.value}
      ariaLabel={`${t('collections.category')}: ${selected?.name ?? noCategory.label}`}
      options={[
        noCategory,
        ...categories.map(category => ({
          value: category.id,
          label: category.name,
          icon: categoryIcon(categoryMeta(category) ?? NO_CATEGORY_META),
        })),
      ]}
      onChange={id => onChange(typeof id === 'number' ? id : null)}
    />
  )
}
