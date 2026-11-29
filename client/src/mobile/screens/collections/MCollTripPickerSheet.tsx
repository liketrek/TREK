import { CalendarDays, Copy, Loader2, MapPin, Search, Luggage } from 'lucide-react'
import type { TranslationFn } from '../../../types'
import { useTripCopyPicker, type CopyCarry, type CopyCarryOptions } from '../../../components/Collections/useTripCopyPicker'
import CopyCarryPanel from '../../../components/Collections/CopyCarryPanel'
import MSheet from '../../components/MSheet'
import { SheetHeader } from './MCollSheetKit'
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
  const { loading, search, setSearch, filtered, busyTripId, dateRange, handleCopy, offersCarry, includeNotes, setIncludeNotes, tagIds, toggleTag, personalTagIds, togglePersonalTag } =
    useTripCopyPicker({ open, onCopy, onClose, t, carryOptions })

  const title = t('collections.copyN', { count })

  return (
    <MSheet open={open} onClose={onClose} material="glass" ariaLabel={title}>
      <SheetHeader
        icon={<Luggage size={19} strokeWidth={1.8} />} title={title} onClose={onClose} closeLabel={t('common.close')} />
      <div className="min-h-0 flex-1 overflow-y-auto px-[18px] pb-[18px] pt-[14px]">
        <div className="mb-2 flex h-9 items-center gap-2 rounded-[12px] border border-[color:var(--m-rowbr)] bg-[color:var(--m-sheet)] px-[13px]">
          <Search size={15} strokeWidth={2.2} className="flex-none text-m-muted" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            enterKeyHint="search" placeholder={t('collections.copyToTripSearch')}
            className="min-w-0 flex-1 bg-transparent font-geist text-[0.78125rem] text-m-ink outline-none placeholder:text-m-faint"
          />
        </div>
        {offersCarry && carryOptions && (
          <div className="mb-3">
            <CopyCarryPanel options={carryOptions} includeNotes={includeNotes} onIncludeNotes={setIncludeNotes} tagIds={tagIds} onToggleTag={toggleTag} personalTagIds={personalTagIds} onTogglePersonalTag={togglePersonalTag} variant="sheet" t={t} />
          </div>
        )}
        {loading ? (
          <MSkeleton variant="rows" count={4} />
        ) : filtered.length === 0 ? (
          <div className="py-10 text-center font-geist text-[0.78125rem] text-m-faint">{t('collections.noTrips')}</div>
        ) : (
          filtered.map(trip => {
            const busy = busyTripId === trip.id
            return (
              <button
                key={trip.id}
                type="button"
                onClick={() => handleCopy(trip.id)}
                disabled={busy}
                className="mb-2 flex w-full items-center gap-[11px] rounded-[14px] border border-[color:var(--m-rowbr)] bg-[color:var(--m-sheet)] px-3 py-[10px] text-start disabled:opacity-60"
              >
                <span className="flex h-9 w-9 flex-none items-center justify-center overflow-hidden rounded-[10px] bg-[color:var(--m-ic)] text-m-faint">
                  {trip.cover_image
                    ? <img src={trip.cover_image} alt="" className="h-full w-full object-cover" />
                    : <MapPin size={15} strokeWidth={2} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span dir="auto" className="block truncate text-[0.8125rem] font-semibold text-m-ink">{trip.title}</span>
                  {dateRange(trip) && (
                    <span className="mt-[1px] flex items-center gap-1 truncate font-geist text-[0.6875rem] text-m-muted">
                      <CalendarDays size={11} strokeWidth={2} className="flex-none" /> {dateRange(trip)}
                    </span>
                  )}
                </span>
                {busy
                  ? <Loader2 size={15} className="flex-none animate-spin text-m-faint" />
                  : <Copy size={15} strokeWidth={2} className="flex-none text-m-faint" />}
              </button>
            )
          })
        )}
      </div>
    </MSheet>
  )
}
