import { useSharedImportStore } from '../../native/sharedFiles'
import { useState, useRef, useEffect, useId, type ReactNode, type DragEventHandler } from 'react'
import { FileUp, Upload } from 'lucide-react'
import { useTranslation } from '../../i18n'
import { reservationsApi, healthApi } from '../../api/client'
import { llmRepo } from '../../repo/llmRepo'
import { LLM_PHOTO_EXTENSIONS } from '@trek/shared'
import { useBackgroundTasksStore } from '../../store/backgroundTasksStore'
import { saveImportFiles } from '../../db/offlineDb'
import { isEffectivelyOffline } from '../../sync/networkMode'
import TripMailForward from '../MailIngest/TripMailForward'
import { DialogButton, DialogFooter, DialogHeader, DialogShell, DialogTile, FooterSpacer, NEUTRAL_TINT } from '../shared/DialogShell'
import { PANEL } from '../shared/dialogParts'

export interface BookingImportModalProps {
  isOpen: boolean
  onClose: () => void
  tripId: number
  /** The tab this import was started from, carried into the job so the review
   *  can pick the right form for an item whose type had to be guessed (#2076). */
  kind?: 'transports' | 'bookings'
  renderContent?: (view: BookingImportView) => ReactNode
}

export interface BookingImportView {
  tripId: number
  files: File[]
  fileInput: ReactNode
  pickFiles: () => void
  removeFile: (index: number) => void
  dragHandlers: {
    onDragOver: DragEventHandler
    onDragLeave: DragEventHandler
    onDrop: DragEventHandler
  }
  isDragOver: boolean
  loading: boolean
  error: string
  available: boolean | null
  readsPhotos: boolean
  handleClose: () => void
  handleParse: () => Promise<void>
}

const ACCEPTED_EXTS = ['.eml', '.pdf', '.pkpass', '.html', '.htm', '.txt']
const MAX_FILE_BYTES = 10 * 1024 * 1024
const MAX_FILES = 5

/**
 * Upload booking files and kick off a BACKGROUND parse. The modal closes at once;
 * the parse runs server-side and is tracked by the global BackgroundTasksWidget
 * (progress over the WebSocket). When it finishes, the trip page opens the per-item
 * review flow — so the user can navigate and keep editing while it works.
 */
export default function BookingImportModal({ isOpen, onClose, tripId, kind, renderContent }: BookingImportModalProps) {
  const { t } = useTranslation()
  const addTask = useBackgroundTasksStore((s) => s.addTask)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const labelId = useId()

  const [files, setFiles] = useState<File[]>([])
  useEffect(() => {
    if (isOpen && useSharedImportStore.getState().file) useSharedImportStore.getState().take()
  }, [isOpen])
  const [isDragOver, setIsDragOver] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [aiParsing, setAiParsing] = useState(false)
  const [uploadAvailable, setUploadAvailable] = useState<boolean | null>(null)
  const [readsPhotos, setReadsPhotos] = useState(false)
  // Only a model that reads images can do anything with a photo, so photos are offered only then.
  const acceptedExts: readonly string[] = readsPhotos ? [...ACCEPTED_EXTS, ...LLM_PHOTO_EXTENSIONS] : ACCEPTED_EXTS

  // A booking document shared to TREK lands here already chosen: picked up in
  // the render that opens the modal, and taken out of the store once shown.
  const [openSeen, setOpenSeen] = useState(false)
  if (isOpen !== openSeen) {
    setOpenSeen(isOpen)
    if (isOpen) {
      // Opens clean, but with a shared document already in the list.
      const shared = useSharedImportStore.getState().file
      setFiles(shared ? [shared] : [])
      setIsDragOver(false)
      setLoading(false)
      setError('')
      setUploadAvailable(null)
    }
  }

  const reset = () => {
    setFiles([])
    setIsDragOver(false)
    setLoading(false)
    setError('')
  }

  useEffect(() => {
    if (!isOpen) return
    let active = true
    healthApi.features().then((f) => {
      if (!active) return
      setAiParsing(!!f.aiParsing)
      setUploadAvailable(!!(f.bookingImport || f.aiParsing))
    }).catch(() => {
      if (!active) return
      setAiParsing(false)
      // Let the import endpoint report a connection or capability error if the feature check fails.
      setUploadAvailable(true)
    })
    llmRepo.readsPhotos().then(
      (supported) => { if (active) setReadsPhotos(supported) },
      () => { if (active) setReadsPhotos(false) }
    )
    return () => { active = false }
  }, [isOpen])

  const handleClose = () => { reset(); onClose() }

  const validateFile = (f: File): string | null => {
    const ext = ('.' + f.name.toLowerCase().split('.').pop()) as string
    if (!acceptedExts.includes(ext)) return t('reservations.import.unsupportedFormat')
    if (f.size > MAX_FILE_BYTES) return t('reservations.import.fileTooLarge', { name: f.name })
    return null
  }

  const selectFiles = (incoming: File[]) => {
    const valid: File[] = []
    let firstErr: string | null = null
    for (const f of incoming.slice(0, MAX_FILES)) {
      const err = validateFile(f)
      if (err) { firstErr = firstErr ?? err; continue }
      valid.push(f)
    }
    if (valid.length === 0) { setError(firstErr ?? ''); return }
    setFiles(valid)
    setError(firstErr ?? '')
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files ? Array.from(e.target.files) : []
    e.target.value = ''
    if (list.length) selectFiles(list)
  }

  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); setIsDragOver(true) }
  const handleDragLeave = (e: React.DragEvent) => { if (e.target === e.currentTarget) setIsDragOver(false) }
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragOver(false)
    const list = Array.from(e.dataTransfer.files)
    if (list.length) selectFiles(list)
  }

  // Start the parse in the background and close — the widget takes it from here.
  const handleParse = async () => {
    if (files.length === 0 || loading || (renderContent && !uploadAvailable)) return
    // Reading a booking runs on the server: offline there is nothing to send it to.
    if (isEffectivelyOffline()) { setError(t('reservations.needsConnection')); return }
    setLoading(true)
    setError('')
    try {
      const mode = aiParsing ? 'fallback-on-empty' : 'no-ai'
      const { jobId } = await reservationsApi.importBookingAsync(tripId, files, mode)
      // Keep the uploaded files so the review can attach each source document to its booking —
      // in memory for the immediate path, and in IndexedDB so it survives a reload mid-parse.
      await saveImportFiles(jobId, files)
      addTask({ id: jobId, tripId: String(tripId), label: files.map((f) => f.name).join(', '), total: files.length, files, mode, kind })
      handleClose()
    } catch (err: any) {
      setError(err?.response?.data?.error ?? t('reservations.import.error'))
      setLoading(false)
    }
  }

  if (!isOpen) return null

  const fileInput = (
    <input
      ref={fileInputRef}
      type="file"
      accept={acceptedExts.join(',')}
      multiple
      hidden
      onChange={handleInputChange}
    />
  )

  if (renderContent) {
    return renderContent({
      tripId, files, fileInput, isDragOver, loading, error, available: uploadAvailable, readsPhotos,
      pickFiles: () => fileInputRef.current?.click(),
      removeFile: index => setFiles(current => current.filter((_, i) => i !== index)),
      dragHandlers: { onDragOver: handleDragOver, onDragLeave: handleDragLeave, onDrop: handleDrop },
      handleClose, handleParse,
    })
  }

  return (
    <DialogShell
      onClose={handleClose}
      labelledBy={labelId}
      width="narrow"
      front
      header={(
        <DialogHeader
          tile={<DialogTile><FileUp size={20} strokeWidth={1.9} className="text-content-muted" /></DialogTile>}
          tint={NEUTRAL_TINT}
          labelId={labelId}
          onClose={handleClose}
          title={t('reservations.import.title')}
        />
      )}
      footer={(
        <DialogFooter>
          <FooterSpacer />
          <DialogButton onClick={handleClose}>{t('common.cancel')}</DialogButton>
          <DialogButton variant="primary" onClick={() => void handleParse()} disabled={files.length === 0 || loading}>
            {loading ? t('reservations.import.parsing') : t('common.import')}
          </DialogButton>
        </DialogFooter>
      )}
    >
      <div className={PANEL}>
        {fileInput}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          onDragOver={handleDragOver}
          onDragEnter={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          aria-describedby={`${labelId}-formats`}
          className={`trek-form-control flex min-h-24 [--form-control-min-height:96px] w-full flex-col items-center justify-center gap-2 rounded-[10px] border border-dashed p-4 text-center font-medium ${isDragOver ? 'border-accent bg-surface-tertiary text-content' : 'border-edge bg-surface-input text-content-muted hover:border-content-faint'}`}
        >
          <Upload size={18} strokeWidth={1.8} className="pointer-events-none" aria-hidden />
          <span className="pointer-events-none break-all">
            {isDragOver ? t('reservations.import.dropActive') : files.length > 0 ? files.map(file => file.name).join(', ') : t('reservations.import.dropHere')}
          </span>
        </button>
        <p id={`${labelId}-formats`} className="m-0 text-caption leading-snug text-content-muted">
          {t('reservations.import.acceptedFormats')}
          {readsPhotos && <> {t('reservations.import.acceptedPhotos')}</>}
        </p>
        {error && <div role="alert" className="whitespace-pre-wrap rounded-xl bg-danger-soft px-3 py-2.5 text-body text-danger">{error}</div>}
      </div>
      <TripMailForward tripId={tripId} />
    </DialogShell>
  )
}
