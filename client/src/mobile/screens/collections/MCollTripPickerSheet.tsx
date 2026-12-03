import { ChevronRight, Loader2, MapPin, Search, Luggage } from 'lucide-react'
import type { TranslationFn } from '../../../types'
import { useTripCopyPicker, type CopyCarry, type CopyCarryOptions } from '../../../components/Collections/useTripCopyPicker'
import CopyCarryPanel from '../../../components/Collections/CopyCarryPanel'
import MSheet from '../../components/MSheet'
import { AMOUNT_FIELD_CLS, FormSheetBody, FormSheetHeader } from '../trip/sheets/PlSheetChrome'
import MSkeleton from '../../components/MSkeleton'

interface MCollTripPickerSheetProps {
  open: boolean
  count: number
  onCopy: (tripId: number, carry: CopyCarry) => Promise<{ copied: number; skipped: { id: number; name: string }[] }>
  /** The notes and tags the copied places carry, offered to take along. */
  carryOptions?: CopyCarryOptions
  onClose: () => void
  t: TranslationFn
}

/**
 * "Copy to trip" trip picker: searchable trip rows; tapping one copies the
 * selected places and reconciles the dedup result into toasts.
 */
export default function MCollTripPickerSheet({ open, count, onCopy, carryOptions, onClose, t }: MCollTripPickerSheetProps) {
  const { loading, search, setSearch, filtered, busyTripId, dateRange, handleCopy, offersCarry, includeNotes, setIncludeNotes, tagIds, toggleTag } =
    useTripCopyPicker({ open, onCopy, onClose, t, carryOptions })

  const title = t('collections.copyN', { count })

  return (
    <MSheet open={open} onClose={onClose} ariaLabel={title}>
      <FormSheetHeader icon={Luggage} title={title} onClose={onClose} closeLabel={t('common.close')} />
      <FormSheetBody className="space-y-3">
        <div className={AMOUNT_FIELD_CLS}>
          <Search size={15} strokeWidth={2} className="flex-none text-m-muted" aria-hidden />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            enterKeyHint="search" placeholder={t('collections.copyToTripSearch')}
            aria-label={t('collections.copyToTripSearch')}
            className="min-w-0 flex-1 bg-transparent py-2 outline-none placeholder:text-m-muted"
          />
        </div>
        {offersCarry && carryOptions && (
          <CopyCarryPanel options={carryOptions} includeNotes={includeNotes} onIncludeNotes={setIncludeNotes} tagIds={tagIds} onToggleTag={toggleTag} variant="sheet" t={t} />
        )}
        {loading ? (
          <MSkeleton variant="rows" count={4} />
        ) : filtered.length === 0 ? (
          <p className="m-0 rounded-[14px] bg-m-ic p-4 text-center text-control text-m-muted">{t('collections.noTrips')}</p>
        ) : (
          <ul className="divide-y divide-m-rowbr overflow-hidden rounded-[14px] border border-m-rowbr bg-m-sheetop">
            {filtered.map(trip => {
              const date = dateRange(trip)
              return (
                <li key={trip.id}>
                  <button
                    type="button"
                    onClick={() => void handleCopy(trip.id)}
                    disabled={busyTripId != null}
                    className="flex min-h-12 w-full items-center gap-2.5 px-3 py-2 text-start active:bg-m-ic disabled:opacity-60"
                  >
                    <span className="grid size-9 flex-none place-items-center overflow-hidden rounded-lg bg-m-ic text-m-muted">
                      {trip.cover_image
                        ? <img src={trip.cover_image} alt="" className="size-full object-cover" />
                        : <MapPin size={15} aria-hidden />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span dir="auto" className="block truncate text-control font-medium text-m-ink">{trip.title}</span>
                      {date && <span className="block truncate text-caption text-m-muted">{date}</span>}
                    </span>
                    {busyTripId === trip.id
                      ? <Loader2 size={15} className="flex-none animate-spin text-m-muted" aria-hidden />
                      : <ChevronRight size={15} className="flex-none text-m-muted rtl:rotate-180" aria-hidden />}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </FormSheetBody>
    </MSheet>
  )
}
