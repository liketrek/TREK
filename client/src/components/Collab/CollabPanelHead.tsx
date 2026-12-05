import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { NEUTRAL_TINT, fs } from '../shared/DialogShell'

/** A panel's add action: a soft card pill on the head band. */
const HEAD_CONTROL = 'inline-flex h-7 flex-none items-center justify-center rounded-full bg-surface-card text-content-muted shadow-sm hover:text-content'
export const HEAD_ACTION = `${HEAD_CONTROL} gap-1 whitespace-nowrap px-2.5 font-semibold`
export const HEAD_ICON_ACTION = `${HEAD_CONTROL} w-7`

/**
 * The head band every Collab panel opens with, the same one the cards of the
 * other trip tabs carry: its icon, name and how many there
 * are, and its actions on the right.
 */
export default function CollabPanelHead({ icon: Icon, title, count, actions }: {
  icon: LucideIcon
  title: string
  count?: number
  actions?: ReactNode
}) {
  return (
    <div className="flex min-h-[50px] flex-none items-center gap-2 border-b border-edge-faint px-4 py-2" style={{ background: NEUTRAL_TINT }}>
      <span className="grid size-8 flex-none place-items-center rounded-[10px] bg-surface-input text-content-muted">
        <Icon size={16} strokeWidth={1.9} aria-hidden />
      </span>
      <h3 className="m-0 font-semibold text-content" style={fs(14, 'body')}>{title}</h3>
      {count != null && count > 0 && (
        <span className="rounded-full bg-surface-card px-2 py-[2px] font-geist font-bold text-content-muted" style={fs(10)}>{count}</span>
      )}
      {actions && <div className="ms-auto flex items-center gap-1.5" style={fs(11.5)}>{actions}</div>}
    </div>
  )
}
