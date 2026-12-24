import type { BudgetItem, Reservation, TripFile } from '../types'

/** Whether the place holds the file itself, or one of its stops does, rather than a booking on it. */
export function isOwnPlaceFile(file: TripFile, placeId: number, assignmentIds: number[] = []): boolean {
  return String(file.place_id) === String(placeId)
    || (file.linked_place_ids || []).includes(placeId)
    || (file.linked_assignment_ids || []).some(id => id != null && assignmentIds.includes(id))
}

/**
 * Whether anything besides the place holds the file too: a booking, another
 * place or stop, a note, a chat message, or an expense it is the receipt of. Such
 * a file comes off the place and stays; one only this place has goes to the trash.
 * The file names its expenses itself, so this holds while the budget is not there
 * (Costs off, a failed load); the budget knows a receipt added since the files loaded.
 */
export function isHeldElsewhere(
  file: TripFile,
  placeId: number,
  assignmentIds: number[],
  budgetItems: BudgetItem[],
): boolean {
  const others = (ids: (number | null)[] | undefined, own: number[]) =>
    (ids || []).some(id => id != null && !own.includes(id))
  return file.reservation_id != null
    || file.note_id != null
    || file.message_id != null
    || (file.place_id != null && String(file.place_id) !== String(placeId))
    || others(file.linked_reservation_ids, [])
    || others(file.linked_place_ids, [placeId])
    || others(file.linked_assignment_ids, assignmentIds)
    || others(file.linked_budget_item_ids, [])
    || budgetItems.some(item => (item.receipts || []).some(receipt => receipt.id === file.id))
}

/**
 * The files a place shows: its own, the ones pinned to one of its stops in the
 * plan, plus the ones attached to a booking that hangs on this place or on one
 * of its stops. A confirmation lives on the booking, and the place card was the
 * one screen that could not reach it (#2217). A hotel booking reaches its place
 * through the stay rather than its own place_id, the same way the card lists
 * the booking itself (getPlaceBookings, #2363).
 */
export function filesForPlace(
  files: TripFile[] | undefined,
  placeId: number | undefined,
  reservations: Reservation[] | undefined,
  assignmentIds: number[] = [],
): TripFile[] {
  if (placeId == null) return []
  const own = (files || []).filter(f => !f.deleted_at && isOwnPlaceFile(f, placeId, assignmentIds))
  const bookingIds = new Set(
    (reservations || [])
      .filter(r =>
        String(r.place_id) === String(placeId)
        || (r.accommodation_place_id != null && String(r.accommodation_place_id) === String(placeId))
        || (r.assignment_id != null && assignmentIds.includes(r.assignment_id)))
      .map(r => r.id),
  )
  if (bookingIds.size === 0) return own
  const seen = new Set(own.map(f => f.id))
  return [
    ...own,
    ...(files || []).filter(f => {
      if (f.deleted_at || seen.has(f.id)) return false
      if (f.reservation_id != null && bookingIds.has(Number(f.reservation_id))) return true
      return (f.linked_reservation_ids || []).some(id => id != null && bookingIds.has(id))
    }),
  ]
}

/** The files after an expense changed or went: the ones no longer among its receipts stop naming it. */
export function withReceiptsOf(files: TripFile[], itemId: number, receipts: { id: number }[]): TripFile[] {
  const kept = new Set(receipts.map(receipt => receipt.id))
  const stale = (file: TripFile) => !kept.has(file.id) && !!file.linked_budget_item_ids?.includes(itemId)
  if (!files.some(stale)) return files
  return files.map(file => stale(file)
    ? { ...file, linked_budget_item_ids: file.linked_budget_item_ids?.filter(id => id !== itemId) }
    : file)
}
