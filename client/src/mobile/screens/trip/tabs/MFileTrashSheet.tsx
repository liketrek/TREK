import { useState } from 'react'
import { Loader2, RotateCcw, Trash2 } from 'lucide-react'
import MIconBtn from '../../../components/MIconBtn'
import MSheet from '../../../components/MSheet'
import MConfirmSheet from '../../settings/MConfirmSheet'
import type { TripPlanner } from '../MTripShell'
import { SHEET_DANGER } from '../sheets/MTripSheetUi'
import { FormSheetBody, FormSheetHeader } from '../sheets/PlSheetChrome'
import { formatFileDate, getFileTypeMeta } from './filesModel'
import { useTranslation } from '../../../../i18n'
import { formatSize } from '../../../../components/Files/FileManager.helpers'
import { useFileTrash } from '../../../../components/Files/useFileTrash'

interface MFileTrashSheetProps {
  planner: TripPlanner
  open: boolean
  onClose: () => void
}

/**
 * Trash sheet (spec 03 §5.3 trashGo, §7.3): the trashed files load on open
 * through useFileTrash, the same hook the desktop trash view reads. Restore,
 * permanent delete and empty run there too; this sheet adds the confirm sheets
 * and the busy markers.
 */
export default function MFileTrashSheet({ planner, open, onClose }: MFileTrashSheetProps) {
  const { t, tripId, can, trip, toast, tripActions } = planner
  const { locale } = useTranslation()
  const { files, loading, ...trash } = useFileTrash({ tripId, t, toast, onRestored: () => tripActions.loadFiles(tripId), open })
  const [busyId, setBusyId] = useState<number | null>(null)
  const [emptying, setEmptying] = useState(false)
  const [confirmEmpty, setConfirmEmpty] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)

  const canDelete = can('file_delete', trip)

  const restore = (id: number) => {
    setBusyId(id)
    void trash.restore(id).finally(() => setBusyId(null))
  }

  const permanentDelete = (id: number) => {
    setConfirmDeleteId(null)
    setBusyId(id)
    void trash.permanentDelete(id).finally(() => setBusyId(null))
  }

  // Row actions stay disabled while this runs so a restore cannot race the empty.
  const emptyTrash = () => {
    setConfirmEmpty(false)
    setEmptying(true)
    void trash.emptyTrash().finally(() => setEmptying(false))
  }

  return (
    <>
      <MSheet open={open} onClose={onClose} variant="card" material="glass" ariaLabel={t('files.trash')} form
        covered={confirmEmpty || confirmDeleteId != null}>
        <FormSheetHeader icon={Trash2} title={t('files.trash')} onClose={onClose} closeLabel={t('common.close')} />

        <FormSheetBody className="space-y-4">
          {loading ? (
            <div className="flex justify-center py-10">
              <Loader2 size={20} className="animate-spin text-m-faint" />
            </div>
          ) : files.length === 0 ? (
            <div role="status" className="rounded-[14px] bg-m-ic p-4 text-center text-control text-m-muted">{t('files.trashEmpty')}</div>
          ) : (
            <div className="divide-y divide-m-rowbr rounded-[14px] bg-m-ic px-3">
              {files.map(file => {
                const meta = getFileTypeMeta(file)
                const TypeIcon = meta.icon
                const busy = busyId === file.id
                const size = formatSize(file.file_size)
                return (
                  <div key={file.id} className="flex min-h-14 items-center gap-2.5 py-2">
                    <span
                      className="grid size-8 flex-none place-items-center rounded-lg" aria-hidden
                      style={{ background: `${meta.color}22`, color: meta.color }}
                    >
                      <TypeIcon size={15} strokeWidth={2} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div dir="auto" className="break-words text-control font-semibold text-m-ink">{file.original_name}</div>
                      <div className="mt-0.5 flex flex-wrap gap-x-2 text-caption text-m-muted">
                        {size && <span>{size}</span>}
                        <span>{formatFileDate(file.created_at, locale)}</span>
                      </div>
                    </div>
                    {canDelete && (
                      <div className="flex flex-none items-center gap-1">
                        <MIconBtn ariaLabel={t('files.restore')} size={40} onClick={() => restore(file.id)}
                          disabled={busyId != null || emptying} className="!bg-m-sheetop">
                          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <RotateCcw size={16} aria-hidden />}
                        </MIconBtn>
                        <MIconBtn ariaLabel={t('common.delete')} size={40} onClick={() => setConfirmDeleteId(file.id)}
                          disabled={busyId != null || emptying} className="!bg-m-sheetop !text-[color:var(--m-st-danger)]">
                          <Trash2 size={16} aria-hidden />
                        </MIconBtn>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
          {files.length > 0 && canDelete && (
            <button type="button" onClick={() => setConfirmEmpty(true)} disabled={emptying || busyId != null}
              className={`${SHEET_DANGER} ms-auto !h-auto min-h-11 max-w-full py-2`}>
              {t('files.emptyTrash')}
            </button>
          )}
        </FormSheetBody>
      </MSheet>

      <MConfirmSheet
        open={confirmEmpty}
        onClose={() => setConfirmEmpty(false)}
        title={t('files.emptyTrash')}
        message={t('files.confirm.emptyTrash')}
        confirmLabel={t('files.emptyTrash')}
        cancelLabel={t('common.cancel')}
        danger
        onConfirm={emptyTrash}
      />
      <MConfirmSheet
        open={confirmDeleteId != null}
        onClose={() => setConfirmDeleteId(null)}
        title={t('common.delete')}
        message={t('files.confirm.permanentDelete')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
        onConfirm={() => { if (confirmDeleteId != null) permanentDelete(confirmDeleteId) }}
      />
    </>
  )
}
