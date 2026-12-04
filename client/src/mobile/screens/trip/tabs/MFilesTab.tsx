import { useEffect, useRef, useState, type ChangeEvent, type ClipboardEvent } from 'react'
import { Check, Link, Loader2, MoreHorizontal, Search, SlidersHorizontal, Star, Upload, Wallet } from 'lucide-react'
import MDancingTrek from '../../../components/MDancingTrek'
import MSheet from '../../../components/MSheet'
import { useTranslation, translateApiError } from '../../../../i18n'
import { fileRepo } from '../../../../repo/fileRepo'
import { openFile } from '../../../../utils/fileDownload'
import { isMedia, isWalletPass } from '../../../../components/Files/FileManager.helpers'
import type { TripFile } from '../../../../types'
import { TabScroller } from './tabChrome'
import type { MTabScreenProps } from './tabModel'
import MFileMenuSheet from './MFileMenuSheet'
import MFileLinkSheet from './MFileLinkSheet'
import MFileTrashSheet from './MFileTrashSheet'
import MDocSyncSheet from './MDocSyncSheet'
import { canManageDocSync } from '../../../../components/Files/docsync/useDocSync'
import { filesFromClipboard } from '../../../../components/Files/fileActions'
import { useAuthStore } from '../../../../store/authStore'
import MFileLightbox from './MFileLightbox'
import { FilePreviewPane, FileTile } from './MFilesBoard'
import { useIsSplit, useIsWide } from '../../../../hooks/sizeClass'
import { textMatchesSearch } from '../../../../utils/placeSearch'
import { PrimaryPill } from '../MTripShellParts'
import { FormSheetBody, FormSheetHeader } from '../sheets/PlSheetChrome'
import {
  FILE_FILTERS, buildFileLinkLabels, formatFileDate, getFileTypeMeta,
  matchesFileFilter, sortFilesStarredFirst, type FileFilterId,
} from './filesModel'

/**
 * Tab 5 — Dateien. Real `planner.files` (already non-deleted, §7.2), the
 * search, filters and starred-first sort from filesModel.ts, and a row per file
 * (spec 03 §5.2). Upload and Trash are triggered from the shell's header
 * (shell.uploadFilesSignal / shell.openFilesTrashSignal, watched below, same
 * pattern as useTodoList.ts's addItemSignal) since those buttons live outside
 * this panel. Star/rename-note/link run through fileRepo, so offline they
 * wait in the queue; add/delete run through planner.tripActions (§7.3).
 */
export default function MFilesTab({ planner, shell }: MTabScreenProps) {
  const { t } = planner
  const files = planner.files || []

  const [filter, setFilter] = useState<FileFilterId>('all')
  const [query, setQuery] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [menuFileId, setMenuFileId] = useState<number | null>(null)
  const [linkFileId, setLinkFileId] = useState<number | null>(null)
  const currentUser = useAuthStore(st => st.user)
  const maxUploadMb = useAuthStore(st => st.maxUploadMb)
  const [trashOpen, setTrashOpen] = useState(false)
  const [docSyncOpen, setDocSyncOpen] = useState(false)
  const [lightboxId, setLightboxId] = useState<number | null>(null)
  const [uploading, setUploading] = useState(false)
  // Wide: the files as a grid of tiles. Split: the picked one previewed beside
  // the grid (MFilesBoard), so a tap picks a file there instead of opening it.
  const wide = useIsWide()
  const split = useIsSplit()
  const [pickedId, setPickedId] = useState<number | null>(null)

  const menuFile = menuFileId != null ? files.find(f => f.id === menuFileId) ?? null : null
  const linkFile = linkFileId != null ? files.find(f => f.id === linkFileId) ?? null : null

  // ── Upload: the shell's header "Upload" button only increments a signal —
  // this panel owns the actual file picker + upload call. ──
  const inputRef = useRef<HTMLInputElement>(null)
  const lastUploadSignal = useRef(shell.uploadFilesSignal)
  useEffect(() => {
    if (shell.uploadFilesSignal !== lastUploadSignal.current && shell.uploadFilesSignal > 0) {
      inputRef.current?.click()
    }
    lastUploadSignal.current = shell.uploadFilesSignal
  }, [shell.uploadFilesSignal])

  const uploadFiles = async (list: File[]) => {
    const maxBytes = maxUploadMb * 1024 * 1024
    const tooBig = list.filter(f => f.size > maxBytes)
    const okFiles = list.filter(f => f.size <= maxBytes)
    if (tooBig.length > 0) planner.toast.error(t('files.uploadErrorSize', { max: maxUploadMb }))
    if (okFiles.length === 0) return
    setUploading(true)
    let uploaded = 0
    const failures: unknown[] = []
    for (const file of okFiles) {
      const fd = new FormData()
      fd.append('file', file)
      try {
        await planner.tripActions.addFile(planner.tripId, fd)
        uploaded++
      } catch (err) {
        // One rejected file must not drop the rest of the batch.
        failures.push(err)
      }
    }
    setUploading(false)
    if (uploaded > 0) planner.toast.success(t('files.uploaded', { count: uploaded }))
    if (failures.length > 0) planner.toast.error(translateApiError(t, failures[0], 'files.uploadError'))
  }

  const onPickFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files || [])
    e.target.value = ''
    if (planner.canUploadFiles && list.length > 0) void uploadFiles(list)
  }

  const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    if (!planner.canUploadFiles) return
    const pasted = filesFromClipboard(e.clipboardData)
    if (pasted.length > 0) {
      e.preventDefault()
      void uploadFiles(pasted)
    }
  }

  // ── Trash: same signal pattern as upload. ──
  const lastTrashSignal = useRef(shell.openFilesTrashSignal)
  useEffect(() => {
    if (shell.openFilesTrashSignal !== lastTrashSignal.current && shell.openFilesTrashSignal > 0) {
      setTrashOpen(true)
    }
    lastTrashSignal.current = shell.openFilesTrashSignal
  }, [shell.openFilesTrashSignal])

  // ── Document sync: same signal pattern again. ──
  const lastDocSyncSignal = useRef(shell.openDocSyncSignal)
  useEffect(() => {
    if (shell.openDocSyncSignal !== lastDocSyncSignal.current && shell.openDocSyncSignal > 0) {
      setDocSyncOpen(true)
    }
    lastDocSyncSignal.current = shell.openDocSyncSignal
  }, [shell.openDocSyncSignal])

  // ── Star toggle (ungated, §7.6): through fileRepo, then a store refresh. ──
  const toggleStar = async (file: TripFile) => {
    try {
      await fileRepo.toggleStar(planner.tripId, file.id)
      planner.tripActions.loadFiles(planner.tripId)
    } catch {
      planner.toast.error(t('files.toast.starError'))
    }
  }

  const searched = query.trim() ? files.filter(file => {
    const direct = [file.original_name, file.description, file.reservation_title, file.uploaded_by_name]
    return textMatchesSearch(direct, query) || textMatchesSearch(
      buildFileLinkLabels(file, planner.places, planner.reservations, planner.TRANSPORT_TYPES, t).map(label => label.name),
      query,
    )
  }) : files
  const sorted = sortFilesStarredFirst(searched)
  const visible = sorted.filter(f => matchesFileFilter(f, filter))
  const mediaFiles = visible.filter(f => isMedia(f.mime_type))
  const lightboxIndex = mediaFiles.findIndex(file => file.id === lightboxId)
  if (lightboxId != null && lightboxIndex < 0) setLightboxId(null)

  const openRow = (file: TripFile) => {
    if (isMedia(file.mime_type)) {
      setLightboxId(file.id)
    } else {
      // Wallet passes and everything else (PDF/docs) share the same browser-native
      // handling as the transport/reservation file chips: openFile() opens PDFs
      // inline (SAFE_INLINE_TYPES) and forces a download for anything unsafe
      // (incl. .pkpass, so it reaches Apple Wallet, #1447).
      openFile(file.url, file.original_name).catch(() => planner.toast.error(t('files.openError')))
    }
  }

  const picked = split ? (visible.find(f => f.id === pickedId) ?? visible[0] ?? null) : null

  const visibleFilters = FILE_FILTERS.filter(f => f.id !== 'collab' || filter === 'collab' || files.some(x => x.note_id != null))
  const isEmpty = files.length === 0
  const filtersLabel = t('places.filters')
  const activeFilter = filter === 'all' ? undefined : FILE_FILTERS.find(f => f.id === filter)

  const renderBody = () => (
      <div onPaste={onPaste} tabIndex={-1} className="flex min-h-full flex-col">
        <input ref={inputRef} type="file" multiple className="hidden" onChange={onPickFiles} />

        {uploading && (
          <div className="mb-2 flex items-center justify-center gap-2 rounded-full bg-[color:var(--m-ic)] px-3 py-[6px] font-geist text-[0.6875rem] font-bold text-m-muted">
            <Loader2 size={13} className="animate-spin" />
            {t('files.uploading')}
          </div>
        )}

        {isEmpty ? (
          <div className="flex flex-1 flex-col items-center justify-center px-8 py-10 text-center">
            <MDancingTrek scene="files" className="mb-2" />
            <p className="font-geist text-[0.8125rem] font-medium text-m-muted">{t('mobileTrip.filesEmpty')}</p>
            {planner.canUploadFiles && !uploading && (
              <div className="mt-4">
                <PrimaryPill icon={<Upload size={15} aria-hidden />} label={t('common.upload')} onClick={() => inputRef.current?.click()} />
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <div role="search" className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full border border-m-rowbr bg-m-sheetop px-3 focus-within:ring-1 focus-within:ring-[color:var(--m-act)]">
                <Search size={16} className="flex-none text-m-muted" aria-hidden />
                <input
                  type="search"
                  enterKeyHint="search"
                  value={query}
                  onChange={event => setQuery(event.target.value)}
                  aria-label={t('files.search')}
                  placeholder={t('files.search')}
                  className="min-w-0 flex-1 bg-transparent text-body text-m-ink outline-none placeholder:text-m-faint"
                />
              </div>
              <button
                type="button"
                aria-label={activeFilter ? `${filtersLabel}, ${t(activeFilter.labelKey)}` : filtersLabel}
                aria-haspopup="dialog"
                aria-expanded={filtersOpen}
                onClick={() => setFiltersOpen(true)}
                className={`flex h-11 min-w-11 max-w-[42%] shrink-0 items-center justify-center gap-1.5 rounded-full border px-3 ${activeFilter ? 'border-m-act bg-m-act text-m-actfg' : 'border-m-rowbr bg-m-sheetop text-m-ink'}`}
              >
                <SlidersHorizontal size={17} className="flex-none" aria-hidden />
                {activeFilter && <span className="truncate text-caption font-semibold">{t(activeFilter.labelKey)}</span>}
              </button>
            </div>

            {visible.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                <p role="status" className="text-body text-m-muted">{t('files.noMatches')}</p>
                <button type="button" className="min-h-11 rounded-full border border-m-rowbr bg-m-sheetop px-4 text-caption font-semibold" onClick={() => { setQuery(''); setFilter('all') }}>
                  {t('collections.library.resetFilters')}
                </button>
              </div>
            ) : wide ? (
              <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(156px,1fr))] gap-3">
                {visible.map(file => (
                  <FileTile
                    key={file.id}
                    file={file}
                    selected={split ? picked?.id === file.id : undefined}
                    canStar={planner.can('file_edit', planner.trip)}
                    onPick={() => (split ? setPickedId(file.id) : openRow(file))}
                    onStar={() => void toggleStar(file)}
                    onMenu={() => setMenuFileId(file.id)}
                    t={t}
                  />
                ))}
              </div>
            ) : (
              <div className="mt-3 divide-y divide-[color:var(--m-rowbr)] overflow-hidden rounded-[20px] border border-m-rowbr bg-m-sheetop">
                {visible.map(file => (
                  <FileRow
                    key={file.id}
                    file={file}
                    planner={planner}
                    onOpen={() => openRow(file)}
                    onStar={() => void toggleStar(file)}
                    onMenu={() => setMenuFileId(file.id)}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>
  )

  const renderSheets = () => (
    <>
      <MSheet open={filtersOpen && !isEmpty} onClose={() => setFiltersOpen(false)} variant="bottom" ariaLabel={filtersLabel} form>
        <FormSheetHeader icon={SlidersHorizontal} title={filtersLabel} closeLabel={t('common.close')} onClose={() => setFiltersOpen(false)} />
        <FormSheetBody>
          <div className="divide-y divide-m-rowbr rounded-[14px] bg-m-ic px-3">
            {visibleFilters.map(({ id, icon: Icon, labelKey }) => {
              const count = searched.filter(f => matchesFileFilter(f, id)).length
              const label = t(labelKey)
              return (
                <button key={id} type="button" onClick={() => { setFilter(id); setFiltersOpen(false) }}
                  aria-pressed={filter === id} aria-label={`${label} ${count}`}
                  className="flex min-h-12 w-full items-center gap-3 py-2 text-start">
                  <span className="grid size-8 flex-none place-items-center rounded-lg bg-m-sheetop text-m-muted" aria-hidden>
                    <Icon size={16} />
                  </span>
                  <span className="min-w-0 flex-1 break-words text-body font-semibold">{label}</span>
                  <span className="text-caption tabular-nums text-m-muted">{count}</span>
                  <span className="grid size-4 flex-none place-items-center" aria-hidden>{filter === id && <Check size={16} strokeWidth={2.2} />}</span>
                </button>
              )
            })}
          </div>
        </FormSheetBody>
      </MSheet>
      <MFileMenuSheet
        planner={planner}
        file={menuFile}
        onClose={() => setMenuFileId(null)}
        onOpenLinks={f => { setMenuFileId(null); setLinkFileId(f.id) }}
      />
      <MFileLinkSheet
        planner={planner}
        file={linkFile}
        onClose={() => setLinkFileId(null)}
        onBack={f => { setLinkFileId(null); setMenuFileId(f.id) }}
      />
      <MFileTrashSheet planner={planner} open={trashOpen} onClose={() => setTrashOpen(false)} />
      <MDocSyncSheet
        tripId={planner.tripId}
        tripTitle={planner.trip?.title}
        canManage={canManageDocSync(currentUser, planner.trip)}
        open={docSyncOpen}
        onClose={() => setDocSyncOpen(false)}
      />
      {lightboxIndex >= 0 && (
        <MFileLightbox
          files={mediaFiles}
          index={lightboxIndex}
          onIndexChange={index => setLightboxId(mediaFiles[Math.max(0, Math.min(index, mediaFiles.length - 1))].id)}
          onClose={() => setLightboxId(null)}
          t={t}
        />
      )}
    </>
  )

  if (split) {
    return (
      <div className="flex h-full">
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden pb-[calc(var(--bottom-nav-h,84px)+22px)] pe-3 ps-6 pt-[calc(var(--m-safe-top,12px)+58px)]">
          {renderBody()}
        </div>
        {picked && <aside
          aria-label={t('common.preview')}
          className="m-pane-trail min-h-0 flex-none overflow-y-auto overflow-x-hidden border-s border-[color:var(--m-rowbr)] px-5 pb-[calc(var(--bottom-nav-h,84px)+22px)] pt-[calc(var(--m-safe-top,12px)+58px)]"
        >
          <FilePreviewPane
            file={picked}
            planner={planner}
            onOpen={() => openRow(picked)}
            onStar={() => void toggleStar(picked)}
            onLinks={() => setLinkFileId(picked.id)}
            onMenu={() => setMenuFileId(picked.id)}
          />
        </aside>}
        {renderSheets()}
      </div>
    )
  }
  return (
    <TabScroller wide={wide ? 'full' : 'readable'}>
      {renderBody()}
      {renderSheets()}
    </TabScroller>
  )
}

/** The product's name, the same in every language. */
const APPLE_WALLET = 'Apple Wallet'

function FileRow({ file, planner, onOpen, onStar, onMenu }: {
  file: TripFile
  planner: MTabScreenProps['planner']
  onOpen: () => void
  onStar: () => void
  onMenu: () => void
}) {
  const { t } = planner
  const { locale } = useTranslation()
  const meta = getFileTypeMeta(file)
  const TypeIcon = meta.icon
  const linkLabels = buildFileLinkLabels(file, planner.places, planner.reservations, planner.TRANSPORT_TYPES, t)
  const starred = !!file.starred
  const date = formatFileDate(file.created_at, locale)
  const wallet = isWalletPass(file.mime_type, file.original_name)

  return (
    <div className="flex items-center pe-1">
      <button type="button" onClick={onOpen} className="flex min-h-[64px] min-w-0 flex-1 items-center gap-2.5 px-3 py-2.5 text-start focus-visible:outline-offset-[-2px]">
        <div aria-hidden className="grid size-10 flex-none place-items-center rounded-xl"
          style={{ background: `${meta.color}22`, color: meta.color }}
        >
          <TypeIcon size={18} strokeWidth={1.8} />
        </div>

        <div className="min-w-0 flex-1">
          <div dir="auto" className="truncate text-body font-semibold leading-tight text-m-ink">{file.original_name}</div>
          {(wallet || linkLabels.length > 0) ? (
            <div className="mt-1.5 flex flex-wrap gap-1.5 text-caption text-m-muted">
              {wallet && (
                <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-m-ic px-2 py-0.5">
                  <Wallet size={13} className="shrink-0" aria-hidden />{APPLE_WALLET}
                </span>
              )}
              {linkLabels.map((label, i) => (
                <span key={i} className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-lg bg-m-ic px-2 py-0.5">
                  <Link size={13} className="shrink-0" aria-hidden />
                  <span className="min-w-0 truncate font-medium">{label.kind}</span>
                  {label.name && <span className="min-w-0 truncate text-m-ink" dir="auto">{label.name}</span>}
                </span>
              ))}
            </div>
          ) : date && <p className="mt-1 text-caption text-m-muted">{date}</p>}
        </div>
      </button>

      {planner.can('file_edit', planner.trip) && <button
        type="button"
        onClick={e => { e.stopPropagation(); onStar() }}
        aria-label={starred ? t('files.unstar') : t('files.star')}
        aria-pressed={starred}
        className={`grid size-11 flex-none place-items-center rounded-full ${starred ? 'text-m-ink' : 'text-m-muted'}`}
      >
        <Star size={17} strokeWidth={1.9} fill={starred ? 'currentColor' : 'none'} aria-hidden />
      </button>}
      <button
        type="button"
        onClick={e => { e.stopPropagation(); onMenu() }}
        aria-label={t('files.menu')}
        className="grid size-11 flex-none place-items-center rounded-full text-m-muted"
      >
        <MoreHorizontal size={19} aria-hidden />
      </button>
    </div>
  )
}
