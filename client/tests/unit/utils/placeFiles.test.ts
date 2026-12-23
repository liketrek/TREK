import { describe, expect, it } from 'vitest'
import { filesForPlace, isHeldElsewhere, isOwnPlaceFile } from '../../../src/utils/placeFiles'
import type { BudgetItem, Reservation, TripFile } from '../../../src/types'

// FE-UTIL-PLACEFILES-001 to FE-UTIL-PLACEFILES-010

const file = (over: Partial<TripFile>): TripFile => ({
  id: 1, trip_id: 5, original_name: 'a.pdf', url: '/uploads/a.pdf',
  place_id: null, reservation_id: null, deleted_at: null,
  ...over,
} as unknown as TripFile)

const booking = (over: Partial<Reservation>): Reservation => ({
  id: 90, trip_id: 5, title: 'Table', type: 'restaurant',
  place_id: null, assignment_id: null,
  ...over,
} as unknown as Reservation)

describe('filesForPlace', () => {
  it('FE-UTIL-PLACEFILES-001: keeps the files the place owns, by column and by link', () => {
    const own = file({ id: 1, place_id: 7 })
    const linked = file({ id: 2, linked_place_ids: [7] })
    const other = file({ id: 3, place_id: 8 })
    expect(filesForPlace([own, linked, other], 7, []).map(f => f.id)).toEqual([1, 2])
  })

  it('FE-UTIL-PLACEFILES-002: adds the files of a booking that sits on the place (#2217)', () => {
    const files = [file({ id: 4, reservation_id: 90 })]
    const bookings = [booking({ id: 90, place_id: 7 })]
    expect(filesForPlace(files, 7, bookings).map(f => f.id)).toEqual([4])
  })

  it('FE-UTIL-PLACEFILES-003: reaches a booking through the stop it hangs on, not only through place_id', () => {
    const files = [file({ id: 5, reservation_id: 90 })]
    const bookings = [booking({ id: 90, assignment_id: 11 })]
    expect(filesForPlace(files, 7, bookings, [11]).map(f => f.id)).toEqual([5])
    // Without that stop in the day, the booking is not this place's business.
    expect(filesForPlace(files, 7, bookings, [12])).toEqual([])
  })

  it('FE-UTIL-PLACEFILES-004: a file linked to the booking counts like one stored on it', () => {
    const files = [file({ id: 6, linked_reservation_ids: [90] })]
    expect(filesForPlace(files, 7, [booking({ id: 90, place_id: 7 })]).map(f => f.id)).toEqual([6])
  })

  it('FE-UTIL-PLACEFILES-005: lists a file once when it is both the place\'s and the booking\'s', () => {
    const both = file({ id: 7, place_id: 7, reservation_id: 90 })
    expect(filesForPlace([both], 7, [booking({ id: 90, place_id: 7 })]).map(f => f.id)).toEqual([7])
  })

  it('FE-UTIL-PLACEFILES-006: drops deleted files and answers empty without a place', () => {
    const gone = file({ id: 8, place_id: 7, deleted_at: '2026-09-01' })
    const bookingFileGone = file({ id: 9, reservation_id: 90, deleted_at: '2026-09-01' })
    expect(filesForPlace([gone, bookingFileGone], 7, [booking({ id: 90, place_id: 7 })])).toEqual([])
    expect(filesForPlace([file({ id: 10, place_id: 7 })], undefined, [])).toEqual([])
  })

  it('FE-UTIL-PLACEFILES-007: reaches a hotel booking through the stay on the place', () => {
    // A hotel booking keeps place_id empty; the place is the stay's (#2363).
    const stay = booking({ id: 90, place_id: null, assignment_id: null, accommodation_place_id: 7 })
    const stored = file({ id: 11, reservation_id: 90 })
    const linked = file({ id: 12, linked_reservation_ids: [90] })
    expect(filesForPlace([stored, linked], 7, [stay]).map(f => f.id)).toEqual([11, 12])
    // A stay on another place lends nothing to this one.
    expect(filesForPlace([stored], 7, [{ ...stay, accommodation_place_id: 8 }])).toEqual([])
  })

  it('FE-UTIL-PLACEFILES-008: keeps a file pinned to one of the place\'s stops', () => {
    const pinned = file({ id: 13, linked_assignment_ids: [11] })
    expect(filesForPlace([pinned], 7, [], [11]).map(f => f.id)).toEqual([13])
    expect(filesForPlace([pinned], 7, [], [12])).toEqual([])
  })
})

describe('removing a file from a place (#3480)', () => {
  it('FE-UTIL-PLACEFILES-009: a file is the place\'s own by column, link or stop, not through a booking', () => {
    expect(isOwnPlaceFile(file({ place_id: 7 }), 7)).toBe(true)
    expect(isOwnPlaceFile(file({ linked_place_ids: [7] }), 7)).toBe(true)
    expect(isOwnPlaceFile(file({ linked_assignment_ids: [11] }), 7, [11])).toBe(true)
    expect(isOwnPlaceFile(file({ linked_assignment_ids: [11] }), 7, [12])).toBe(false)
    expect(isOwnPlaceFile(file({ reservation_id: 90 }), 7)).toBe(false)
  })

  it('FE-UTIL-PLACEFILES-010: a booking, another place or stop, a note, a message or an expense holds a file too', () => {
    const held = (over: Partial<TripFile>, budget: BudgetItem[] = []) =>
      isHeldElsewhere(file({ id: 1, place_id: 7, ...over }), 7, [11], budget)
    expect(held({})).toBe(false)
    expect(held({ linked_place_ids: [7], linked_assignment_ids: [11, null], linked_reservation_ids: [] })).toBe(false)
    expect(held({ reservation_id: 90 })).toBe(true)
    expect(held({ note_id: 3 })).toBe(true)
    expect(held({ message_id: 4 })).toBe(true)
    expect(held({ linked_budget_item_ids: [5] })).toBe(true)
    expect(held({ linked_budget_item_ids: [] })).toBe(false)
    expect(held({ place_id: 8, linked_place_ids: [7] })).toBe(true)
    expect(held({ linked_reservation_ids: [90] })).toBe(true)
    expect(held({ linked_place_ids: [8] })).toBe(true)
    expect(held({ linked_assignment_ids: [12] })).toBe(true)
    expect(held({}, [{ id: 5, receipts: [{ id: 1 }] } as unknown as BudgetItem])).toBe(true)
    expect(held({}, [{ id: 5 } as unknown as BudgetItem])).toBe(false)
  })
})
