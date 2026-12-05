import { useRef, useState } from 'react'
import { FileDown, Upload } from 'lucide-react'
import MSheet from '../../../components/MSheet'
import {
  FIELD_AREA_CLS, FormSheetBody, FormSheetDisclosure, FormSheetFooter, FormSheetHeader, FormSheetSection, SELECT_FIELD_CLS,
} from '../sheets/PlSheetChrome'
import { usePackingImport } from '../../../../components/Packing/usePackingImport'
import { PACKING_IMPORT_ACCEPT } from '../../../../components/Packing/packingListPanel.constants'
import type { TripPlanner } from '../MTripShell'

export interface MPackingImportSheetProps {
  planner: TripPlanner
  open: boolean
  onClose: () => void
}

/**
 * Bulk packing import (spec 03 §4.2 action-menu "Import"): one item per line,
 * `Category, Name, Weight(g), Bag, checked`, run by the same `usePackingImport`
 * as the desktop bulk-import dialog, which appends the result straight into the
 * trip store so both surfaces stay consistent.
 */
export default function MPackingImportSheet({ planner, open, onClose }: MPackingImportSheetProps) {
  const { t, toast, tripId } = planner
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const { text, setText, parsed, importing, readFile: handleFile, runImport: handleImport } =
    usePackingImport({ tripId, t, toast, onImported: onClose, oneAtATime: true })
  const close = () => {
    if (importing) return
    onClose()
  }

  return (
    <MSheet open={open} onClose={close} form ariaLabel={t('packing.importTitle')}>
      <FormSheetHeader icon={FileDown} title={t('packing.importTitle')} onClose={close} closeLabel={t('common.close')} />
      <FormSheetBody className="space-y-4">
        <FormSheetSection>
          <input ref={fileInputRef} type="file" accept={PACKING_IMPORT_ACCEPT} onChange={handleFile} className="hidden" />
          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className={`${SELECT_FIELD_CLS} gap-2 text-start disabled:opacity-40`}
          >
            <Upload size={16} className="flex-none text-m-muted" aria-hidden />
            {t('packing.importCsv')}
          </button>
        </FormSheetSection>
        <FormSheetSection title={t('packing.printItems')}>
          <textarea
            value={text}
            onChange={e => setText(e.target.value)}
            rows={5}
            aria-label={t('packing.printItems')}
            placeholder={t('packing.importPlaceholder')}
            className={`${FIELD_AREA_CLS} block`}
            disabled={importing}
          />
          {parsed.length === 0 && text.trim() !== '' && (
            <p className="mt-2 text-caption text-m-muted" role="status">{t('packing.importEmpty')}</p>
          )}
        </FormSheetSection>
        <FormSheetDisclosure label={t('nav.help')} open={helpOpen} onOpenChange={setHelpOpen}>
          <div className="space-y-2 text-control leading-snug text-m-muted">
            <p>{t('packing.importHint')}</p>
            <p>{t('packing.importHintMarkdown')}</p>
          </div>
        </FormSheetDisclosure>
      </FormSheetBody>

      <FormSheetFooter
        onCancel={close}
        cancelLabel={t('common.cancel')}
        cancelDisabled={importing}
        onSubmit={handleImport}
        submitLabel={parsed.length > 0 ? t('packing.importAction', { count: parsed.length }) : t('packing.import')}
        submitDisabled={parsed.length === 0 || importing}
      />
    </MSheet>
  )
}
