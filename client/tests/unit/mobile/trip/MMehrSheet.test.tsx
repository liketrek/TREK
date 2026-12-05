import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FolderOpen, Users } from 'lucide-react'
import type { AiStatusResponse } from '@trek/shared'
import MMehrSheet from '../../../../src/mobile/screens/trip/sheets/MMehrSheet'
import type { MTripShellApi, TripPlanner } from '../../../../src/mobile/screens/trip/MTripShell'
import type { TripFile, TripMember } from '../../../../src/types'
import { buildPlanner, buildShell } from '../../../helpers/mobileTrip'
import { resetAllStores } from '../../../helpers/store'
import { useAssistantStore } from '../../../../src/store/assistantStore'
import { useTripStore } from '../../../../src/store/tripStore'
import { buildAssignment, buildDay, buildPlace, buildTrip } from '../../../helpers/factories'
import { fireEvent, render, screen, within } from '../../../helpers/render'

// FE-MOB-MEHR-001 to FE-MOB-MEHR-017
//
// The sheet takes its copy from the real TranslationProvider, so the visible
// strings are asserted in English.

const TABS = [
  { id: 'plan', label: 'Plan', icon: FolderOpen },
  { id: 'transports', label: 'Transport', icon: FolderOpen },
  { id: 'buchungen', label: 'Bookings', icon: FolderOpen },
  { id: 'finanzplan', label: 'Budget', icon: FolderOpen },
  { id: 'listen', label: 'Lists', icon: FolderOpen },
  { id: 'dateien', label: 'Files', icon: FolderOpen },
  { id: 'collab', label: 'Collaboration', icon: Users },
]

const FILES = [
  { id: 1, trip_id: 1, filename: 'a.pdf', deleted_at: null },
  { id: 2, trip_id: 1, filename: 'b.pdf', deleted_at: null },
  { id: 3, trip_id: 1, filename: 'gone.pdf', deleted_at: '2026-05-01T10:00:00Z' },
] as unknown as TripFile[]

const MEMBERS = [
  { user_id: 1, username: 'maurice', role: 'owner' },
  { user_id: 2, username: 'julien', role: 'editor' },
  { user_id: 3, username: 'guest', role: 'viewer' },
] as unknown as TripMember[]

function renderSheet(plannerOverrides: Partial<TripPlanner> = {}, shellOverrides: Partial<MTripShellApi> = {}) {
  const planner = buildPlanner({
    TRIP_TABS: TABS as TripPlanner['TRIP_TABS'],
    files: FILES,
    tripMembers: MEMBERS,
    ...plannerOverrides,
  })
  const shell = buildShell({ sheet: { id: 'mehr' }, ...shellOverrides })
  render(<MMehrSheet planner={planner} shell={shell} />)
  return { planner, shell }
}

describe('MMehrSheet', () => {
  beforeEach(() => {
    resetAllStores()
  })

  it('FE-MOB-MEHR-001: stays closed while another sheet id is active', () => {
    renderSheet({}, { sheet: { id: 'days' } })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('FE-MOB-MEHR-002: opens as the "More" panel', () => {
    renderSheet()
    expect(screen.getByRole('dialog', { name: 'More' })).toBeInTheDocument()
  })

  it('FE-MOB-MEHR-003: lists only the sections that are not in the dock', () => {
    renderSheet()
    expect(screen.getByRole('button', { name: /Files/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Collaboration/ })).toBeInTheDocument()
    for (const dockLabel of ['Plan', 'Transport', 'Bookings', 'Budget', 'Lists']) {
      expect(screen.queryByRole('button', { name: new RegExp(`^${dockLabel}`) })).not.toBeInTheDocument()
    }
  })

  it('FE-MOB-MEHR-004: lists Files as a single navigation label', () => {
    renderSheet()
    expect(screen.getByRole('button', { name: 'Files' })).toBeVisible()
  })

  it('FE-MOB-MEHR-005: lists Collaboration as a single navigation label', () => {
    renderSheet()
    expect(screen.getByRole('button', { name: 'Collaboration' })).toBeVisible()
  })

  it('FE-MOB-MEHR-006: a plugin row exposes its label without a made-up stat', () => {
    renderSheet({
      TRIP_TABS: [...TABS, { id: 'plugin:todos', label: 'Trip To-Dos', icon: FolderOpen }] as TripPlanner['TRIP_TABS'],
    })
    expect(screen.getByRole('button', { name: 'Trip To-Dos' })).toHaveTextContent('Trip To-Dos')
  })

  it('FE-MOB-MEHR-007: survives a tab entry without an icon component', () => {
    renderSheet({ TRIP_TABS: [{ id: 'plugin:bare', label: 'Bare Plugin', icon: undefined }] as unknown as TripPlanner['TRIP_TABS'] })
    const row = screen.getByRole('button', { name: 'Bare Plugin' })
    expect(row.querySelectorAll('svg')).toHaveLength(1)
  })

  it('FE-MOB-MEHR-008: opening a section closes the sheet and switches the trip tab', () => {
    const { shell } = renderSheet()
    fireEvent.click(screen.getByRole('button', { name: /Files/ }))
    expect(shell.closeSheet).toHaveBeenCalledTimes(1)
    expect(shell.setTrTab).toHaveBeenCalledWith('dateien')
  })

  it('FE-MOB-MEHR-009: trip actions have one entry through Trip settings', () => {
    const { shell } = renderSheet()
    for (const label of ['Export', 'Edit Trip', 'Offline']) {
      expect(screen.queryByRole('button', { name: label })).not.toBeInTheDocument()
    }
    fireEvent.click(screen.getByRole('button', { name: 'Trip settings' }))
    expect(shell.openSheet).toHaveBeenCalledWith('members')
  })

  it('FE-MOB-MEHR-010: viewers can reach Trip settings', () => {
    renderSheet({ can: vi.fn(() => false) })
    expect(screen.getByRole('button', { name: 'Trip settings' })).toBeInTheDocument()
  })

  it('FE-MOB-MEHR-011: only Trip settings remains when every section sits in the dock', () => {
    renderSheet({
      TRIP_TABS: TABS.filter(tab => tab.id !== 'dateien' && tab.id !== 'collab') as TripPlanner['TRIP_TABS'],
    })
    expect(screen.queryByText(/files$/)).not.toBeInTheDocument()
    expect(within(screen.getByRole('dialog')).getAllByRole('button')).toHaveLength(1)
  })

  it('FE-MOB-MEHR-012: Trip settings follows the overflow destinations', () => {
    renderSheet()
    const buttons = within(screen.getByRole('dialog')).getAllByRole('button')
    expect(buttons.map(button => button.textContent)).toEqual(['Files', 'Collaboration', 'Trip settings'])
  })

  // Both sides read the same priority list (dockTabs.ts). They used to be two
  // hand-kept copies, and extending only one showed the same section in the dock AND
  // as a tile here.
  describe('the dock overflow', () => {
    /** The sections with the road trip addon on, in the order the planner builds them. */
    const WITH_ROADTRIP = [
      { id: 'plan', label: 'Plan', icon: FolderOpen },
      { id: 'transports', label: 'Transport', icon: FolderOpen },
      { id: 'buchungen', label: 'Bookings', icon: FolderOpen },
      { id: 'roadtrip', label: 'Road trip', icon: FolderOpen },
      { id: 'listen', label: 'Lists', icon: FolderOpen },
      { id: 'finanzplan', label: 'Budget', icon: FolderOpen },
      { id: 'dateien', label: 'Files', icon: FolderOpen },
      { id: 'collab', label: 'Collaboration', icon: Users },
    ]

    it('FE-MOB-MEHR-013: the section the drive pushed out of the dock lands here', () => {
      renderSheet({ TRIP_TABS: WITH_ROADTRIP as TripPlanner['TRIP_TABS'] })

      // Six sections do not fit the dock, so the packing list gives up its seat.
      expect(screen.getByRole('button', { name: 'Lists' })).toBeInTheDocument()
      // The drive itself never overflows: it sits second in the priority list.
      expect(screen.queryByRole('button', { name: 'Road trip' })).not.toBeInTheDocument()
      const buttons = within(screen.getByRole('dialog')).getAllByRole('button')
      expect(buttons.map(button => button.textContent)).toEqual(['Lists', 'Files', 'Collaboration', 'Trip settings'])
    })

    it('FE-MOB-MEHR-014: a dock with room keeps the packing list, addon or no addon', () => {
      renderSheet({
        TRIP_TABS: WITH_ROADTRIP.filter(
          tab => tab.id !== 'finanzplan' && tab.id !== 'dateien' && tab.id !== 'collab',
        ) as TripPlanner['TRIP_TABS'],
      })

      // Five sections still fit beside the More button, so nothing overflows and the
      // sheet is the action rows alone.
      expect(screen.queryByRole('button', { name: 'Lists' })).not.toBeInTheDocument()
      expect(within(screen.getByRole('dialog')).getAllByRole('button')).toHaveLength(1)
    })
  })

  describe('the assistant tile', () => {
    const initial = useAssistantStore.getState()
    afterEach(() => useAssistantStore.setState(initial, true))

    it('FE-MOB-MEHR-015: is not there until the assistant has a connection to use', () => {
      renderSheet()
      expect(screen.queryByRole('button', { name: /Ask TREK/ })).not.toBeInTheDocument()
    })

    it('FE-MOB-MEHR-016: opens the chat in place of the sheet', () => {
      useAssistantStore.setState({ status: { available: true } as AiStatusResponse })
      const { shell } = renderSheet()
      fireEvent.click(screen.getByRole('button', { name: /Ask TREK/ }))
      expect(shell.closeSheet).toHaveBeenCalledTimes(1)
      expect(useAssistantStore.getState().window).toEqual({ open: true, minimized: false })
    })

    it('FE-MOB-MEHR-017: counts the warnings in the plan not seen yet, and opening the chat counts them seen', () => {
      window.localStorage.clear()
      useAssistantStore.setState({ status: { available: true } as AiStatusResponse })
      const places = [
        buildPlace({ id: 70, place_time: '10:00', end_time: '12:00' }),
        buildPlace({ id: 71, place_time: '11:00', end_time: '12:30' }),
      ]
      useTripStore.setState({
        trip: buildTrip({ id: 1, start_date: '2099-06-01', end_date: '2099-06-01' }),
        days: [buildDay({ id: 1, date: '2099-06-01' })],
        places,
        assignments: {
          '1': places.map((place, i) => buildAssignment({ id: 80 + i, place_id: place.id, order_index: i, place })),
        },
        reservations: [],
        dayNotes: {},
      })
      renderSheet()
      expect(screen.getByText('1 thing to check in your plan')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: /Ask TREK/ }))
      expect(screen.queryByText('1 thing to check in your plan')).not.toBeInTheDocument()
    })
  })
})
