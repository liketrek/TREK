import { useId, useState, type ReactNode } from 'react'
import { CalendarDays, Flag, List, ListPlus, Plus, Text, User, type LucideIcon } from 'lucide-react'
import { useTranslation } from '../../i18n'
import { avatarSrc } from '../../utils/avatarSrc'
import CustomSelect from '../shared/CustomSelect'
import { CustomDatePicker } from '../shared/CustomDateTimePicker'
import NameDialog from '../shared/NameDialog'
import { Tooltip } from '../shared/Tooltip'
import MarkdownEditable from '../shared/MarkdownEditable'
import { DialogSection } from '../shared/DialogShell'
import { GRID_2, TEXTAREA } from '../shared/dialogParts'
import { PRIO_CONFIG, katColor, taskInputStyle, taskLabelClass, type Member, type TaskFieldValues } from './todoListModel'

interface TodoTaskFieldsProps {
  values: TaskFieldValues
  onChange: (patch: Partial<TaskFieldValues>) => void
  categories: string[]
  members: Member[]
  canEdit?: boolean
  /** 'dialog' draws the fields like the planner's dialogs: icon headings, list and due date side by side. */
  variant?: 'pane' | 'dialog'
}

/**
 * The fields a task is made of, shared by the detail pane and the new-task
 * dialog: description, priority, the list (a new one is named in a dialog), the due date and
 * who does it.
 */
export default function TodoTaskFields({ values, onChange, categories, members, canEdit = true, variant = 'pane' }: TodoTaskFieldsProps) {
  const { t } = useTranslation()
  const [namingList, setNamingList] = useState(false)
  const [listName, setListName] = useState('')
  const { desc, priority, category, dueDate, assignedUserId } = values
  const dialog = variant === 'dialog'
  const descriptionId = useId()
  const field = (icon: LucideIcon, label: string, controls: ReactNode, htmlFor?: string) => {
    const fieldLabel = <label className={dialog ? undefined : taskLabelClass} htmlFor={htmlFor}>{label}</label>
    return dialog
      ? <DialogSection icon={icon} label={fieldLabel}>{controls}</DialogSection>
      : <div>{fieldLabel}{controls}</div>
  }

  const confirmList = () => {
    const name = listName.trim()
    if (!name) return
    onChange({ category: name })
    setNamingList(false)
    setListName('')
  }

  const listField = field(
    List,
    t('todo.detail.category'),
    <div className="flex items-start gap-1.5">
      <div style={{ flex: 1, minWidth: 0 }}>
        <CustomSelect
          value={category}
          onChange={v => onChange({ category: String(v) })}
          options={[
            { value: '', label: t('todo.noCategory') },
            ...categories.map(c => ({
              value: c, label: c,
              icon: <span style={{ width: 8, height: 8, borderRadius: '50%', background: katColor(c, categories), display: 'inline-block' }} />,
            })),
            ...(category && !categories.includes(category) ? [{
              value: category, label: `${category} (${t('todo.newCategoryLabel')})`,
              icon: <span style={{ width: 8, height: 8, borderRadius: '50%', background: katColor(category, categories), display: 'inline-block' }} />,
            }] : []),
          ]}
          placeholder={t('todo.noCategory')}
          size="sm"
          disabled={!canEdit}
        />
      </div>
      {canEdit && (
        <Tooltip label={t('todo.addCategory')}>
          <button type="button" onClick={() => setNamingList(true)} aria-label={t('todo.addCategory')}
            className={dialog
              ? 'trek-form-square grid flex-none place-items-center rounded-[10px] border border-edge bg-surface-input text-content-muted hover:bg-surface-hover'
              : 'grid w-9 flex-none self-stretch place-items-center rounded-[10px] bg-surface-tertiary text-content-muted'}>
            <Plus size={14} />
          </button>
        </Tooltip>
      )}
    </div>,
  )

  const dueField = field(
    CalendarDays,
    t('todo.detail.dueDate'),
    <CustomDatePicker value={dueDate} onChange={v => onChange({ dueDate: v })} />,
  )

  return (
    <>
      {field(Text, t('todo.detail.description'), dialog ? (
        <textarea id={descriptionId} value={desc} onChange={e => onChange({ desc: e.target.value })} disabled={!canEdit} rows={3}
          placeholder={t('todo.descriptionPlaceholder')} className={TEXTAREA} />
      ) : (
        <MarkdownEditable value={desc} canEdit={canEdit} editLabel={t('todo.editDescription')}
          className="text-content-secondary"
          style={{ ...taskInputStyle, minHeight: 84, lineHeight: 1.5, overflowWrap: 'break-word' }}
          renderEditor={editor => (
            <textarea value={desc} onChange={e => onChange({ desc: e.target.value })} rows={4} {...editor}
              placeholder={t('todo.descriptionPlaceholder')}
              style={{ ...taskInputStyle, resize: 'vertical', minHeight: 84 }} />
          )} />
      ), dialog ? descriptionId : undefined)}

      {field(Flag, t('todo.detail.priority'), (
        <div role="group" aria-label={t('todo.detail.priority')}
          className={dialog ? 'flex flex-wrap gap-1.5' : 'flex gap-0.5 rounded-[11px] bg-surface-tertiary p-[3px]'}>
          {[0, 1, 2, 3].map(p => {
            const cfg = PRIO_CONFIG[p]
            const isActive = priority === p
            return (
              <button type="button" key={p} onClick={() => onChange({ priority: p })} aria-pressed={isActive} disabled={!canEdit}
                className={dialog
                  ? `trek-form-chip inline-flex min-h-8 items-center justify-center gap-1.5 rounded-full border px-3 text-caption font-medium disabled:opacity-50 ${isActive ? 'border-transparent bg-accent text-accent-text' : 'border-edge bg-surface-input text-content-muted hover:bg-surface-hover'}`
                  : undefined}
                style={dialog ? undefined : {
                  flex: 1, height: 28, borderRadius: 8, border: 'none', cursor: canEdit ? 'pointer' : 'default',
                  fontSize: 'calc(11.5px * var(--fs-scale-caption, 1))', fontWeight: 600, fontFamily: 'inherit',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4,
                  background: isActive ? 'var(--bg-card)' : 'transparent',
                  boxShadow: isActive ? '0 1px 2px rgba(0,0,0,0.1)' : 'none',
                  color: isActive ? (cfg ? cfg.color : 'var(--text-primary)') : 'var(--text-faint)',
                  transition: 'all 0.12s',
                }}>
                {cfg ? <><Flag size={10} />{cfg.label}</> : t('todo.detail.noPriority')}
              </button>
            )
          })}
        </div>
      ))}

      {dialog ? <div className={GRID_2}>{listField}{dueField}</div> : <>{listField}{dueField}</>}

      {field(User, t('todo.detail.assignedTo'), (
        <CustomSelect
          value={String(assignedUserId ?? '')}
          onChange={v => onChange({ assignedUserId: v ? Number(v) : null })}
          options={[
            { value: '', label: t('todo.unassigned'), icon: <User size={14} className="text-content-faint" /> },
            ...members.map(m => ({
              value: String(m.id),
              label: m.is_guest ? `${m.username} · ${t('members.guest')}` : m.username,
              icon: m.avatar ? (
                <img src={avatarSrc(m.avatar)!} style={{ width: 18, height: 18, borderRadius: '50%', objectFit: 'cover' as const }} alt="" />
              ) : (
                <span style={{ width: 18, height: 18, borderRadius: '50%', background: 'var(--bg-tertiary)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 'calc(10px * var(--fs-scale-caption, 1))', color: 'var(--text-muted)', fontWeight: 700 }}>
                  {m.username.charAt(0).toUpperCase()}
                </span>
              ),
            })),
          ]}
          placeholder={t('todo.unassigned')}
          size="sm"
          disabled={!canEdit}
        />
      ))}

      <NameDialog
        open={namingList}
        title={t('todo.addCategory')}
        icon={ListPlus}
        placeholder={t('todo.newCategory')}
        confirmLabel={t('common.add')}
        value={listName}
        onChange={setListName}
        onConfirm={confirmList}
        onClose={() => { setNamingList(false); setListName('') }}
      />
    </>
  )
}
