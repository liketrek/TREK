import { focusRevealedEditor } from '../../../../components/shared/dialogFocus'
import { useEffect, useRef, useState } from 'react'
import { Check, Flag, ListChecks, Plus, User } from 'lucide-react'
import type { TodoCreateItemRequest } from '@trek/shared'
import MSheet from '../../../components/MSheet'
import MarkdownEditable from '../../../../components/shared/MarkdownEditable'
import { Eyebrow, FIELD_AREA_CLS, FIELD_CLS, FormSheetBody, FormSheetFooter, FormSheetHeader, FormSheetSection, SheetDateField } from '../sheets/PlSheetChrome'
import { avatarSrc } from '../../../../utils/avatarSrc'
import type { TodoItem, TripMember } from '../../../../types'
import type { TripPlanner } from '../MTripShell'
import { PRIORITY_COLOR, PRIORITY_LABEL, PRIORITY_LEVELS } from './listsModel'
import { useTaskForm } from '../../../../components/Todo/useTaskForm'
import { taskUpdatePayload } from '../../../../components/Todo/todoListModel'

export interface MTaskSheetProps {
  planner: TripPlanner
  open: boolean
  /** null = create a new task; a live id re-derives the row each render (WebSocket-safe). */
  itemId: number | null
  categories: string[]
  members: TripMember[]
  defaultCategory?: string | null
  onClose: () => void
}

/**
 * Add/Edit task sheet (spec 03 §4.7 `openTask` / progress-card "New task"):
 * name, description, list (category), due date, assignee and priority.
 */
export default function MTaskSheet({ planner, open, itemId, categories, members, defaultCategory, onClose }: MTaskSheetProps) {
  const { t, toast, tripId, tripActions } = planner

  const liveItem = itemId != null ? planner.todoItems.find(i => i.id === itemId) ?? null : null
  const heldRef = useRef<TodoItem | null>(null)
  if (liveItem) heldRef.current = liveItem
  const item = itemId != null ? (liveItem ?? heldRef.current) : null

  const { name, setName, fields, patchFields, saving, load, saveWith } = useTaskForm(null)
  const { desc: description, dueDate, category, assignedUserId, priority } = fields
  const [addingCategory, setAddingCategory] = useState(false)
  const [categoryDraft, setCategoryDraft] = useState('')

  useEffect(() => {
    if (!open) return
    load(item, defaultCategory)
    setAddingCategory(false)
    setCategoryDraft('')
  }, [open, item, defaultCategory, load])

  const confirmCategory = () => {
    const trimmed = categoryDraft.trim()
    if (trimmed) patchFields({ category: trimmed })
    setCategoryDraft('')
    setAddingCategory(false)
  }

  const handleDelete = async () => {
    if (!item) return
    try {
      await tripActions.deleteTodoItem(tripId, item.id)
      onClose()
    } catch {
      toast.error(t('common.error'))
    }
  }

  const handleSave = async () => {
    const trimmedName = name.trim()
    if (!trimmedName || saving) return
    await saveWith(async () => {
      if (item) {
        await tripActions.updateTodoItem(tripId, item.id, taskUpdatePayload(name, fields))
      } else {
        const payload: TodoCreateItemRequest = {
          name: trimmedName,
          description: description || undefined,
          due_date: dueDate || undefined,
          category: category || undefined,
          assigned_user_id: assignedUserId ?? undefined,
          priority,
        }
        await tripActions.addTodoItem(tripId, payload)
      }
      onClose()
    }, () => toast.error(t('common.error')))
  }

  const pillCls = (active: boolean) =>
    `flex min-h-10 items-center gap-1.5 rounded-full border border-transparent px-3 py-1.5 text-caption font-semibold ${
      active ? 'bg-m-act text-m-actfg' : 'border-m-rowbr bg-m-sheetop text-m-ink'
    }`

  return (
    <MSheet open={open} onClose={onClose} form ariaLabel={item ? t('todo.detail.title') : t('todo.newItem')}>
      <FormSheetHeader icon={ListChecks} title={item ? t('todo.detail.title') : t('todo.newItem')} onClose={onClose} closeLabel={t('common.close')} />

      <FormSheetBody>
        <FormSheetSection>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder={t('todo.namePlaceholder')}
            className={FIELD_CLS}
          />

          <Eyebrow className="mb-[5px] mt-3 uppercase">{t('todo.detail.description')}</Eyebrow>
          <MarkdownEditable
            value={description}
            canEdit
            editLabel={t('todo.editDescription')}
            className="rounded-xl border border-m-rowbr bg-m-sheetop px-3 py-2.5 text-control leading-snug text-m-ink [overflow-wrap:anywhere]"
            renderEditor={editor => (
              <textarea
                value={description}
                onChange={e => patchFields({ desc: e.target.value })}
                rows={3}
                {...editor}
                placeholder={t('todo.descriptionPlaceholder')}
                className={FIELD_AREA_CLS}
              />
            )}
          />
        </FormSheetSection>

        <FormSheetSection title={t('todo.detail.priority')} className="mt-4">
          <div className="flex min-h-11 flex-wrap items-center gap-1 rounded-full border border-m-rowbr bg-m-sheetop p-1">
            {PRIORITY_LEVELS.map(p => {
              const active = priority === p
              const color = PRIORITY_COLOR[p]
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => patchFields({ priority: p })}
                  aria-pressed={active}
                  className={`flex min-h-9 flex-1 items-center justify-center gap-1 rounded-full px-2 py-1 text-caption font-semibold ${
                    active ? 'bg-m-act text-m-actfg' : 'text-m-muted'
                  }`}
                >
                  {p === 0
                    ? t('todo.detail.noPriority')
                    : <>
                        <Flag size={12} strokeWidth={2} style={active ? undefined : { color }} aria-hidden />
                        {PRIORITY_LABEL[p]}
                      </>}
                </button>
              )
            })}
          </div>
        </FormSheetSection>

        <FormSheetSection title={t('todo.detail.category')} className="mt-4">
          <div className="flex flex-wrap gap-[6px]">
            <button type="button" onClick={() => patchFields({ category: '' })} className={pillCls(category === '')}>
              {t('todo.noCategory')}
            </button>
            {categories.map(cat => (
              <button key={cat} type="button" onClick={() => patchFields({ category: cat })} className={pillCls(category === cat)}>
                {cat}
              </button>
            ))}
            {/* A category nobody else uses yet (stored on this task or just typed)
                has nothing to switch to — it is the active label, not a choice. */}
            {category && !categories.includes(category) && (
              <span className={pillCls(true)}>{category}</span>
            )}
            {!addingCategory ? (
              <button
                type="button"
                onClick={() => setAddingCategory(true)}
                className={pillCls(false)}
              >
                <Plus size={12} strokeWidth={2.2} />
                {t('todo.addCategory')}
              </button>
            ) : (
              <div className="mt-1 flex w-full items-center gap-2">
                <input
                  type="text"
                  ref={focusRevealedEditor}
                  value={categoryDraft}
                  onChange={e => setCategoryDraft(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') { e.preventDefault(); confirmCategory() }
                    if (e.key === 'Escape') { setAddingCategory(false); setCategoryDraft('') }
                  }}
                  placeholder={t('todo.newCategory')}
                  className={`${FIELD_CLS} flex-1`}
                />
                <button
                  type="button"
                  onClick={confirmCategory}
                  disabled={!categoryDraft.trim()}
                  aria-label={t('common.add')}
                  className="flex h-10 w-10 flex-none items-center justify-center rounded-[12px] bg-m-act text-m-actfg disabled:opacity-40"
                >
                  <Check size={15} strokeWidth={2.4} />
                </button>
              </div>
            )}
          </div>

          <Eyebrow className="mb-[5px] mt-3 uppercase">{t('todo.detail.dueDate')}</Eyebrow>
          <SheetDateField value={dueDate} onChange={v => patchFields({ dueDate: v })} placeholder={t('todo.detail.dueDate')} />
        </FormSheetSection>

        <FormSheetSection title={t('todo.detail.assignedTo')} className="mt-4">
          <div className="flex flex-wrap gap-[6px]">
            <button type="button" onClick={() => patchFields({ assignedUserId: null })} className={pillCls(assignedUserId == null)}>
              <User size={12} strokeWidth={2.2} />
              {t('todo.unassigned')}
            </button>
            {members.map(m => {
              const active = assignedUserId === m.id
              const src = m.avatar_url || avatarSrc(m.avatar)
              return (
                <button key={m.id} type="button" onClick={() => patchFields({ assignedUserId: m.id })} className={pillCls(active)}>
                  <span className="flex h-4 w-4 flex-none items-center justify-center overflow-hidden rounded-full bg-m-act text-[0.5rem] font-bold text-m-actfg">
                    {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : m.username[0]?.toUpperCase()}
                  </span>
                  {m.username}
                </button>
              )
            })}
          </div>
        </FormSheetSection>
      </FormSheetBody>

      <FormSheetFooter
        onDelete={item ? handleDelete : undefined}
        deleteLabel={t('todo.detail.delete')}
        onCancel={onClose}
        cancelLabel={t('common.cancel')}
        onSubmit={handleSave}
        submitLabel={item ? t('todo.detail.save') : t('todo.detail.create')}
        submitDisabled={!name.trim() || saving}
      />
    </MSheet>
  )
}
