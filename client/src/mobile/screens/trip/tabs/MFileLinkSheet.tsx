import { useRef, useState } from 'react'
import { Check, ChevronLeft, Link2, Loader2, MapPin, Search, Ticket, TrainFront } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import MIconBtn from '../../../components/MIconBtn'
import MSheet from '../../../components/MSheet'
import { PHONE_FILE_LINK_RULES, toggleFileLink, type FileLinkField } from '../../../../components/Files/fileActions'
import { linkedFileIds } from '../../../../components/Files/fileListRules'
import type { TripFile } from '../../../../types'
import { translateApiError } from '../../../../i18n'
import type { TripPlanner } from '../MTripShell'
import { textMatchesSearch } from '../../../../utils/placeSearch'
import { AMOUNT_FIELD_CLS, FormSheetBody, FormSheetHeader } from '../sheets/PlSheetChrome'
import { DETAIL_SECTION_TITLE } from '../sheets/MTripSheetUi'

interface MFileLinkSheetProps {
  planner: TripPlanner
  /** null closes the sheet; kept mounted through the exit animation via heldRef. */
  file: TripFile | null
  onClose: () => void
  onBack?: (file: TripFile) => void
}

/**
 * Link picker for a file (spec 03 §5.3 "Verknüpfen", §7.3 m:n): toggles the
 * file's place_id/reservation_id (first link) or an addLink/removeLink file_link
 * record (further links) through toggleFileLink, the two-tier rule
 * FileManagerAssignModal.tsx runs on desktop, flattened to a single list per
 * section instead of grouping places by day (v1 simplification, see report).
 */
export default function MFileLinkSheet({ planner, file, onClose, onBack }: MFileLinkSheetProps) {
  const { t, tripId, places, reservations, TRANSPORT_TYPES, tripActions, toast } = planner
  const open = file != null

  const heldRef = useRef<TripFile | null>(file)
  if (file) heldRef.current = file
  const shown = file ?? heldRef.current

  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const fileId = file?.id ?? null
  const [previousFileId, setPreviousFileId] = useState(fileId)
  if (fileId !== previousFileId) {
    setPreviousFileId(fileId)
    if (fileId !== null) setQuery('')
  }

  if (!shown) return <MSheet open={false} onClose={onClose} variant="card" material="glass" />

  const placeIds = new Set(linkedFileIds(shown, 'place_id'))
  const resIds = new Set(linkedFileIds(shown, 'reservation_id'))

  const toggle = async (field: FileLinkField, targetId: number) => {
    if (busyKey) return
    const key = `${field === 'place_id' ? 'p' : 'r'}${targetId}`
    setBusyKey(key)
    try {
      await toggleFileLink(tripId, shown, field, targetId, PHONE_FILE_LINK_RULES)
      await tripActions.loadFiles(tripId)
    } catch (err) {
      toast.error(translateApiError(t, err, 'files.toast.assignError'))
    } finally {
      setBusyKey(null)
    }
  }

  const placeRows = places
    .filter(place => textMatchesSearch([place.name, place.address], query))
    .map(place => ({ key: `p${place.id}`, id: place.id, label: place.name, active: placeIds.has(place.id) }))
  const bookingRows: typeof placeRows = []
  const transportRows: typeof placeRows = []
  for (const reservation of reservations) {
    if (!textMatchesSearch([reservation.title], query)) continue
    const row = { key: `r${reservation.id}`, id: reservation.id, label: reservation.title, active: resIds.has(reservation.id) }
    const rows = TRANSPORT_TYPES.has(reservation.type) ? transportRows : bookingRows
    rows.push(row)
  }
  const groups = [
    { key: 'places', field: 'place_id' as const, title: t('files.assignPlace'), Icon: MapPin, rows: placeRows },
    { key: 'bookings', field: 'reservation_id' as const, title: t('files.assignBooking'), Icon: Ticket, rows: bookingRows },
    { key: 'transports', field: 'reservation_id' as const, title: t('files.assignTransport'), Icon: TrainFront, rows: transportRows },
  ].filter(group => group.rows.length > 0)
  const isEmpty = places.length === 0 && reservations.length === 0
  const title = t('files.linkTitle')

  return (
    <MSheet open={open} onClose={onClose} variant="card" material="glass" ariaLabel={title} form>
      <FormSheetHeader
        icon={Link2}
        leading={onBack && (
          <MIconBtn variant="neutral" size={40} ariaLabel={t('common.back')} onClick={() => onBack(shown)}>
            <ChevronLeft size={19} className="rtl:rotate-180" aria-hidden />
          </MIconBtn>
        )}
        title={title}
        subtitle={<bdi>{shown.original_name}</bdi>}
        onClose={onClose}
        closeLabel={t('common.close')}
      />
      <FormSheetBody className="space-y-4">
        {!isEmpty && (
          <label className={AMOUNT_FIELD_CLS}>
            <Search size={16} className="flex-none text-m-muted" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder={t('common.search')}
              aria-label={t('common.search')}
              enterKeyHint="search"
              className="min-w-0 flex-1 bg-transparent py-2 text-control outline-none"
            />
          </label>
        )}
        {groups.length === 0 && (
          <p role="status" className="rounded-[14px] bg-m-ic p-4 text-center text-control text-m-muted">
            {t(isEmpty ? 'files.linkEmpty' : 'collections.empty.noMatchTitle')}
          </p>
        )}
        {groups.map(({ key, field, title: groupTitle, Icon, rows }) => (
          <div key={key}>
            <h3 className={`mb-2 ${DETAIL_SECTION_TITLE}`}>{groupTitle}</h3>
            <div className="divide-y divide-m-rowbr overflow-hidden rounded-[14px] bg-m-ic px-3">
              {rows.map(row => (
                <LinkRow key={row.key} icon={Icon} label={row.label} active={row.active} busy={busyKey === row.key}
                  disabled={busyKey != null} onClick={() => void toggle(field, row.id)} />
              ))}
            </div>
          </div>
        ))}
      </FormSheetBody>
    </MSheet>
  )
}

function LinkRow({ icon: Icon, label, active, busy, disabled, onClick }: {
  icon: LucideIcon
  label: string
  active: boolean
  busy: boolean
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      aria-busy={busy || undefined}
      className="flex min-h-12 w-full items-center gap-3 py-2 text-start disabled:opacity-60"
    >
      <span className="grid size-8 flex-none place-items-center rounded-lg bg-m-sheetop text-m-muted" aria-hidden>
        <Icon size={16} strokeWidth={2} />
      </span>
      <span dir="auto" className="min-w-0 flex-1 break-words text-control font-medium text-m-ink">{label}</span>
      <span className="grid size-5 flex-none place-items-center" aria-hidden>
        {busy ? <Loader2 size={16} className="animate-spin text-m-muted" /> : active && <Check size={16} strokeWidth={2.5} />}
      </span>
    </button>
  )
}
