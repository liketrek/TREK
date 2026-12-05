import type { CSSProperties, ReactNode } from 'react'
import MDancingTrek, { type TrekScene, type TrekMood } from '../../mobile/components/MDancingTrek'

/**
 * The desktop empty state pairs a TREK mascot with the message and next action.
 *
 * The mascot is monochrome and drives its colours off two mobile tokens
 * (`--m-ink` body / `--m-bg` cutouts) that only exist inside the mobile shell,
 * so we map them onto the desktop palette here. Its `.trek-*` choreography is
 * global CSS, so it animates outside the shell as-is. `surface` is the background
 * the state sits on; the mascot's matte tile takes its tint from it.
 *
 * `layout="row"` puts the mascot beside the title with tight padding, for short
 * content-sized panels (the Atlas glass pill) where the stacked look towers over
 * the sibling states.
 */
export default function EmptyState({
  scene = 'idle',
  mood,
  title,
  size = 104,
  surface = 'var(--bg-card)',
  layout = 'stack',
  compact = false,
  fill = false,
  className = '',
  action,
}: {
  scene?: TrekScene
  mood?: TrekMood
  title: string
  size?: number
  surface?: string
  layout?: 'stack' | 'row'
  /**
   * Quieter type for a state inside a narrow column rather than on a page.
   *
   * The sidebar's empty state sits under its own controls, so a line at the page size
   * competes with them for the eye; at the caption tier it reads as what it is, a note
   * about why the list below is blank.
   */
  compact?: boolean
  /**
   * Fill the parent and sit in the middle of it.
   *
   * The stack already centres what it contains, but with no height of its own
   * `justify-center` has nothing to centre inside, so the state lands under
   * whatever sits above it. A state that stands for a whole empty column wants
   * the middle of that column; one that sits inline in a page does not, which is
   * why this is a choice rather than the default. The parent has to be the one
   * with the height, which every scroll container here already is.
   *
   * Optically centred rather than geometrically: the extra room goes underneath,
   * which lands the mascot slightly above the middle. In a column you can scroll,
   * dead centre reads as "fell to the bottom" the moment the list is short.
   */
  fill?: boolean
  className?: string
  /** Optional call to action under the title, for states that have an obvious next step. */
  action?: ReactNode
}) {
  const row = layout === 'row'
  const layoutClasses = row
    ? 'flex flex-row items-center justify-center gap-3 px-4 py-3'
    : `flex flex-col items-center justify-center gap-3 px-4 text-center ${fill ? 'min-h-full pt-5 pb-9' : 'py-9'}`
  return (
    <div
      className={`${layoutClasses} ${className}`}
      style={{
        '--m-ink': 'var(--text-primary)',
        '--m-bg': `color-mix(in srgb, ${surface} 95%, var(--text-primary))`,
        '--empty-mascot-size': `${size}px`,
      } as CSSProperties}
    >
      <div
        className="relative max-w-full shrink-0 overflow-hidden rounded-[28px] border border-edge-faint bg-[color:var(--m-bg)]"
        style={{ width: row ? 'calc(var(--empty-mascot-size) * 1.2)' : 'calc(var(--empty-mascot-size) * 1.45)', height: 'calc(var(--empty-mascot-size) * 1.3)' }}
      >
        <div className="absolute inset-0 flex items-center justify-center">
          <MDancingTrek scene={scene} mood={mood} size={size} className="max-w-none shrink-0" />
        </div>
      </div>
      <div className={`flex min-w-0 max-w-[28rem] flex-col gap-2 ${row ? 'items-start' : 'items-center'}`}>
        <p className={compact ? 'm-0 text-caption text-content-muted' : 'm-0 text-body font-semibold text-content'}>{title}</p>
        {action}
      </div>
    </div>
  )
}
