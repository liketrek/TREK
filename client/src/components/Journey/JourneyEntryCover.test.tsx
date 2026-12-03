// FE-JRN-COVER-001 to FE-JRN-COVER-011

import { describe, it, expect, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { render, screen } from '../../../tests/helpers/render'
import JourneyEntryCover, { type CoverEntry } from './JourneyEntryCover'

function buildEntry(overrides: Partial<CoverEntry> = {}): CoverEntry {
  return {
    id: 10,
    type: 'entry',
    title: 'Mercado da Ribeira',
    entry_date: '2026-03-15',
    location_name: 'Lisbon, Portugal',
    country_code: 'PT',
    photos: [{ photo_id: 7 }],
    ...overrides,
  }
}

describe('JourneyEntryCover', () => {
  it('FE-JRN-COVER-001: the photo fills the card, with the name and place on it', () => {
    // Queried by tag: the photo is decoration behind the words, so it carries an
    // empty alt and no img role.
    const { container } = render(<JourneyEntryCover entry={buildEntry()} dayColor="#6366f1" isActive={false} onClick={() => {}} />)

    expect(container.querySelector('img')).toHaveAttribute('src', '/api/photos/7/preview')
    expect(screen.getByText('Mercado da Ribeira')).toBeInTheDocument()
    expect(screen.getByText('Lisbon, Portugal')).toBeInTheDocument()
  })

  it('FE-JRN-COVER-002: an entry with no photo still reads as a card', () => {
    // The day colour carries it, so the carousel does not go blank where somebody
    // wrote something down without taking a picture.
    const { container } = render(<JourneyEntryCover entry={buildEntry({ photos: [] })} dayColor="#6366f1" isActive={false} onClick={() => {}} />)

    // The country's flag is an <img> of its own, so the photo is queried by source.
    expect(container.querySelector('img[src*="/api/photos/"]')).toBeNull()
    expect(screen.getByText('Mercado da Ribeira')).toBeInTheDocument()
  })

  it('FE-JRN-COVER-003: the country rides in the corner, and only with a country', () => {
    const { rerender } = render(
      <JourneyEntryCover entry={buildEntry()} dayColor="#6366f1" isActive={false} onClick={() => {}} />,
    )
    expect(screen.getByAltText('PT')).toBeInTheDocument()

    rerender(
      <JourneyEntryCover entry={buildEntry({ country_code: null })} dayColor="#6366f1" isActive={false} onClick={() => {}} />,
    )
    expect(screen.queryByAltText('PT')).toBeNull()
  })

  it('FE-JRN-COVER-004: a suggestion says so, so it is not mistaken for somewhere you have been', () => {
    render(
      <JourneyEntryCover
        entry={buildEntry({ type: 'skeleton', title: null })}
        dayColor="#6366f1"
        isActive={false}
        onClick={() => {}}
      />,
    )

    // The corner mark says it to a screen reader; the title says it in words,
    // since a suggestion pulled from a trip place is the one card with no story.
    expect(screen.getByLabelText('Suggestion')).toBeInTheDocument()
    expect(screen.getByText('Suggestion')).toBeInTheDocument()
  })

  it('FE-JRN-COVER-005: mood and weather appear only while the journey keeps those fields', () => {
    const entry = buildEntry({ mood: 'good', weather: 'sunny' })
    const { container, rerender } = render(
      <JourneyEntryCover entry={entry} dayColor="#6366f1" isActive={false} onClick={() => {}} />,
    )
    const withBoth = container.querySelectorAll('svg').length

    rerender(
      <JourneyEntryCover entry={entry} dayColor="#6366f1" isActive={false} onClick={() => {}} showMood={false} showWeather={false} />,
    )
    expect(container.querySelectorAll('svg').length).toBe(withBoth - 2)
  })

  it('FE-JRN-COVER-006: the active card is the larger one', () => {
    const { container, rerender } = render(
      <JourneyEntryCover entry={buildEntry()} dayColor="#6366f1" isActive={false} onClick={() => {}} />,
    )
    expect(container.querySelector('button')!.className).toContain('scale-100')

    rerender(<JourneyEntryCover entry={buildEntry()} dayColor="#6366f1" isActive onClick={() => {}} />)
    // Drawn larger, not laid out larger: the box stays, so nothing beside it moves.
    expect(container.querySelector('button')?.className).toContain('scale-[1.18]')
    expect(container.querySelector('button')?.className).toContain('w-[136px]')
  })

  it('FE-JRN-COVER-007: a shared journey serves its photos through the share token', () => {
    const { container } = render(
      <JourneyEntryCover
        entry={buildEntry()}
        dayColor="#6366f1"
        isActive={false}
        onClick={() => {}}
        photoUrlFor={id => `/api/public/journey/tok/photos/${id}/original`}
      />,
    )

    expect(container.querySelector('img')).toHaveAttribute('src', '/api/public/journey/tok/photos/7/original')
  })

  it('FE-JRN-COVER-008: tapping it opens the entry', async () => {
    const onClick = vi.fn()
    render(<JourneyEntryCover entry={buildEntry()} dayColor="#6366f1" isActive onClick={onClick} />)

    await userEvent.click(screen.getByRole('button'))

    expect(onClick).toHaveBeenCalledOnce()
  })

  it('FE-JRN-COVER-009: a clip without a poster falls back to the ground, marked as a clip (#2341)', () => {
    // Its thumbnail route 404s on purpose, so an <img> would have been a broken face
    // across the whole card.
    const entry = buildEntry({ photos: [{ photo_id: 7, media_type: 'video', provider: 'local', thumbnail_path: null }] })
    const { container } = render(<JourneyEntryCover entry={entry} dayColor="#6366f1" isActive={false} onClick={() => {}} />)

    expect(container.querySelector('img[src*="/api/photos/"]')).toBeNull()
    expect(container.querySelector('svg.lucide-play')).toBeInTheDocument()
    expect(container.querySelector('svg.lucide-map-pin')).toBeNull()
  })

  it('FE-JRN-COVER-010: a clip with its poster fills the card like any photo', () => {
    const entry = buildEntry({ photos: [{ photo_id: 7, media_type: 'video', provider: 'local', thumbnail_path: 'journey/poster.jpg' }] })
    const { container } = render(<JourneyEntryCover entry={entry} dayColor="#6366f1" isActive={false} onClick={() => {}} />)

    expect(container.querySelector('img')).toHaveAttribute('src', '/api/photos/7/preview')
    expect(container.querySelector('svg.lucide-play')).toBeNull()
  })

  it('FE-JRN-COVER-011: the phone shows a neutral surface for suggestions without photos', () => {
    const entry = buildEntry({ photos: [], type: 'skeleton' })
    const phone = render(<JourneyEntryCover entry={entry} dayColor="#6366f1" isActive={false} onClick={() => {}} tone="mobile" />)
    const phoneCard = phone.getByRole('button')
    expect(phoneCard.style.backgroundImage).toBe('')
    expect(phoneCard).toHaveClass('bg-m-sheetop', 'text-m-ink')
    expect(phone.container.querySelector('svg.lucide-map-pin')).not.toBeInTheDocument()
    phone.unmount()

    // The desktop and shared timelines keep their faint wash and the day-coloured pin.
    const desk = render(<JourneyEntryCover entry={entry} dayColor="#6366f1" isActive={false} onClick={() => {}} />)
    const deskCard = desk.getByRole('button')
    // 2e, the faint one
    expect(deskCard.style.backgroundImage).toMatch(/rgba\(99, 102, 241, 0\.18/)
    expect(deskCard.className).toContain('opacity-90')
    const pin = desk.container.querySelector('svg.lucide-map-pin') as SVGElement
    expect(pin.getAttribute('class')).not.toContain('-mt-6')
    expect(pin.style.color).not.toBe('')
  })

  it('fills a mobile card with its photo and draws the text in white', () => {
    const { container } = render(<JourneyEntryCover entry={buildEntry()} dayColor="#6366f1" isActive onClick={() => {}} tone="mobile" />)

    expect(container.querySelector('button')).toHaveClass('text-[color:var(--m-viewer-ink)]')
    expect(container.querySelector('img[src*="/api/photos/"]')).toHaveClass('absolute', 'inset-0', 'size-full', 'object-cover')
    expect(container.querySelector('.bg-gradient-to-t')).toBeInTheDocument()
  })
})
