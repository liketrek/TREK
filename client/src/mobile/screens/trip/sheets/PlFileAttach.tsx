import { useRef, useState } from 'react'
import { ExternalLink, FileText, Link2, Paperclip, Wallet, X } from 'lucide-react'
import { openFile } from '../../../../utils/fileDownload'
import { isWalletPass } from '../../../../components/Files/FileManager.helpers'
import type { PlaceFileRemovalOf } from '../../../../components/Planner/usePlaceFileRemoval'
import type { TripFile } from '../../../../types'
import MRemoveFileButton from './MRemoveFileButton'
import type { TripPlanner } from '../MTripShell'
import { AddFieldButton, Eyebrow, FormSheetSection } from './PlSheetChrome'

interface PlFileAttachProps {
  planner: TripPlanner
  files: File[]
  onAdd: (files: File[]) => void
  onRemove: (index: number) => void
  /** False hides the picker pill (no upload permission); the row still lists and links files. */
  canAttach?: boolean
  /** Files already on the record, listed above the pending ones and opened on tap. */
  attached?: TripFile[]
  /** What removing an attached file does; without it the rows only open. */
  removalOf?: PlaceFileRemovalOf
  /** The trip's other files the record could take; empty hides the link pill. */
  linkable?: TripFile[]
  /** Links one; resolves true when it worked, which folds the list away. */
  onLink?: (file: TripFile) => Promise<boolean>
  grouped?: boolean
}

const ITEM_BOX = 'flex min-h-11 min-w-0 items-center gap-2.5 rounded-xl border border-m-rowbr bg-m-sheetop px-3 py-2 text-start'
// The picker scrolls at 200px. Keep each row tall enough for every line of its name.
const ITEM_CLS = `${ITEM_BOX} w-full shrink-0`
const ITEM_NAME = 'min-w-0 flex-1 whitespace-normal text-control font-medium text-m-ink [overflow-wrap:anywhere]'

/**
 * Files row of the place and booking forms: picker pill plus the pending
 * attachments the sheet uploads after save. On a saved booking it also lists
 * the files already attached and links one the trip already has (#2084).
 * Clipboard paste is handled by the sheet's onPaste so it works from any
 * focused field.
 */
export default function PlFileAttach({ planner, files, onAdd, onRemove, canAttach = true, attached = [], removalOf, linkable = [], onLink, grouped = false }: PlFileAttachProps) {
  const { t } = planner
  const inputRef = useRef<HTMLInputElement>(null)
  const [picking, setPicking] = useState(false)
  const canLink = !!onLink && linkable.length > 0

  const contents = (
    <>
      {(canAttach || canLink) && (
        <div className={`grid gap-2 ${canAttach && canLink ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {canLink && (
            <AddFieldButton icon={Link2} label={t('files.link')} onClick={() => setPicking(v => !v)} pressed={picking} ariaExpanded={picking} />
          )}
          {canAttach && <AddFieldButton icon={Paperclip} label={t('files.attach')} onClick={() => inputRef.current?.click()} />}
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onChange={e => {
          onAdd(Array.from(e.target.files || []))
          e.target.value = ''
        }}
      />
      {picking && canLink && (
        <div className="mt-2 flex max-h-[200px] flex-col gap-1 overflow-y-auto">
          {linkable.map(file => (
            <button
              key={file.id}
              type="button"
              onClick={async () => { if (await onLink!(file)) setPicking(false) }}
              className={ITEM_CLS}
            >
              <FileText size={16} className="shrink-0 text-m-muted" aria-hidden />
              <span dir="auto" className={ITEM_NAME}>{file.original_name}</span>
              <Link2 size={16} className="shrink-0 text-m-muted" aria-hidden />
            </button>
          ))}
        </div>
      )}
      {(attached.length > 0 || files.length > 0) && (
        <div className="mt-2 flex flex-col gap-1">
          {attached.map(file => {
            const removal = removalOf?.(file)
            const row = (
            <button key={file.id} type="button" onClick={() => { void openFile(file.url, file.original_name) }} className={removal ? `${ITEM_BOX} flex-1` : ITEM_CLS}>
              {isWalletPass(file.mime_type, file.original_name)
                ? <Wallet size={16} className="shrink-0 text-m-ink" aria-hidden />
                : <FileText size={16} className="shrink-0 text-m-muted" aria-hidden />}
              <span dir="auto" className={ITEM_NAME}>{file.original_name}</span>
              <ExternalLink size={16} className="shrink-0 text-m-muted" aria-hidden />
            </button>
            )
            return removal ? (
              <div key={file.id} className="flex items-center gap-1">
                {row}
                <MRemoveFileButton removal={removal} name={file.original_name} />
              </div>
            ) : row
          })}
          {files.map((file, idx) => (
            <div key={`${file.name}-${idx}`} className={ITEM_CLS}>
              <Paperclip size={16} className="shrink-0 text-m-muted" aria-hidden />
              <span dir="auto" className={ITEM_NAME}>{file.name}</span>
              <button
                type="button"
                onClick={() => onRemove(idx)}
                aria-label={t('common.delete')}
                className="grid size-10 shrink-0 place-items-center rounded-full bg-m-ic text-m-muted"
              >
                <X size={16} aria-hidden />
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  )
  return grouped ? (
    <FormSheetSection title={t('files.title')} className="mt-4">{contents}</FormSheetSection>
  ) : (
    <div>
      <Eyebrow className="mb-1.5 mt-3">{t('files.title')}</Eyebrow>
      {contents}
    </div>
  )
}
