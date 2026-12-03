import { useState } from 'react'
import { Bookmark, ChevronRight, Loader2, ListPlus } from 'lucide-react'
import type { Collection } from '@trek/shared'
import type { TranslationFn } from '../../../types'
import MSheet from '../../components/MSheet'
import { FormSheetBody, FormSheetHeader } from '../trip/sheets/PlSheetChrome'

export type MCollListPickerMode = 'move' | 'copy'

interface MCollListPickerSheetProps {
  /** null = closed; kept mounted for the exit animation. */
  mode: MCollListPickerMode | null
  lists: Collection[]
  count: number
  onPick: (targetId: number) => Promise<void>
  onClose: () => void
  t: TranslationFn
}

/** Target-list picker for moving / duplicating the selection into another list. */
export default function MCollListPickerSheet({ mode, lists, count, onPick, onClose, t }: MCollListPickerSheetProps) {
  const [held, setHeld] = useState<MCollListPickerMode | null>(mode)
  if (mode && mode !== held) setHeld(mode)
  const [busyId, setBusyId] = useState<number | null>(null)

  const title = held === 'move'
    ? t('collections.moveToListTitle', { count })
    : t('collections.duplicateToListTitle', { count })

  const pick = async (id: number) => {
    if (busyId != null) return
    setBusyId(id)
    try {
      await onPick(id)
    } catch {
      // The caller reports its own failures; the sheet only releases the row.
    } finally {
      setBusyId(null)
    }
  }

  return (
    <MSheet open={mode != null} onClose={onClose} ariaLabel={title}>
      <FormSheetHeader icon={ListPlus} title={title} onClose={onClose} closeLabel={t('common.close')} />
      <FormSheetBody>
        {lists.length === 0 ? (
          <p className="m-0 rounded-[14px] bg-m-ic p-4 text-center text-control text-m-muted">{t('collections.noOtherLists')}</p>
        ) : (
          <ul className="divide-y divide-m-rowbr overflow-hidden rounded-[14px] border border-m-rowbr bg-m-sheetop">
            {lists.map(list => (
              <li key={list.id}>
                <button
                  type="button"
                  onClick={() => void pick(list.id)}
                  disabled={busyId != null}
                  className="flex min-h-12 w-full items-center gap-2.5 px-3 py-2 text-start active:bg-m-ic disabled:opacity-60"
                >
                  <span className="grid size-8 flex-none place-items-center rounded-lg bg-m-ic text-m-muted" style={{ color: list.color || undefined }}>
                    <Bookmark size={15} aria-hidden />
                  </span>
                  <span dir="auto" className="min-w-0 flex-1 truncate text-control font-medium text-m-ink">{list.name}</span>
                  <span className="tabular-nums text-caption text-m-muted">{list.place_count ?? 0}</span>
                  {busyId === list.id
                    ? <Loader2 size={15} className="flex-none animate-spin text-m-muted" aria-hidden />
                    : <ChevronRight size={15} className="flex-none text-m-muted rtl:rotate-180" aria-hidden />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </FormSheetBody>
    </MSheet>
  )
}
