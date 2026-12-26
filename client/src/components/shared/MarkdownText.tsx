import Markdown from 'react-markdown'
import type { Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkBreaks from 'remark-breaks'
import { markdownLinkComponents } from './markdownLink'
import { isolatedTextBlocks } from './markdownSanitize'

/**
 * A clamped caption lives inside a tappable row, so an anchor there would eat
 * the tap that opens the row. The link text stays, the anchor goes. A line break
 * becomes a space: on one line it would hide the rest without an ellipsis.
 */
const clampedComponents: Components = {
  a: ({ children }) => <>{children}</>,
  br: () => <> </>,
}

const fullComponents: Components = { ...isolatedTextBlocks, ...markdownLinkComponents }

/**
 * A description or note, rendered (#2337). The field is Markdown wherever it is
 * written — the editors ship a formatting bar — so printing it raw anywhere
 * shows `# headings` and `**asterisks**` to the reader.
 *
 * `clamp` is the list-row variant: one line high, matching what the desktop
 * sidebar rows do with the same field. Its blocks run inline, as the ellipsis
 * only covers text directly in the clamped box. The height cap is inline because the row
 * itself sets a font size, and a Tailwind `leading-*` would race with it.
 * The clamped line takes its direction from its own text (dir="auto" on the
 * row, which a <bdi> inside would hide from it), so a Latin address in an Arabic
 * row loses its end at the cut, not its beginning.
 */
export default function MarkdownText({ children, className = '', clamp = false }: {
  children: string
  className?: string
  clamp?: boolean
}) {
  return (
    <div
      dir={clamp ? 'auto' : undefined}
      className={`collab-note-md ${clamp ? 'truncate [&>*]:inline ' : ''}${className}`}
      style={clamp ? { maxHeight: '1.2em', lineHeight: 1.2 } : undefined}
    >
      <Markdown
        remarkPlugins={[remarkGfm, remarkBreaks]}
        components={clamp ? clampedComponents : fullComponents}
      >
        {children}
      </Markdown>
    </div>
  )
}
