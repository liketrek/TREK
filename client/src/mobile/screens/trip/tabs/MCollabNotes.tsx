import { focusRevealedEditor } from '../../../../components/shared/dialogFocus'
import { useCallback, useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkBreaks from 'remark-breaks'
import { sanitizedMarkdownPlugins, sanitizedMarkdownComponents } from '../../../../components/shared/markdownSanitize'
import { Check, ExternalLink, FileText, MoreHorizontal, Paperclip, Pencil, Pin, PinOff, Plus, StickyNote, Tag, Trash2, X } from 'lucide-react'
import MDancingTrek from '../../../components/MDancingTrek'
import MChipStrip from '../../../components/MChipStrip'
import MContextMenu from '../../../components/MContextMenu'
import MIconBtn from '../../../components/MIconBtn'
import { collabApi } from '../../../../api/client'
import { announceNoteFilesChanged, useCollabNotesData } from '../../../../components/Collab/useCollabNotesData'
import { openFile } from '../../../../utils/fileDownload'
import { safeExternalHref } from '../../../../utils/safeUrl'
import MSheet from '../../../components/MSheet'
import { AddFieldButton, Eyebrow, FIELD_AREA_CLS, FIELD_CLS, FORM_LABEL_CLS, FormSheetBody, FormSheetFooter, FormSheetHeader, FormSheetSection } from '../sheets/PlSheetChrome'
import { formOptionClass } from '../sheets/formOptionClass'
import MConfirmSheet from '../../settings/MConfirmSheet'
import type { TripPlanner } from '../MTripShell'
import { PrimaryPill } from '../MTripShellParts'
import { TabScroller } from './tabChrome'
import {
  buildCategoryColorMap,
  getCategoryColor,
  noteCategoriesList,
  sortNotes,
  type CollabNoteData,
  type CollabNoteFile,
} from '../../../../components/Collab/collabModel'
import { offlineOr } from '../../../../utils/needsConnection'

interface MCollabNotesProps {
  planner: TripPlanner
}

interface GetNotesResponse { notes: CollabNoteData[] }
interface NoteResponse { note: CollabNoteData }

type NoteFormTarget = 'new' | CollabNoteData

interface NoteFormSubmitData {
  title: string
  content?: string
  category?: string
  color: string
  website: string | null
  pendingFiles: File[]
}

/** Label for a link chip: the host is what people recognise, "www." is noise. */
function linkHost(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url }
}

/**
 * Trip-tab Collab / Notes. The list and its WebSocket listener come from
 * useCollabNotesData, the hook the desktop panel reads too; no
 * `tripStore`/`tripActions` (10-tab-databindings.md §8.4). The demo only has a placeholder for this
 * sub-tab, so the card/filter/form design below is new (spec 03 §6.4 audit
 * item), built in the same visual language as MTransportsTab.
 */
export default function MCollabNotes({ planner }: MCollabNotesProps) {
  const { t, tripId, toast } = planner
  const canEdit = planner.can('collab_edit', planner.trip)
  const canUploadFiles = planner.can('file_upload', planner.trip)

  const { notes, setNotes, loading, uploadNoteFiles } = useCollabNotesData({ tripId, t, toast })
  const [activeCategory, setActiveCategory] = useState<string | null>(null)
  const [formTarget, setFormTarget] = useState<NoteFormTarget | null>(null)
  const [viewingNoteId, setViewingNoteId] = useState<number | null>(null)
  const [menuNoteId, setMenuNoteId] = useState<number | null>(null)
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null)

  const categories = noteCategoriesList(notes)
  const colorMap = buildCategoryColorMap(notes)
  const sorted = sortNotes(notes, activeCategory)
  const viewingNote = notes.find(note => note.id === viewingNoteId) ?? null
  const menuNote = notes.find(note => note.id === menuNoteId)
  const add = canEdit && <PrimaryPill label={t('collab.notes.new')} onClick={() => setFormTarget('new')} />

  const saveAttachments = useCallback(async (noteId: number, files: File[]) => {
    if (files.length === 0) return
    await uploadNoteFiles(noteId, files)
    try {
      const fresh = (await collabApi.getNotes(tripId)) as GetNotesResponse
      setNotes(fresh.notes || [])
    } catch {
      // The note was saved. A failed refresh must not cause another create.
    }
  }, [tripId, setNotes, uploadNoteFiles])

  const handleCreate = useCallback(async (data: NoteFormSubmitData) => {
    let created: CollabNoteData
    try {
      const res = (await collabApi.createNote(tripId, {
        title: data.title, content: data.content, category: data.category, color: data.color,
        website: data.website,
      })) as NoteResponse
      created = res.note
    } catch {
      toast.error(offlineOr(t, t('common.error')))
      throw new Error('create failed')
    }
    setNotes(prev => (prev.some(n => n.id === created.id) ? prev : [created, ...prev]))
    await saveAttachments(created.id, data.pendingFiles)
  }, [tripId, toast, t, setNotes, saveAttachments])

  const handleUpdate = useCallback(async (
    noteId: number,
    data: { title?: string; content?: string; category?: string; color?: string; pinned?: boolean; website?: string | null },
    pendingFiles: File[] = [],
  ) => {
    let updated: CollabNoteData | undefined
    try {
      const res = (await collabApi.updateNote(tripId, noteId, data)) as NoteResponse
      updated = res.note
    } catch {
      toast.error(offlineOr(t, t('common.error')))
      throw new Error('update failed')
    }
    if (updated) setNotes(prev => prev.map(n => (n.id === noteId ? { ...n, ...updated } : n)))
    await saveAttachments(noteId, pendingFiles)
  }, [tripId, toast, t, setNotes, saveAttachments])

  const handleDelete = useCallback(async (noteId: number) => {
    try {
      await collabApi.deleteNote(tripId, noteId)
      setNotes(prev => prev.filter(n => n.id !== noteId))
      announceNoteFilesChanged()
    } catch {
      toast.error(offlineOr(t, t('common.error')))
    }
  }, [tripId, toast, t, setNotes])

  // Returns whether the file is really gone — the form sheet only drops the
  // chip once the server confirmed it.
  const handleDeleteFile = useCallback(async (noteId: number, fileId: number) => {
    try {
      await collabApi.deleteNoteFile(tripId, noteId, fileId)
      setNotes(prev => prev.map(n => (
        n.id === noteId ? { ...n, attachments: n.attachments.filter(f => f.id !== fileId) } : n
      )))
      announceNoteFilesChanged()
      return true
    } catch {
      toast.error(offlineOr(t, t('common.error')))
      return false
    }
  }, [tripId, toast, t, setNotes])

  if (loading) {
    return (
      <TabScroller>
        <div className="flex flex-col items-center px-8 pt-16 text-center">
          <MDancingTrek size={84} className="mb-1" />
          <p className="font-geist text-[0.8125rem] font-medium text-m-muted">{t('common.loading')}</p>
        </div>
      </TabScroller>
    )
  }

  return (
    <TabScroller wide="full">
      {/* The categories scroll within their own room and fade at its edges; New
          Note stays outside that room, so it never lies over a category. */}
      {notes.length > 0 && (categories.length > 0 || canEdit) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {categories.length > 0 ? (
            <MChipStrip className="flex-1 gap-[6px]">
              <button
                type="button"
                onClick={() => setActiveCategory(null)}
                aria-pressed={activeCategory === null}
                className={`min-h-10 flex-none whitespace-nowrap rounded-full px-3 py-1 text-caption font-semibold ${
                  activeCategory === null ? 'bg-m-act text-m-actfg' : 'bg-[color:var(--m-ic)] text-m-muted'
                }`}
              >
                {t('collab.notes.all')}
              </button>
              {categories.map(cat => {
                const c = getCategoryColor(cat, colorMap)
                const active = activeCategory === cat
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCategory(prev => (prev === cat ? null : cat))}
                    aria-pressed={active}
                    className={`flex min-h-10 flex-none items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-caption font-semibold ${active ? 'bg-m-act text-m-actfg' : 'bg-m-ic text-m-muted'}`}
                  >
                    <span className="size-2 rounded-full" style={{ backgroundColor: c }} aria-hidden />
                    {cat}
                  </button>
                )
              })}
            </MChipStrip>
          ) : (
            <span />
          )}
          {add}
        </div>
      )}

      {sorted.length === 0 ? (
        <div className="flex min-h-full flex-1 flex-col items-center justify-center px-8 py-10 text-center">
          <MDancingTrek scene="notes" className="mb-2" />
          <p className="text-body font-medium text-m-muted">{t('collab.notes.empty')}</p>
          {notes.length === 0 && add && <div className="mt-4 max-w-full">{add}</div>}
        </div>
      ) : (
        // A board on a wide window: the notes in as many columns as fit, each
        // card whole in its column.
        <div className="wide:mt-2 wide:columns-[300px] wide:gap-3">
        {sorted.map(note => (
          <NoteCardRow
            key={note.id}
            note={note}
            color={getCategoryColor(note.category, colorMap)}
            onTap={() => setViewingNoteId(note.id)}
            onOpenMenu={canEdit ? () => setMenuNoteId(note.id) : undefined}
            t={t}
          />
        ))}
        </div>
      )}

      <NoteFormSheet
        open={formTarget !== null}
        target={formTarget}
        categories={categories}
        colorMap={colorMap}
        canUploadFiles={canUploadFiles}
        onClose={() => setFormTarget(null)}
        onSubmit={async data => {
          if (formTarget && formTarget !== 'new') {
            await handleUpdate(formTarget.id, {
              title: data.title, content: data.content, category: data.category, color: data.color,
              website: data.website,
            }, data.pendingFiles)
          } else {
            await handleCreate(data)
          }
        }}
        onDeleteExistingFile={handleDeleteFile}
        t={t}
      />

      <NoteViewSheet
        open={viewingNote != null} covered={formTarget != null} note={viewingNote} onClose={() => setViewingNoteId(null)} t={t}
        onEdit={canEdit && viewingNote ? () => setFormTarget(viewingNote) : undefined}
      />

      {canEdit && menuNote && (
        <MContextMenu
          open title={menuNote.title} icon={StickyNote} onClose={() => setMenuNoteId(null)}
          actions={[
            { key: 'edit', label: t('collab.notes.edit'), icon: <Pencil size={16} />, onClick: () => setFormTarget(menuNote) },
            {
              key: 'pin', label: t(menuNote.pinned ? 'collab.notes.unpin' : 'collab.notes.pin'),
              icon: menuNote.pinned ? <PinOff size={16} /> : <Pin size={16} />,
              onClick: () => { void handleUpdate(menuNote.id, { pinned: !menuNote.pinned }).catch(() => undefined) },
            },
            { key: 'delete', label: t('collab.notes.delete'), icon: <Trash2 size={16} />, onClick: () => setPendingDeleteId(menuNote.id) },
          ]}
        />
      )}

      <MConfirmSheet
        open={pendingDeleteId !== null}
        onClose={() => setPendingDeleteId(null)}
        title={t('collab.notes.confirmDeleteTitle')}
        message={t('collab.notes.confirmDeleteBody')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
        onConfirm={() => {
          if (pendingDeleteId !== null) handleDelete(pendingDeleteId)
          setPendingDeleteId(null)
        }}
      />
    </TabScroller>
  )
}

/* ------------------------------------------------------------------ */

function NoteCardRow({ note, color, onTap, onOpenMenu, t }: {
  note: CollabNoteData
  color: string
  onTap: () => void
  onOpenMenu?: () => void
  t: TripPlanner['t']
}) {
  const initial = (note.username || '?')[0]?.toUpperCase() || '?'
  const websiteHref = safeExternalHref(note.website)

  return (
    <article className="relative mb-2 rounded-[16px] border border-m-rowbr bg-m-sheetop p-3 wide:mb-3 wide:inline-block wide:w-full wide:break-inside-avoid wide:align-top">
      <div className="flex min-h-10 items-center gap-2">
        <div className="min-w-0 flex-1">
          <button type="button" onClick={onTap}
            className="block w-full break-words text-start text-body font-semibold after:absolute after:inset-0 after:rounded-[16px] focus-visible:after:ring-2 focus-visible:after:ring-m-act">
            <bdi>{note.title}</bdi>
          </button>
          {(note.category || !!note.pinned) && (
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-caption text-m-muted">
              {!!note.pinned && <Pin size={13} aria-label={t('collab.notes.unpin')} />}
              {note.category && <>
                <span className="size-2 flex-none rounded-full" style={{ backgroundColor: color }} aria-hidden />
                <span className="min-w-0 break-words">{note.category}</span>
              </>}
            </div>
          )}
        </div>
        {websiteHref && (
          <a href={websiteHref} target="_blank" rel="noopener noreferrer" aria-label={t('collab.notes.website')}
            className="relative z-10 grid size-10 flex-none place-items-center rounded-full bg-m-ic text-m-muted">
            <ExternalLink size={16} aria-hidden />
          </a>
        )}
        {onOpenMenu && (
          <MIconBtn variant="neutral" size={40} className="z-10" ariaLabel={`${t('files.menu')} (${note.title})`}
            ariaHaspopup="dialog" onClick={onOpenMenu}>
            <MoreHorizontal size={19} aria-hidden />
          </MIconBtn>
        )}
      </div>

      {note.content && (
        <div className="mt-2 line-clamp-3 [overflow-wrap:anywhere] text-control leading-snug text-m-muted [&_a]:relative [&_a]:z-10 [&_a]:underline [&_ol]:list-decimal [&_ol]:ps-4 [&_p]:mb-1 [&_strong]:font-bold [&_ul]:list-disc [&_ul]:ps-4">
          <Markdown remarkPlugins={[remarkGfm, remarkBreaks]} rehypePlugins={sanitizedMarkdownPlugins} components={sanitizedMarkdownComponents}>{note.content}</Markdown>
        </div>
      )}
      <div className="mt-2 flex items-center gap-2 text-caption text-m-muted">
        <span className="grid size-5 flex-none place-items-center rounded-full bg-m-ic text-xs font-semibold" aria-hidden>{initial}</span>
        <span dir="auto" className="min-w-0 flex-1 truncate">{note.username}</span>
        {note.attachments.length > 0 && (
          <span className="flex flex-none items-center gap-1">
            <Paperclip size={13} aria-hidden />
            {note.attachments.length}
          </span>
        )}
      </div>
    </article>
  )
}

function NoteFormSheet({ open, target, categories, colorMap, canUploadFiles, onClose, onSubmit, onDeleteExistingFile, t }: {
  open: boolean
  target: NoteFormTarget | null
  categories: string[]
  colorMap: Record<string, string>
  canUploadFiles: boolean
  onClose: () => void
  onSubmit: (data: NoteFormSubmitData) => Promise<void>
  onDeleteExistingFile: (noteId: number, fileId: number) => Promise<boolean>
  t: TripPlanner['t']
}) {
  const note = target && target !== 'new' ? target : null
  const isEdit = !!note

  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [category, setCategory] = useState<string | null>(null)
  const [addingCategory, setAddingCategory] = useState(false)
  const [newCategoryDraft, setNewCategoryDraft] = useState('')
  const [website, setWebsite] = useState('')
  const [pendingFiles, setPendingFiles] = useState<File[]>([])
  const [existingFiles, setExistingFiles] = useState<CollabNoteFile[]>([])
  // Files taken off go with Save, so closing the sheet leaves the note as it was.
  const [removedFileIds, setRemovedFileIds] = useState<number[]>([])
  const [submitting, setSubmitting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setTitle(note?.title || '')
    setContent(note?.content || '')
    setCategory(note?.category || null)
    setAddingCategory(false)
    setNewCategoryDraft('')
    setWebsite(note?.website || '')
    setPendingFiles([])
    setExistingFiles(note?.attachments || [])
    setRemovedFileIds([])
  }, [open, note])

  const canSubmit = title.trim().length > 0 && !submitting

  const handleSubmit = async () => {
    if (!canSubmit) return
    setSubmitting(true)
    try {
      await onSubmit({
        title: title.trim(),
        content: content.trim() || undefined,
        category: category || undefined,
        color: getCategoryColor(category, colorMap),
        // Always sent, never undefined: the server only writes the column when
        // the key is present, so an emptied field has to arrive as null to clear.
        website: website.trim() || null,
        pendingFiles,
      })
      if (note) {
        for (const fileId of removedFileIds) await onDeleteExistingFile(note.id, fileId)
      }
      onClose()
    } catch {
      // onSubmit already surfaced a toast
    } finally {
      setSubmitting(false)
    }
  }

  const confirmNewCategory = () => {
    const name = newCategoryDraft.trim()
    if (name) setCategory(name)
    setAddingCategory(false)
    setNewCategoryDraft('')
  }

  const categoryChoices = category && !categories.includes(category) ? [...categories, category] : categories
  const attachments = [
    ...existingFiles.map(file => ({
      key: file.id,
      name: file.original_name,
      remove: () => {
        setExistingFiles(prev => prev.filter(item => item.id !== file.id))
        setRemovedFileIds(prev => [...prev, file.id])
      },
    })),
    ...pendingFiles.map((file, index) => ({
      key: `pending-${index}`,
      name: file.name,
      remove: () => setPendingFiles(prev => prev.filter((_, i) => i !== index)),
    })),
  ]

  return (
    <MSheet open={open} onClose={onClose} form ariaLabel={isEdit ? t('collab.notes.edit') : t('collab.notes.new')}>
      <FormSheetHeader
        icon={StickyNote}
        title={isEdit ? t('collab.notes.edit') : t('collab.notes.new')}
        onClose={onClose}
        closeLabel={t('common.close')}
      />

      <FormSheetBody className="space-y-4">
        <FormSheetSection>
          <div className="grid gap-3">
            <label className="grid gap-1.5">
              <span className={FORM_LABEL_CLS}>{t('common.title')} *</span>
              <input
                type="text"
                dir="auto"
                value={title}
                onChange={e => setTitle(e.target.value)}
                maxLength={200}
                aria-required="true"
                placeholder={t('collab.notes.titlePlaceholder')}
                className={FIELD_CLS}
              />
            </label>
            <label className="grid gap-1.5">
              <span className={FORM_LABEL_CLS}>{t('collab.notes.content')}</span>
              <textarea
                dir="auto"
                value={content}
                onChange={e => setContent(e.target.value)}
                rows={4}
                placeholder={t('collab.notes.contentPlaceholder')}
                className={FIELD_AREA_CLS}
              />
            </label>
          </div>
        </FormSheetSection>

        <FormSheetSection>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Eyebrow>{t('collab.notes.category')}</Eyebrow>
              {categoryChoices.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {categoryChoices.map(cat => (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={category === cat}
                      onClick={() => setCategory(prev => (prev === cat ? null : cat))}
                      className={`${formOptionClass(category === cat)} max-w-full`}
                    >
                      <span className="size-2 shrink-0 rounded-full" style={{ background: getCategoryColor(cat, colorMap) }} aria-hidden />
                      <bdi className="min-w-0 break-words">{cat}</bdi>
                    </button>
                  ))}
                </div>
              )}
              {addingCategory ? (
                <div className="flex items-center gap-2">
                  <input
                    ref={focusRevealedEditor}
                    dir="auto"
                    value={newCategoryDraft}
                    onChange={e => setNewCategoryDraft(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); confirmNewCategory() } }}
                    aria-label={t('collab.notes.newCategory')}
                    placeholder={t('collab.notes.newCategory')}
                    className={FIELD_CLS}
                  />
                  <MIconBtn variant="neutral" size={44} onClick={confirmNewCategory} ariaLabel={t('common.add')} className="!bg-m-sheetop">
                    <Check size={16} aria-hidden />
                  </MIconBtn>
                </div>
              ) : (
                <AddFieldButton icon={Tag} label={t('collab.notes.newCategory')} onClick={() => setAddingCategory(true)} />
              )}
            </div>
            <label className="grid gap-1.5">
              <span className={FORM_LABEL_CLS}>{t('collab.notes.website')}</span>
              <input
                type="url"
                inputMode="url"
                dir="ltr"
                value={website}
                onChange={e => setWebsite(e.target.value)}
                placeholder={t('collab.notes.websitePlaceholder')}
                className={FIELD_CLS}
              />
            </label>
          </div>
        </FormSheetSection>

        {canUploadFiles && (
          <FormSheetSection>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={e => {
                const files = Array.from(e.currentTarget.files ?? [])
                if (files.length) setPendingFiles(prev => [...prev, ...files])
                e.currentTarget.value = ''
              }}
            />
            <div className="grid gap-1.5">
              <AddFieldButton icon={Paperclip} label={t('collab.notes.attachFiles')} onClick={() => fileInputRef.current?.click()} />
              {attachments.map(file => (
                <div key={file.key} className="flex min-w-0 items-center gap-2 rounded-xl border border-m-rowbr bg-m-sheetop ps-3 text-control text-m-ink">
                  <FileText size={14} className="shrink-0 text-m-muted" aria-hidden />
                  <bdi className="min-w-0 flex-1 truncate">{file.name}</bdi>
                  <button type="button" className="grid size-11 shrink-0 place-items-center rounded-xl text-m-muted" onClick={file.remove}
                    aria-label={t('collab.notes.removeFile', { name: file.name })}>
                    <X size={16} aria-hidden />
                  </button>
                </div>
              ))}
            </div>
          </FormSheetSection>
        )}
      </FormSheetBody>

      <FormSheetFooter
        onCancel={onClose}
        cancelLabel={t('collab.notes.cancel')}
        onSubmit={handleSubmit}
        submitLabel={isEdit ? t('collab.notes.save') : t('collab.notes.create')}
        submitDisabled={!canSubmit}
      />
    </MSheet>
  )
}

function NoteViewSheet({ open, covered, note, onEdit, onClose, t }: {
  open: boolean
  covered: boolean
  note: CollabNoteData | null
  onEdit?: () => void
  onClose: () => void
  t: TripPlanner['t']
}) {
  // Snapshot-on-open (same reasoning as MNoteSheet.tsx): the caller nulls
  // `note` immediately on close, but MSheet keeps rendering children through
  // its 280ms exit animation, so the sheet needs its own copy to survive it.
  const [snapshot, setSnapshot] = useState<CollabNoteData | null>(null)
  useEffect(() => {
    if (open) setSnapshot(note)
  }, [open, note])
  const websiteHref = safeExternalHref(snapshot?.website)

  return (
    <MSheet open={open} onClose={onClose} ariaLabel={snapshot?.title} covered={covered} form>
      <FormSheetHeader
        icon={StickyNote}
        title={snapshot?.title || ''}
        subtitle={snapshot?.category || undefined}
        trailing={onEdit && (
          <MIconBtn variant="neutral" size={40} ariaLabel={t('collab.notes.edit')} onClick={onEdit}>
            <Pencil size={17} aria-hidden />
          </MIconBtn>
        )}
        onClose={onClose}
        closeLabel={t('common.close')}
      />
      <FormSheetBody className="space-y-3">
        {snapshot?.content && (
          <div className="text-body leading-relaxed text-m-ink [overflow-wrap:anywhere] [&_a]:underline [&_ol]:list-decimal [&_ol]:ps-5 [&_p]:mb-2 [&_strong]:font-bold [&_ul]:list-disc [&_ul]:ps-5">
            <Markdown remarkPlugins={[remarkGfm, remarkBreaks]} rehypePlugins={sanitizedMarkdownPlugins} components={sanitizedMarkdownComponents}>{snapshot.content}</Markdown>
          </div>
        )}
        {websiteHref && (
          <a
            href={websiteHref}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex items-center gap-[5px] rounded-full border border-[color:var(--m-rowbr)] bg-m-card px-3 py-[7px] font-geist text-[0.71875rem] font-semibold text-m-ink"
          >
            <ExternalLink size={13} strokeWidth={2} className="text-m-muted" />
            {linkHost(websiteHref)}
          </a>
        )}
        {(snapshot?.attachments.length ?? 0) > 0 && (
          <div className="mt-4 flex flex-col gap-[6px]">
            {snapshot?.attachments.map(f => (
              <button
                key={f.id}
                type="button"
                onClick={() => openFile(f.url, f.original_name)}
                className="flex items-center gap-[6px] rounded-[10px] border border-[color:var(--m-rowbr)] bg-m-card px-[10px] py-[8px] text-start"
              >
                <FileText size={13} strokeWidth={2} className="flex-none text-m-muted" />
                <span className="min-w-0 flex-1 truncate font-geist text-[0.71875rem] font-semibold text-m-muted">
                  {f.original_name}
                </span>
              </button>
            ))}
          </div>
        )}
      </FormSheetBody>
    </MSheet>
  )
}
