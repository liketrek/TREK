import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MFilesTab from '../../../../src/mobile/screens/trip/tabs/MFilesTab'
import { useAuthStore } from '../../../../src/store/authStore'
import { filesApi } from '../../../../src/api/client'
import { openFile } from '../../../../src/utils/fileDownload'
import type { MTripShellApi, TripPlanner } from '../../../../src/mobile/screens/trip/MTripShell'
import type { Place, TripFile } from '../../../../src/types'
import { buildPlanner, buildShell, buildTripActions } from '../../../helpers/mobileTrip'
import { setSizeClass } from '../../../helpers/sizeClass'
import { fileRepo } from '../../../../src/repo/fileRepo'
import { act, fireEvent, render, screen, waitFor, within } from '../../../helpers/render'

// FE-MOB-FTAB-001 to FE-MOB-FTAB-028

vi.mock('../../../../src/utils/fileDownload', () => ({
  downloadFile: vi.fn(async () => undefined),
  openFile: vi.fn(async () => undefined),
}))

// The four overlays are covered by their own suites — stubbed here so this one
// asserts the tab's own wiring.
vi.mock('../../../../src/mobile/screens/trip/tabs/MFileMenuSheet', () => ({
  default: ({ file, onClose, onOpenLinks }: {
    file: TripFile | null
    onClose: () => void
    onOpenLinks: (f: TripFile) => void
  }) => file ? (
    <div data-testid="menu-sheet" data-file={String(file.id)}>
      <button type="button" onClick={onClose}>menu-close</button>
      <button type="button" onClick={() => onOpenLinks(file)}>menu-links</button>
    </div>
  ) : null,
}))
vi.mock('../../../../src/mobile/screens/trip/tabs/MFileLinkSheet', () => ({
  default: ({ file, onClose }: { file: TripFile | null; onClose: () => void }) => file ? (
    <div data-testid="link-sheet" data-file={String(file.id)}>
      <button type="button" onClick={onClose}>link-close</button>
    </div>
  ) : null,
}))
vi.mock('../../../../src/mobile/screens/trip/tabs/MFileTrashSheet', () => ({
  default: ({ open, onClose }: { open: boolean; onClose: () => void }) => open ? (
    <div data-testid="trash-sheet">
      <button type="button" onClick={onClose}>trash-close</button>
    </div>
  ) : null,
}))
vi.mock('../../../../src/mobile/screens/trip/tabs/MFileLightbox', () => ({
  default: ({ files, index, onIndexChange, onClose }: {
    files: TripFile[]
    index: number
    onIndexChange: (i: number) => void
    onClose: () => void
  }) => (
    <div data-testid="lightbox" data-index={String(index)} data-count={String(files.length)}>
      <span>{files[index]?.original_name}</span>
      <button type="button" onClick={() => onIndexChange(index + 1)}>lb-next</button>
      <button type="button" onClick={onClose}>lb-close</button>
    </div>
  ),
}))

const PLACES = [{ id: 11, name: 'Fushimi Inari' }] as unknown as Place[]

function tripFile(overrides: Partial<TripFile>): TripFile {
  return {
    trip_id: 1, filename: 'f', original_name: 'f', mime_type: 'application/octet-stream',
    url: '/api/trips/1/files/0/download', created_at: '2026-05-01T12:00:00.000Z',
    ...overrides,
  } as unknown as TripFile
}

const GUIDE = tripFile({
  id: 1, filename: 'guide.pdf', original_name: 'guide.pdf', mime_type: 'application/pdf',
  file_size: 2048, uploaded_by_name: 'ada', place_id: 11, url: '/api/trips/1/files/1/download',
})
const BEACH = tripFile({
  id: 2, filename: 'beach.jpg', original_name: 'beach.jpg', mime_type: 'image/jpeg',
  starred: 1, url: '/api/trips/1/files/2/download',
})
const NOTES = tripFile({ id: 3, filename: 'notes.txt', original_name: 'notes.txt', mime_type: 'text/plain' })
const PASS = tripFile({ id: 4, filename: 'board.pkpass', original_name: 'board.pkpass', mime_type: '' })
const IDEA = tripFile({
  id: 5, filename: 'idea.png', original_name: 'idea.png', mime_type: 'image/png', note_id: 9,
})

const FILES = [GUIDE, BEACH, NOTES, PASS, IDEA]
const NAME_RE = /^(guide\.pdf|beach\.jpg|notes\.txt|board\.pkpass|idea\.png)$/

function renderTab(plannerOverrides: Partial<TripPlanner> = {}, shellOverrides: Partial<MTripShellApi> = {}) {
  const planner = buildPlanner({ files: FILES, places: PLACES, ...plannerOverrides } as unknown as Partial<TripPlanner>)
  const shell = buildShell(shellOverrides)
  const view = render(<MFilesTab planner={planner} shell={shell} />)
  const rerenderWith = (nextShell: Partial<MTripShellApi>) =>
    view.rerender(<MFilesTab planner={planner} shell={buildShell({ ...shellOverrides, ...nextShell })} />)
  return { ...view, planner, shell, rerenderWith }
}

function openFilters() {
  const open = screen.queryByRole('dialog', { name: 'places.filters' })
  if (open) return within(open)
  fireEvent.click(screen.getByRole('button', { name: /^places\.filters/ }))
  return within(screen.getByRole('dialog', { name: 'places.filters' }))
}

function chooseFilter(labelKey: string) {
  fireEvent.click(openFilters().getByRole('button', { name: new RegExp(`^${labelKey} `) }))
}

function rowNames(): string[] {
  return screen.queryAllByText(NAME_RE).map(n => n.textContent as string)
}

function hiddenInput(container: HTMLElement): HTMLInputElement {
  return container.querySelector('input[type="file"]') as HTMLInputElement
}

function pasteTarget(container: HTMLElement): HTMLElement {
  return container.querySelector('[tabindex="-1"]') as HTMLElement
}

function makeFile(name: string, type: string, size = 10): File {
  const f = new File(['x'], name, { type })
  Object.defineProperty(f, 'size', { value: size })
  return f
}

describe('MFilesTab', () => {
  beforeEach(() => {
    vi.spyOn(filesApi, 'toggleStar').mockResolvedValue({})
    vi.mocked(openFile).mockClear()
    vi.mocked(openFile).mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('FE-MOB-FTAB-001: offers the upload at the empty state, without search or filters', () => {
    const { container } = renderTab({ files: [] } as unknown as Partial<TripPlanner>)
    expect(screen.getByText('mobileTrip.filesEmpty')).toBeInTheDocument()
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'places.filters' })).not.toBeInTheDocument()
    const picker = vi.spyOn(hiddenInput(container), 'click')
    fireEvent.click(screen.getByRole('button', { name: 'common.upload' }))
    expect(picker).toHaveBeenCalledOnce()
  })

  it('FE-MOB-FTAB-002: lists all filter counts in the filter sheet', () => {
    renderTab()
    const filters = openFilters()
    expect(filters.getByRole('button', { name: 'files.filterAll 5' })).toHaveAttribute('aria-pressed', 'true')
    expect(filters.getByRole('button', { name: 'files.filterPdf 1' })).toBeInTheDocument()
    expect(filters.getByRole('button', { name: 'files.filterImages 2' })).toBeInTheDocument()
    expect(filters.getByRole('button', { name: 'files.filterDocs 2' })).toBeInTheDocument()
    expect(filters.getByRole('button', { name: 'files.filterStarred 1' })).toBeInTheDocument()
    expect(filters.getByRole('button', { name: 'files.filterCollab 1' })).toBeInTheDocument()
  })

  it('FE-MOB-FTAB-003: omits the notes filter when no file came from a note', () => {
    renderTab({ files: [GUIDE, BEACH] } as unknown as Partial<TripPlanner>)
    const filters = openFilters()
    expect(filters.queryByText('files.filterCollab')).not.toBeInTheDocument()
    expect(filters.getByText('files.filterAll')).toBeInTheDocument()
  })

  it('FE-MOB-FTAB-004: sorts starred files to the top', () => {
    renderTab()
    expect(rowNames()).toEqual(['beach.jpg', 'guide.pdf', 'notes.txt', 'board.pkpass', 'idea.png'])
  })

  it('FE-MOB-FTAB-005: a filter narrows the list to its bucket', () => {
    renderTab()
    chooseFilter('files.filterDocs')
    expect(rowNames()).toEqual(['notes.txt', 'board.pkpass'])

    chooseFilter('files.filterImages')
    expect(rowNames()).toEqual(['beach.jpg', 'idea.png'])

    chooseFilter('files.filterStarred')
    expect(rowNames()).toEqual(['beach.jpg'])

    chooseFilter('files.filterCollab')
    expect(rowNames()).toEqual(['idea.png'])
  })

  it('FE-MOB-FTAB-006: shows that there are no matches and offers to reset the filter', () => {
    renderTab({ files: [BEACH] } as unknown as Partial<TripPlanner>)
    chooseFilter('files.filterPdf')
    expect(rowNames()).toEqual([])
    expect(screen.getByRole('status')).toHaveTextContent('files.noMatches')
    expect(screen.getByRole('button', { name: 'places.filters, files.filterPdf' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'collections.library.resetFilters' }))
    expect(rowNames()).toEqual(['beach.jpg'])
  })

  it('searches accent-insensitively and combines matching files with the active type', () => {
    const file = { ...GUIDE, description: 'Réservation du train' }
    renderTab({ files: [file, BEACH] } as unknown as Partial<TripPlanner>)
    const search = screen.getByRole('searchbox', { name: 'files.search' })
    fireEvent.change(search, { target: { value: 'reservation' } })
    expect(rowNames()).toEqual(['guide.pdf'])
    fireEvent.change(search, { target: { value: 'Fushimi Inari' } })
    expect(rowNames()).toEqual(['guide.pdf'])
    chooseFilter('files.filterImages')
    expect(rowNames()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'collections.library.resetFilters' }))
    expect(search).toHaveValue('')
    expect(rowNames()).toEqual(['beach.jpg', 'guide.pdf'])
  })

  it('FE-MOB-FTAB-007: a linked row shows its source, and an unlinked row shows its date', () => {
    renderTab()
    expect(screen.queryByText('2.0 KB')).not.toBeInTheDocument()
    expect(screen.getAllByText('May 1').length).toBeGreaterThan(0)
    expect(screen.queryByText('ada')).not.toBeInTheDocument()
    // Each link shows the kind beside the name in the row's metadata.
    const place = screen.getByText('Fushimi Inari')
    expect(place.parentElement?.textContent).toBe('files.sourcePlanFushimi Inari')
    expect(screen.getByText('files.sourceCollab')).toBeInTheDocument()
    expect(place.closest('div')?.textContent).not.toContain('·')
  })

  it('FE-MOB-FTAB-028: filenames keep their own direction', () => {
    renderTab()
    for (const node of screen.queryAllByText(NAME_RE)) expect(node).toHaveAttribute('dir', 'auto')
  })

  it('FE-MOB-FTAB-008: starring calls the api and refreshes the store', async () => {
    const { planner } = renderTab()
    expect(screen.getByRole('button', { name: 'files.unstar' })).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'files.star' })[0])
    await waitFor(() => expect(filesApi.toggleStar).toHaveBeenCalledWith(1, 1))
    await waitFor(() => expect(planner.tripActions.loadFiles).toHaveBeenCalledWith(1))
  })

  it('FE-MOB-FTAB-009: a failing star toggle is reported', async () => {
    vi.mocked(filesApi.toggleStar).mockRejectedValue(new Error('boom'))
    const { planner } = renderTab()
    fireEvent.click(screen.getAllByRole('button', { name: 'files.star' })[0])
    await waitFor(() => expect(planner.toast.error).toHaveBeenCalledWith('files.toast.starError'))
  })

  it('FE-MOB-FTAB-010: opening a media row puts it in the lightbox at its media index', () => {
    renderTab()
    expect(screen.queryByTestId('lightbox')).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('idea.png'))
    const box = screen.getByTestId('lightbox')
    expect(box).toHaveAttribute('data-index', '1')
    expect(box).toHaveAttribute('data-count', '2')

    fireEvent.click(screen.getByText('lb-close'))
    expect(screen.queryByTestId('lightbox')).not.toBeInTheDocument()
  })

  it('FE-MOB-FTAB-011: the lightbox index is clamped to the media it is given', () => {
    renderTab()
    fireEvent.click(screen.getByText('beach.jpg'))
    expect(screen.getByTestId('lightbox')).toHaveAttribute('data-index', '0')
    fireEvent.click(screen.getByText('lb-next'))
    expect(screen.getByTestId('lightbox')).toHaveAttribute('data-index', '1')
    // Past the end the panel clamps instead of unmounting the viewer.
    fireEvent.click(screen.getByText('lb-next'))
    expect(screen.getByTestId('lightbox')).toHaveAttribute('data-index', '1')
  })

  it('keeps the open image visible when a background update changes the file order', () => {
    const { planner, shell, rerender } = renderTab()
    fireEvent.click(screen.getByText('idea.png'))
    const files = [{ ...IDEA, starred: 1 }, ...FILES.filter(file => file.id !== IDEA.id)]
    rerender(<MFilesTab planner={{ ...planner, files }} shell={shell} />)

    const preview = screen.getByTestId('lightbox')
    expect(preview).toHaveAttribute('data-index', '0')
    expect(preview).toHaveTextContent('idea.png')
  })

  it('FE-MOB-FTAB-012: a non-media row opens through the browser-native helper', () => {
    renderTab()
    fireEvent.click(screen.getByText('guide.pdf'))
    expect(openFile).toHaveBeenCalledWith('/api/trips/1/files/1/download', 'guide.pdf')
    expect(screen.queryByTestId('lightbox')).not.toBeInTheDocument()
  })

  it('FE-MOB-FTAB-013: a failing open is reported', async () => {
    vi.mocked(openFile).mockRejectedValue(new Error('offline'))
    const { planner } = renderTab()
    fireEvent.click(screen.getByText('guide.pdf'))
    await waitFor(() => expect(planner.toast.error).toHaveBeenCalledWith('files.openError'))
  })

  it('FE-MOB-FTAB-014: the kebab opens the menu sheet and hands over to the link picker', () => {
    renderTab()
    fireEvent.click(screen.getAllByRole('button', { name: 'files.menu' })[0])
    expect(screen.getByTestId('menu-sheet')).toHaveAttribute('data-file', '2')

    fireEvent.click(screen.getByText('menu-links'))
    expect(screen.queryByTestId('menu-sheet')).not.toBeInTheDocument()
    expect(screen.getByTestId('link-sheet')).toHaveAttribute('data-file', '2')

    fireEvent.click(screen.getByText('link-close'))
    expect(screen.queryByTestId('link-sheet')).not.toBeInTheDocument()
  })

  it('FE-MOB-FTAB-015: closing the menu sheet clears the selection', () => {
    renderTab()
    fireEvent.click(screen.getAllByRole('button', { name: 'files.menu' })[1])
    expect(screen.getByTestId('menu-sheet')).toHaveAttribute('data-file', '1')
    fireEvent.click(screen.getByText('menu-close'))
    expect(screen.queryByTestId('menu-sheet')).not.toBeInTheDocument()
  })

  it('FE-MOB-FTAB-016: the header upload signal opens the file picker', () => {
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {})
    const { rerenderWith } = renderTab()
    expect(click).not.toHaveBeenCalled()
    rerenderWith({ uploadFilesSignal: 1 })
    expect(click).toHaveBeenCalledTimes(1)
    // Re-render without a new signal must not re-open the picker.
    rerenderWith({ uploadFilesSignal: 1 })
    expect(click).toHaveBeenCalledTimes(1)
  })

  it('FE-MOB-FTAB-017: uploads every picked file and reports the count', async () => {
    const { container, planner } = renderTab()
    const input = hiddenInput(container)
    fireEvent.change(input, {
      target: { files: [makeFile('a.pdf', 'application/pdf'), makeFile('b.pdf', 'application/pdf')] },
    })
    await waitFor(() => expect(planner.toast.success).toHaveBeenCalledWith('files.uploaded:2'))
    expect(planner.tripActions.addFile).toHaveBeenCalledTimes(2)
    expect(planner.tripActions.addFile).toHaveBeenCalledWith(1, expect.any(FormData))
    expect(input.value).toBe('')
  })

  it('FE-MOB-FTAB-018: an empty pick does nothing', () => {
    const { container, planner } = renderTab()
    fireEvent.change(hiddenInput(container), { target: { files: [] } })
    expect(planner.tripActions.addFile).not.toHaveBeenCalled()
  })

  it('FE-MOB-FTAB-019: a file over the 50 MB cap is rejected outright', () => {
    const { container, planner } = renderTab()
    fireEvent.change(hiddenInput(container), {
      target: { files: [makeFile('huge.pdf', 'application/pdf', 60 * 1024 * 1024)] },
    })
    expect(planner.toast.error).toHaveBeenCalledWith('files.uploadErrorSize:50')
    expect(planner.tripActions.addFile).not.toHaveBeenCalled()
  })

  it('FE-MOB-FTAB-019b: a raised FILE_UPLOAD_LIMIT_MB lets the same file through (#1364)', async () => {
    useAuthStore.setState({ maxUploadMb: 100 })
    const { container, planner } = renderTab()
    fireEvent.change(hiddenInput(container), {
      target: { files: [makeFile('huge.pdf', 'application/pdf', 60 * 1024 * 1024)] },
    })
    expect(planner.toast.error).not.toHaveBeenCalled()
    await waitFor(() => expect(planner.tripActions.addFile).toHaveBeenCalledTimes(1))
    useAuthStore.setState({ maxUploadMb: 50 })
  })

  it('FE-MOB-FTAB-020: an oversized file in a batch is skipped, the rest still uploads', async () => {
    const { container, planner } = renderTab()
    fireEvent.change(hiddenInput(container), {
      target: {
        files: [
          makeFile('huge.pdf', 'application/pdf', 60 * 1024 * 1024),
          makeFile('small.pdf', 'application/pdf'),
        ],
      },
    })
    expect(planner.toast.error).toHaveBeenCalledWith('files.uploadErrorSize:50')
    await waitFor(() => expect(planner.toast.success).toHaveBeenCalledWith('files.uploaded:1'))
    expect(planner.tripActions.addFile).toHaveBeenCalledTimes(1)
  })

  it('FE-MOB-FTAB-021: a rejected upload falls back to the generic upload error', async () => {
    const tripActions = buildTripActions()
    tripActions.addFile.mockRejectedValue(new Error('server-500'))
    const { container, planner } = renderTab({ tripActions } as unknown as Partial<TripPlanner>)
    fireEvent.change(hiddenInput(container), { target: { files: [makeFile('a.pdf', 'application/pdf')] } })
    await waitFor(() => expect(planner.toast.error).toHaveBeenCalledWith('files.uploadError'))
    expect(planner.toast.success).not.toHaveBeenCalled()
  })

  it('FE-MOB-FTAB-021b: one rejected file does not drop the rest of the batch', async () => {
    const tripActions = buildTripActions()
    tripActions.addFile
      .mockRejectedValueOnce(new Error('server-500'))
      .mockResolvedValueOnce(undefined)
    const { container, planner } = renderTab({ tripActions } as unknown as Partial<TripPlanner>)
    fireEvent.change(hiddenInput(container), {
      target: { files: [makeFile('a.pdf', 'application/pdf'), makeFile('b.pdf', 'application/pdf')] },
    })

    await waitFor(() => expect(planner.toast.success).toHaveBeenCalledWith('files.uploaded:1'))
    expect(planner.tripActions.addFile).toHaveBeenCalledTimes(2)
    expect(planner.toast.error).toHaveBeenCalledWith('files.uploadError')
  })

  it('FE-MOB-FTAB-022: the uploading pill shows while the request is in flight', async () => {
    let release: () => void = () => {}
    const tripActions = buildTripActions()
    tripActions.addFile.mockImplementation(() => new Promise(resolve => { release = () => resolve(undefined) }))
    const { container } = renderTab({ tripActions } as unknown as Partial<TripPlanner>)
    fireEvent.change(hiddenInput(container), { target: { files: [makeFile('a.pdf', 'application/pdf')] } })
    await waitFor(() => expect(screen.getByText('files.uploading')).toBeInTheDocument())

    await act(async () => { release() })
    await waitFor(() => expect(screen.queryByText('files.uploading')).not.toBeInTheDocument())
  })

  it('FE-MOB-FTAB-023: pasted files upload, and nothing happens without the permission', async () => {
    const { container, planner } = renderTab()
    const pasted = makeFile('screenshot.png', 'image/png')
    fireEvent.paste(pasteTarget(container), {
      clipboardData: {
        items: [
          { kind: 'file', getAsFile: () => pasted },
          { kind: 'file', getAsFile: () => null },
          { kind: 'string', getAsFile: () => null },
        ],
      },
    })
    await waitFor(() => expect(planner.tripActions.addFile).toHaveBeenCalledTimes(1))

    const readOnly = renderTab({ canUploadFiles: false } as unknown as Partial<TripPlanner>)
    fireEvent.paste(pasteTarget(readOnly.container), {
      clipboardData: { items: [{ kind: 'file', getAsFile: () => pasted }] },
    })
    expect(readOnly.planner.tripActions.addFile).not.toHaveBeenCalled()
  })

  it('FE-MOB-FTAB-024: a paste that carries no file at all is left to the browser', () => {
    const { container, planner } = renderTab()
    fireEvent.paste(pasteTarget(container), { clipboardData: { items: [{ kind: 'string', getAsFile: () => null }] } })
    expect(planner.tripActions.addFile).not.toHaveBeenCalled()

    // A paste event without clipboardData at all must not throw either.
    fireEvent.paste(pasteTarget(container))
    expect(planner.tripActions.addFile).not.toHaveBeenCalled()
  })

  it('FE-MOB-FTAB-026: a wide window shows the files as tiles, and a tile opens its file', () => {
    setSizeClass('wide')
    vi.spyOn(fileRepo, 'previewUrl').mockResolvedValue('/signed')
    renderTab()
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
    expect(rowNames()).toEqual(['beach.jpg', 'guide.pdf', 'notes.txt', 'board.pkpass', 'idea.png'])
    fireEvent.click(screen.getByText('guide.pdf').closest('button') as HTMLButtonElement)
    expect(openFile).toHaveBeenCalledWith('/api/trips/1/files/1/download', 'guide.pdf')
  })

  it('FE-MOB-FTAB-027: with room for two panes a tap picks the file and the pane beside the tiles previews it', () => {
    setSizeClass('split')
    vi.spyOn(fileRepo, 'previewUrl').mockResolvedValue('/signed')
    renderTab()
    const pane = screen.getByRole('complementary', { name: 'common.preview' })
    // The first file in the grid's order is on show until another is picked.
    expect(within(pane).getByRole('heading', { name: 'beach.jpg' })).toBeInTheDocument()

    fireEvent.click(screen.getAllByText('guide.pdf')[0].closest('button') as HTMLButtonElement)
    expect(within(pane).getByRole('heading', { name: 'guide.pdf' })).toBeInTheDocument()
    expect(openFile).not.toHaveBeenCalled()

    fireEvent.click(within(pane).getByRole('button', { name: /common\.open/ }))
    expect(openFile).toHaveBeenCalledWith('/api/trips/1/files/1/download', 'guide.pdf')
    fireEvent.click(within(pane).getByRole('button', { name: /files\.link/ }))
    expect(screen.getByTestId('link-sheet')).toHaveAttribute('data-file', '1')
  })

  it('keeps focus in the search when the split preview goes away', () => {
    setSizeClass('split')
    vi.spyOn(fileRepo, 'previewUrl').mockResolvedValue('/signed')
    renderTab()
    const search = screen.getByRole('searchbox')
    search.focus()
    fireEvent.change(search, { target: { value: 'missing' } })
    expect(search).toHaveFocus()
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })

  it('FE-MOB-FTAB-025: the header trash signal opens the trash sheet', () => {
    const { rerenderWith } = renderTab()
    expect(screen.queryByTestId('trash-sheet')).not.toBeInTheDocument()
    rerenderWith({ openFilesTrashSignal: 1 })
    expect(screen.getByTestId('trash-sheet')).toBeInTheDocument()
    fireEvent.click(screen.getByText('trash-close'))
    expect(screen.queryByTestId('trash-sheet')).not.toBeInTheDocument()
  })
})
