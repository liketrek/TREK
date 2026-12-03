import { useEffect, useId, useRef, useState } from 'react'
import { CalendarDays, ChevronRight, Download, FileText, Link2, Trash2, UserRound } from 'lucide-react'
import MSheet from '../../../components/MSheet'
import MListRow from '../../../components/MListRow'
import MConfirmSheet from '../../settings/MConfirmSheet'
import { downloadFile } from '../../../../utils/fileDownload'
import { PHONE_FILE_UPDATE_RULES, trashFileWithToast, updateFileFields } from '../../../../components/Files/fileActions'
import type { TripFile } from '../../../../types'
import type { TripPlanner } from '../MTripShell'
import { FIELD_CLS, FORM_LABEL_CLS, FormSheetBody, FormSheetHeader, FormSheetSection } from '../sheets/PlSheetChrome'
import { formatFileDate, getFileTypeMeta } from './filesModel'
import { useTranslation } from '../../../../i18n'
import { formatSize } from '../../../../components/Files/FileManager.helpers'

interface MFileMenuSheetProps {
  planner: TripPlanner
  /** null closes the sheet; kept mounted through the exit animation via heldRef. */
  file: TripFile | null
  onClose: () => void
  onOpenLinks: (file: TripFile) => void
}

/**
 * Kebab context menu for a file row (spec 03 §5.2/§5.3 f.menuGo): the file
 * note (desktop's only "rename" — there is no original_name-rename endpoint,
 * see report), download, link-to-place/booking and delete-to-trash. Reachable
 * regardless of permissions; the sensitive rows gate themselves (§7.6).
 */
export default function MFileMenuSheet({ planner, file, onClose, onOpenLinks }: MFileMenuSheetProps) {
  const { t, tripId, can, trip, tripActions, toast } = planner
  const { locale } = useTranslation()
  const noteId = useId()
  const open = file != null

  // Hold the last file so the sheet content survives the 280ms exit animation.
  const heldRef = useRef<TripFile | null>(file)
  if (file) heldRef.current = file
  const shown = file ?? heldRef.current

  const [noteDraft, setNoteDraft] = useState(shown?.description || '')
  useEffect(() => {
    setNoteDraft(shown?.description || '')
    // Reset the draft only when the sheet targets a different file, not on
    // every background files refetch (which would clobber an in-progress edit).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown?.id])

  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  if (!shown) return <MSheet open={false} onClose={onClose} variant="card" material="glass" />

  const canEdit = can('file_edit', trip)
  const canDelete = can('file_delete', trip)
  const meta = getFileTypeMeta(shown)
  const TypeIcon = meta.icon
  const size = formatSize(shown.file_size)
  const date = formatFileDate(shown.created_at, locale)

  const commitNote = () => {
    const value = noteDraft.trim()
    if (value === (shown.description || '')) return
    setSaving(true)
    void updateFileFields(tripId, shown.id, { description: value }, { t, toast, refresh: () => tripActions.loadFiles(tripId) }, PHONE_FILE_UPDATE_RULES)
      .finally(() => setSaving(false))
  }

  const download = () => {
    void downloadFile(shown.url, shown.original_name).catch(() => toast.error(t('files.downloadError')))
  }

  const remove = () => {
    setConfirmDelete(false)
    setDeleting(true)
    void trashFileWithToast(() => tripActions.deleteFile(tripId, shown.id), { t, toast, onTrashed: onClose })
      .finally(() => setDeleting(false))
  }

  return (
    <>
      <MSheet open={open} onClose={onClose} variant="card" material="glass" ariaLabel={shown.original_name} covered={confirmDelete} form>
        <FormSheetHeader
          leading={
            <span className="grid size-10 flex-none place-items-center rounded-[13px] bg-m-ic" style={{ color: meta.color }} aria-hidden>
              <TypeIcon size={19} strokeWidth={1.8} />
            </span>
          }
          title={<bdi>{shown.original_name}</bdi>}
          onClose={onClose}
          closeLabel={t('common.close')}
        />

        <FormSheetBody className="space-y-4">
          {(size || date || shown.uploaded_by_name) && (
            <div className="flex flex-wrap gap-1.5">
              {[
                { value: size, Icon: FileText },
                { value: date, Icon: CalendarDays },
                { value: shown.uploaded_by_name, Icon: UserRound },
              ].map(({ value, Icon }, index) => value && (
                <span key={index} className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-lg bg-m-ic px-2.5 py-1 text-caption text-m-muted">
                  <Icon size={14} className="shrink-0" aria-hidden /><bdi className="min-w-0 truncate">{value}</bdi>
                </span>
              ))}
            </div>
          )}
          {canEdit ? (
            <FormSheetSection>
              <label htmlFor={noteId} className={`mb-2 block ${FORM_LABEL_CLS}`}>{t('files.noteLabel')}</label>
              <input
                id={noteId}
                value={noteDraft}
                onChange={e => setNoteDraft(e.target.value)}
                onBlur={commitNote}
                onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                placeholder={t('files.notePlaceholder')}
                disabled={saving}
                className={`${FIELD_CLS} disabled:opacity-60`}
              />
            </FormSheetSection>
          ) : shown.description && (
            <FormSheetSection title={t('files.noteLabel')}>
              <p dir="auto" className="whitespace-pre-wrap [overflow-wrap:anywhere] text-body">{shown.description}</p>
            </FormSheetSection>
          )}

          <div className="divide-y divide-m-rowbr overflow-hidden rounded-[14px] bg-m-ic px-2">
            <MListRow icon={Download} label={t('files.download')} onClick={download} className="min-h-11 !rounded-none" />
            {canEdit && (
              <MListRow icon={Link2} label={t('files.link')} onClick={() => onOpenLinks(shown)} className="min-h-11 !rounded-none"
                trailing={<ChevronRight size={16} className="flex-none text-m-muted rtl:rotate-180" aria-hidden />} />
            )}
            {canDelete && (
              <MListRow icon={Trash2} label={t('common.delete')} danger onClick={() => setConfirmDelete(true)} className="min-h-11 !rounded-none" />
            )}
          </div>
        </FormSheetBody>
      </MSheet>

      <MConfirmSheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t('common.delete')}
        message={t('files.confirm.delete')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
        busy={deleting}
        onConfirm={remove}
      />
    </>
  )
}
