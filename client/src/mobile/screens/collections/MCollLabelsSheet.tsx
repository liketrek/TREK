import { useEffect, useState } from 'react'
import { Check, Pencil, Tag, Trash2 } from 'lucide-react'
import type { CollectionLabelUpdateRequest } from '@trek/shared'
import type { TranslationFn } from '../../../types'
import type { LabelOption } from '../../../pages/collections/collectionsModel'
import MSheet from '../../components/MSheet'
import { SWATCH_COLORS } from './collectionsMobileModel'
import MIconBtn from '../../components/MIconBtn'
import { FIELD_CLS, FORM_LABEL_CLS, FormSheetBody, FormSheetFooter, FormSheetHeader, FormSheetSection } from '../trip/sheets/PlSheetChrome'
import MCollColorSwatches from './MCollColorSwatches'

export type MCollLabelsMode = 'manage' | 'assign'

interface MCollLabelsSheetProps {
  open: boolean
  mode: MCollLabelsMode
  labels: LabelOption[]
  /** Selection size, for the assign title. */
  selectedCount: number
  onCreate: (name: string, color?: string) => Promise<void>
  onUpdate: (labelId: number, body: CollectionLabelUpdateRequest) => Promise<void>
  onDelete: (labelId: number) => Promise<void>
  onAssign: (labelIds: number[]) => Promise<void>
  onSwitchToManage: () => void
  onClose: () => void
  t: TranslationFn
}

/**
 * The list's custom labels. Manage mode creates / renames / recolours /
 * deletes labels; assign mode toggles labels onto the current selection.
 */
export default function MCollLabelsSheet({
  open, mode, labels, selectedCount, onCreate, onUpdate, onDelete, onAssign, onSwitchToManage, onClose, t,
}: MCollLabelsSheetProps) {
  const [name, setName] = useState('')
  const [color, setColor] = useState(SWATCH_COLORS[0])
  const [editingId, setEditingId] = useState<number | null>(null)
  const [checked, setChecked] = useState<number[]>([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) return
    setName('')
    setColor(SWATCH_COLORS[0])
    setEditingId(null)
    setChecked([])
  }, [open])

  const startEdit = (label: LabelOption) => {
    setEditingId(label.id)
    setName(label.name)
    setColor(label.color || SWATCH_COLORS[0])
  }

  const submit = async () => {
    const trimmed = name.trim()
    if (!trimmed || busy) return
    setBusy(true)
    try {
      if (editingId != null) await onUpdate(editingId, { name: trimmed, color })
      else await onCreate(trimmed, color)
      setName('')
      setColor(SWATCH_COLORS[0])
      setEditingId(null)
    } finally {
      setBusy(false)
    }
  }

  const remove = async (labelId: number) => {
    if (busy) return
    setBusy(true)
    try {
      await onDelete(labelId)
    } finally {
      setBusy(false)
    }
  }

  const assign = async () => {
    if (checked.length === 0 || busy) return
    setBusy(true)
    try {
      await onAssign(checked)
    } finally {
      setBusy(false)
    }
  }

  const toggleChecked = (id: number) =>
    setChecked(checked.includes(id) ? checked.filter(x => x !== id) : [...checked, id])

  const title = mode === 'assign' ? t('collections.labels.assignN', { count: selectedCount }) : t('collections.labels.manage')

  const managing = mode === 'manage'
  const colorLabel = t('collections.listColor')
  const manageCancel = () => {
    if (editingId == null) {
      onClose()
      return
    }
    setEditingId(null)
    setName('')
    setColor(SWATCH_COLORS[0])
  }

  return (
    <MSheet open={open} onClose={onClose} ariaLabel={title} form>
      <FormSheetHeader icon={Tag} title={title} onClose={onClose} closeLabel={t('common.close')} />
      <FormSheetBody className="space-y-4">
        {managing && (
          <FormSheetSection>
            <label className="block space-y-1.5">
              <span className={`block ${FORM_LABEL_CLS}`}>{t('collections.labels.name')}</span>
              <input
                value={name}
                onChange={e => setName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') void submit() }}
                placeholder={t('collections.labels.namePlaceholder')}
                className={FIELD_CLS}
              />
            </label>
            <div className={`mt-3 ${FORM_LABEL_CLS}`}>{colorLabel}</div>
            <MCollColorSwatches color={color} onPick={setColor} label={colorLabel} />
          </FormSheetSection>
        )}
        {labels.length === 0 ? (
          <div className="flex flex-col items-center gap-1.5 rounded-[14px] bg-m-ic px-3 py-4 text-center">
            <Tag size={18} className="text-m-muted" aria-hidden />
            <p className="m-0 text-control font-medium text-m-ink">{t('collections.labels.empty')}</p>
            {!managing && <p className="m-0 text-caption text-m-muted">{t('collections.labels.emptyHint')}</p>}
          </div>
        ) : (
          <ul className="divide-y divide-m-rowbr overflow-hidden rounded-[14px] border border-m-rowbr bg-m-sheetop">
            {labels.map(label => {
              const swatch = label.color || SWATCH_COLORS[0]
              const on = checked.includes(label.id)
              const rowContent = (
                <>
                  <span className="size-2.5 flex-none rounded-full" style={{ background: swatch }} aria-hidden />
                  <span dir="auto" className="min-w-0 flex-1 truncate text-control font-medium text-m-ink">{label.name}</span>
                  <span className="tabular-nums text-caption text-m-muted">{label.count}</span>
                </>
              )
              return (
                <li key={label.id} className={managing && editingId === label.id ? 'bg-m-ic' : undefined}>
                  {managing ? (
                    <div className="flex min-h-12 items-center gap-2 px-3 py-1">
                      {rowContent}
                      <MIconBtn variant="neutral" size={40} ariaLabel={t('common.edit')} disabled={busy} onClick={() => startEdit(label)}>
                        <Pencil size={15} aria-hidden />
                      </MIconBtn>
                      <MIconBtn variant="neutral" size={40} ariaLabel={t('common.delete')} disabled={busy} onClick={() => void remove(label.id)}>
                        <Trash2 size={15} className="text-danger" aria-hidden />
                      </MIconBtn>
                    </div>
                  ) : (
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => toggleChecked(label.id)}
                      className={`flex min-h-12 w-full items-center gap-2 px-3 py-2 text-start ${on ? 'bg-m-ic' : ''}`}
                    >
                      {rowContent}
                      <span className="grid size-5 flex-none place-items-center rounded-md border border-m-rowbr" aria-hidden>
                        {on && <Check size={14} strokeWidth={2.5} />}
                      </span>
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </FormSheetBody>
      <FormSheetFooter
        onCancel={managing ? manageCancel : onSwitchToManage}
        cancelLabel={t(managing ? 'common.cancel' : 'collections.labels.manage')}
        onSubmit={managing ? () => void submit() : () => void assign()}
        submitLabel={t(!managing ? 'collections.labels.assign' : editingId == null ? 'collections.labels.add' : 'common.save')}
        submitDisabled={busy || (managing ? !name.trim() : checked.length === 0)}
      />
    </MSheet>
  )
}
