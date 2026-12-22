// FE-W4GB-001 to FE-W4GB-004
import { describe, it, expect } from 'vitest'
import { fireEvent } from '@testing-library/react'
import { render, screen } from '../../../tests/helpers/render'
import GuestBadge from './GuestBadge'
import { expectInlineStyle } from '../../../tests/helpers/css'

describe('GuestBadge', () => {
  it('FE-W4GB-001: renders the translated guest label with the accountless hint as title', () => {
    render(<GuestBadge />)
    const pill = screen.getByTitle(/without an account/i)

    expect(pill).toHaveTextContent('Guest')
    expect(pill.querySelector('svg')).not.toBeNull()
  })

  it('FE-W4GB-002: sizes the label at 10px by default', () => {
    render(<GuestBadge />)
    expectInlineStyle(screen.getByTitle(/without an account/i), { fontSize: 'calc(10px * var(--fs-scale-caption, 1))' })
  })

  it('FE-W4GB-003: shrinks to 9px in the xs variant', () => {
    render(<GuestBadge size="xs" />)
    expectInlineStyle(screen.getByTitle(/without an account/i), { fontSize: 'calc(9px * var(--fs-scale-caption, 1))' })
  })

  it('FE-W4GB-004: with customTooltip the hint moves from the native title into the app tooltip', async () => {
    render(<GuestBadge customTooltip />)
    expect(screen.queryByTitle(/without an account/i)).toBeNull()

    fireEvent.mouseEnter(screen.getByText('Guest'))
    expect(await screen.findByRole('tooltip')).toHaveTextContent(/without an account/i)
  })
})
