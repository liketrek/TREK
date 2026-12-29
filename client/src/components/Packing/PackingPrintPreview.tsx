import { useId, useRef } from 'react'
import { Printer } from 'lucide-react'
import { DialogButton, DialogFooter, DialogHeader, DialogShell, DialogTile, FooterSpacer, NEUTRAL_TINT } from '../shared/DialogShell'
import { useTranslation } from '../../i18n'
import { printFrame } from '../../native/printing'

interface PackingPrintPreviewProps {
  /** The page to print; the preview is closed while this is null. */
  html: string | null
  title: string
  onClose: () => void
}

/**
 * The printable packing list, shown before it goes to the printer (#1420).
 *
 * Printed from its own frame, so the page that reaches the printer is the list and
 * nothing of the planner around it, and "Save as PDF" in the browser's print dialog
 * is the PDF export. No script runs inside the frame; printing is started from here.
 */
export default function PackingPrintPreview({ html, title, onClose }: PackingPrintPreviewProps) {
  const { t } = useTranslation()
  const labelId = useId()
  const frameRef = useRef<HTMLIFrameElement>(null)
  return (
    <DialogShell
      open={html != null}
      onClose={onClose}
      labelledBy={labelId}
      width="wide"
      header={(
        <DialogHeader
          tile={<DialogTile><Printer size={20} className="text-content-muted" /></DialogTile>}
          tint={NEUTRAL_TINT}
          labelId={labelId}
          onClose={onClose}
          title={title}
        />
      )}
      footer={(
        <DialogFooter>
          <FooterSpacer />
          <DialogButton onClick={onClose}>{t('common.close')}</DialogButton>
          <DialogButton
            variant="primary"
            onClick={() => { if (frameRef.current) printFrame(frameRef.current, t) }}
            icon={<Printer size={15} strokeWidth={2.2} />}
          >
            {t('packing.exportPrint')}
          </DialogButton>
        </DialogFooter>
      )}
    >
      {html != null && (
        <iframe
          ref={frameRef}
          title={title}
          srcDoc={html}
          sandbox="allow-same-origin allow-modals"
          className="block h-[62vh] w-full rounded-lg border border-edge"
        />
      )}
    </DialogShell>
  )
}
