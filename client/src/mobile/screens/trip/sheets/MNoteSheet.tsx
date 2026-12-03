import { useEffect, useId, useRef, useState } from 'react'
import MSheet from '../../../components/MSheet'
import { ChevronDown, FileText, X } from 'lucide-react'
import MIconBtn from '../../../components/MIconBtn'
import { DAY_NOTE_DETAIL_MAX, NOTE_ICONS, dayNoteNearLimit, getNoteIcon } from '../../../../components/Planner/DayPlanSidebar.constants'
import { noteSurface } from '../../../../components/Planner/noteSurface'
import NoteColorPicker from '../../../../components/shared/NoteColorPicker'
import NoteFormatToolbar from '../../../../components/shared/NoteFormatToolbar'
import { useTripStore } from '../../../../store/tripStore'
import { dayNoteDraft, writeDayNote } from '../../../../hooks/useDayNotes'
import { splitNoteTime, writeNoteTime } from '../../../../utils/dayNoteTime'
import MConfirmSheet from '../../settings/MConfirmSheet'
import { FIELD_AREA_CLS, FIELD_CLS, FORM_LABEL_CLS, FormSheetBody, FormSheetDisclosure, FormSheetFooter, FormSheetHeader, FormSheetSection } from './PlSheetChrome'
import type { DayNote } from '../../../../types'
import type { TripPlanner } from '../MTripShell'

/** shell.openSheet('note', payload) — omit `note` to create on the day. */
export interface MNoteSheetPayload {
  dayId?: number
  note?: DayNote
}

export interface MNoteSheetProps {
  planner: TripPlanner
  open: boolean
  payload?: MNoteSheetPayload
  onClose: () => void
}

/**
 * The day-note fields are entered separately and saved through the shared day-note write.
 */
export default function MNoteSheet({ planner, open, payload, onClose }: MNoteSheetProps) {
  const { t, toast, tripId, selectedDayId, tripActions, days } = planner
  const id = useId()

  const [icon, setIcon] = useState('FileText')
  const [color, setColor] = useState<string | null>(null)
  const [iconOpen, setIconOpen] = useState(false)
  const [appearanceOpen, setAppearanceOpen] = useState(false)
  const [formatOpen, setFormatOpen] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [detail, setDetail] = useState('')
  const [time, setTime] = useState('')
  const detailRef = useRef<HTMLTextAreaElement | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  // Open-time snapshot — the payload disappears with shell.sheet on close, but
  // the sheet still shows through its exit animation.
  const [sheetPayload, setSheetPayload] = useState<MNoteSheetPayload | undefined>(undefined)

  // Keyed on what the payload points AT, not on its object identity — a caller
  // that rebuilds the payload inline (or a store refresh of the note) must not
  // reseed the fields under the user's fingers.
  const payloadNoteId = payload?.note?.id
  const payloadDayId = payload?.dayId
  useEffect(() => {
    if (!open) return
    const draft = dayNoteDraft(payload?.note)
    const fields = splitNoteTime(draft.time)
    setSheetPayload(payload)
    setIcon(draft.icon)
    setColor(draft.color)
    setIconOpen(false)
    setAppearanceOpen(false)
    setFormatOpen(false)
    setConfirmDeleteOpen(false)
    setTitle(draft.text)
    setDetail(fields.detail)
    setTime(fields.time ?? '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, payloadNoteId, payloadDayId])

  const note = sheetPayload?.note ?? null
  const dayId = sheetPayload?.dayId ?? selectedDayId
  const day = days.find(entry => entry.id === dayId)
  const storedDetail = writeNoteTime(time, detail, note?.time)
  const tooLong = storedDetail.length > DAY_NOTE_DETAIL_MAX
  const skin = noteSurface(color)
  const ChosenIcon = getNoteIcon(icon)

  const handleSubmit = async () => {
    if (!title.trim() || !dayId || isSaving || tooLong) return
    setIsSaving(true)
    try {
      const fields = { text: title, time: storedDetail, icon, color }
      if (note) {
        await writeDayNote(tripActions, tripId, dayId, { add: false, noteId: note.id }, fields)
      } else {
        // Append at the end of the day timeline: after the last assignment or note.
        const state = useTripStore.getState()
        const maxKey = Math.max(
          -1,
          ...(state.assignments[String(dayId)] ?? []).map(a => a.order_index ?? 0),
          ...(state.dayNotes[String(dayId)] ?? []).map(n => n.sort_order ?? 0),
        )
        await writeDayNote(tripActions, tripId, dayId, { add: true, sortOrder: maxKey + 1 }, fields)
      }
      onClose()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t('common.unknownError'))
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!note || !dayId || isSaving) return
    setIsSaving(true)
    try {
      await tripActions.deleteDayNote(tripId, dayId, note.id)
      setConfirmDeleteOpen(false)
      onClose()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t('common.unknownError'))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <>
    <MSheet open={open} onClose={onClose} form ariaLabel={note ? t('dayplan.noteEdit') : t('dayplan.noteAdd')}
      covered={open && confirmDeleteOpen} discardGuard={open ? { title, detail, time, icon, color } : undefined}>
      <FormSheetHeader
        icon={FileText}
        title={note ? t('dayplan.noteEdit') : t('dayplan.noteAdd')}
        subtitle={day?.title || (day?.day_number != null ? t('planner.dayN', { n: day.day_number }) : undefined)}
        onClose={onClose}
        closeLabel={t('common.close')}
      />

      <FormSheetBody>
        <FormSheetSection>
          <label htmlFor={`${id}-title`} className={`mb-1.5 block ${FORM_LABEL_CLS}`}>{t('common.title')}</label>
          <input id={`${id}-title`} type="text" value={title} onChange={e => setTitle(e.target.value)}
            required maxLength={500} className={FIELD_CLS} />

          <div className="mt-2 flex min-h-11 items-center justify-between gap-2">
            <label htmlFor={`${id}-detail`} className={FORM_LABEL_CLS}>{t('dayplan.noteSubtitle')}</label>
            <button type="button" onMouseDown={e => e.preventDefault()}
              onClick={() => setFormatOpen(value => !value)} aria-expanded={formatOpen} aria-controls={`${id}-format`}
              className="flex min-h-10 items-center gap-1.5 rounded-full border border-m-rowbr bg-m-sheetop px-3 text-caption font-medium text-m-ink">
              {t('notes.format.toolbar')}
              <ChevronDown size={14} aria-hidden className={formatOpen ? 'rotate-180' : ''} />
            </button>
          </div>
          <div id={`${id}-format`} hidden={!formatOpen}
            className="mb-2 [&>div]:grid [&>div]:grid-cols-4 [&_button]:!size-10 [&_button]:justify-self-center [@container(min-width:344px)]:[&>div]:grid-cols-8">
            <NoteFormatToolbar textareaRef={detailRef} onChange={setDetail} variant="mobile" />
          </div>
          <textarea id={`${id}-detail`} ref={detailRef} value={detail} onChange={e => setDetail(e.target.value)}
            rows={3} maxLength={DAY_NOTE_DETAIL_MAX} placeholder={t('notes.bodyPlaceholder')}
            aria-invalid={tooLong || undefined} aria-describedby={dayNoteNearLimit(storedDetail.length) ? `${id}-count` : undefined}
            className={FIELD_AREA_CLS} />
          {dayNoteNearLimit(storedDetail.length) && (
            <p id={`${id}-count`} className="mt-1 text-end text-caption tabular-nums text-[color:var(--m-st-pending)]">
              {storedDetail.length}/{DAY_NOTE_DETAIL_MAX}
            </p>
          )}

          <div className="mt-3 flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-m-rowbr pt-3">
            <label htmlFor={`${id}-time`} className={FORM_LABEL_CLS}>{t('planner.noteTimePlaceholder')}</label>
            <div className="flex items-center gap-1">
              <input id={`${id}-time`} type="time" dir="ltr" value={time} onChange={e => setTime(e.target.value)}
                className={`${FIELD_CLS} !w-auto max-w-full`} />
              {time && (
                <MIconBtn ariaLabel={t('common.clear')} onClick={() => setTime('')} variant="neutral" size={44}>
                  <X size={15} aria-hidden />
                </MIconBtn>
              )}
            </div>
          </div>
        </FormSheetSection>

        <FormSheetDisclosure label={t('notes.appearance')} open={appearanceOpen} onOpenChange={setAppearanceOpen}>
          <div className="px-2 py-2">
            <button type="button" onClick={() => setIconOpen(v => !v)} aria-expanded={iconOpen}
              className="flex min-h-11 items-center gap-2 rounded-full border px-3 text-caption font-medium"
              style={{ borderColor: skin.border, background: skin.iconBackground }}>
              <ChosenIcon size={19} strokeWidth={1.9} style={{ color: skin.iconColor }} aria-hidden />
              {t('dayplan.noteIcon')}
              <ChevronDown size={14} aria-hidden className={iconOpen ? 'rotate-180' : ''} />
            </button>
          </div>

          {iconOpen && (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(44px,1fr))] gap-1.5 px-2 pb-3">
              {NOTE_ICONS.map(({ id, Icon }) => (
                <button key={id} type="button" onClick={() => { setIcon(id); setIconOpen(false) }}
                  aria-label={id} aria-pressed={icon === id}
                  className={`flex min-h-11 items-center justify-center rounded-xl border border-[color:var(--m-rowbr)] ${
                    icon === id ? 'bg-m-act text-m-actfg' : 'bg-[color:var(--m-ic)] text-m-muted'
                  }`}>
                  <Icon size={17} strokeWidth={1.8} />
                </button>
              ))}
            </div>
          )}
          <div className="space-y-2 px-2 pb-2" role="group" aria-labelledby={`${id}-color`}>
            <div id={`${id}-color`} className="text-caption font-medium text-m-muted">{t('notes.color.label')}</div>
            <div className="[&>div]:grid [&>div]:grid-cols-4 [&_button]:size-10 [&_button]:justify-self-center [@container(min-width:400px)]:[&>div]:grid-cols-8">
              <NoteColorPicker value={color} onChange={setColor} />
            </div>
          </div>
        </FormSheetDisclosure>
      </FormSheetBody>

      <FormSheetFooter
        onDelete={note && !isSaving ? () => setConfirmDeleteOpen(true) : undefined}
        deleteLabel={t('common.delete')}
        onCancel={onClose}
        cancelLabel={t('common.cancel')}
        onSubmit={() => { void handleSubmit() }}
        submitLabel={note ? t('common.save') : t('common.add')}
        submitDisabled={!title.trim() || !dayId || isSaving || tooLong}
      />
    </MSheet>
    <MConfirmSheet open={open && confirmDeleteOpen} onClose={() => setConfirmDeleteOpen(false)}
      title={t('dayplan.confirmDeleteNoteTitle')} message={t('dayplan.confirmDeleteNoteBody')}
      confirmLabel={t('common.delete')} cancelLabel={t('common.cancel')} danger busy={isSaving}
      onConfirm={() => { void handleDelete() }} />
    </>
  )
}
