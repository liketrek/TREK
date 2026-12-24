import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import CardFoldButton from './CardFoldButton'
import { CARD_HEAD_BUTTON } from './useCardFold'
import { NEUTRAL_TINT } from './DialogShell'
import { Tooltip } from './Tooltip'
import { centredMapCard } from '../Map/centredMapCard'

export interface DetailShellProps {
  header: ReactNode
  children: ReactNode
  footer?: ReactNode
  onClose: () => void
  closeLabel: string
  leftWidth?: number
  rightWidth?: number
  /** Over the desktop map: keep clear of the base-layer pill in its bottom-left corner. */
  clearMapPill?: boolean
  /** The head band's background; the neutral accent wash when left out. */
  tint?: string
  closeButtonClassName?: string
  testId?: string
  /** Folded to the head band; the body and the footer stay mounted and keep their state. */
  collapsed?: boolean
  /** Absent where the card may not fold: the button goes with it. */
  onToggleCollapsed?: () => void
}

/**
 * The card a selected item opens over the map, in the place inspector's frame:
 * centred between the planner panels, a tinted head band with the close button,
 * a body that scrolls and a footer that stays in reach.
 */
export default function DetailShell({
  header,
  children,
  footer,
  onClose,
  closeLabel,
  leftWidth = 0,
  rightWidth = 0,
  clearMapPill = false,
  tint = NEUTRAL_TINT,
  closeButtonClassName = '',
  testId,
  collapsed = false,
  onToggleCollapsed,
}: DetailShellProps) {
  const mapCard = centredMapCard(leftWidth, rightWidth, { clearPill: clearMapPill })
  return (
    <div
      style={{
        position: 'absolute',
        bottom: 20,
        left: mapCard.centre,
        transform: 'translateX(-50%)',
        width: mapCard.width,
        zIndex: 50,
        fontFamily: 'var(--font-system)',
      }}
    >
      <div className="flex max-h-[60vh] flex-col overflow-hidden rounded-[20px] border border-edge-faint bg-surface-elevated text-content shadow-popover backdrop-blur-[40px] backdrop-saturate-[1.8]">
        <header className={`flex flex-none gap-3.5 px-4 ${collapsed ? 'items-center py-2.5' : 'items-start border-b border-edge-faint pb-3 pt-3.5'}`} style={{ background: tint }}>
          {header}
          {onToggleCollapsed && <CardFoldButton collapsed={collapsed} onToggle={onToggleCollapsed} className={closeButtonClassName} />}
          <Tooltip label={closeLabel}>
            <button type="button" onClick={onClose} aria-label={closeLabel}
              className={`${CARD_HEAD_BUTTON} ${closeButtonClassName}`}>
              <X size={15} strokeWidth={2.2} />
            </button>
          </Tooltip>
        </header>
        <div data-testid={testId} className={`${collapsed ? 'hidden' : 'flex'} min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto overscroll-contain px-4 py-3.5`}>
          {children}
        </div>
        {footer && (
          <footer className={`${collapsed ? 'hidden' : 'flex'} flex-none flex-wrap items-center gap-2 border-t border-edge-faint px-4 py-2.5`}>
            {footer}
          </footer>
        )}
      </div>
    </div>
  )
}
