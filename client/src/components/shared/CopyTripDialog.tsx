import { useId } from 'react'
import { Check, Copy, X } from 'lucide-react'
import { DialogButton, DialogFooter, DialogHeader, DialogShell, DialogTile, FooterSpacer, NEUTRAL_TINT } from './DialogShell'
import { useTranslation } from '../../i18n'
import { CardHead, PANEL } from './dialogParts'

interface CopyTripDialogProps {
  isOpen: boolean
  tripTitle: string
  onClose: () => void
  onConfirm: () => void
}

const WILL_COPY_KEYS = [
  'dashboard.confirm.copy.will1',
  'dashboard.confirm.copy.will2',
  'dashboard.confirm.copy.will3',
  'dashboard.confirm.copy.will4',
  'dashboard.confirm.copy.will5',
  'dashboard.confirm.copy.will6',
]

const WONT_COPY_KEYS = [
  'dashboard.confirm.copy.wont1',
  'dashboard.confirm.copy.wont2',
  'dashboard.confirm.copy.wont3',
  'dashboard.confirm.copy.wont4',
]

export default function CopyTripDialog({ isOpen, tripTitle, onClose, onConfirm }: CopyTripDialogProps) {
  const { t } = useTranslation()

  const labelId = useId()

  return (
    <DialogShell
      open={isOpen}
      onClose={onClose}
      labelledBy={labelId}
      width="narrow"
      header={(
        <DialogHeader
          tile={<DialogTile><Copy size={20} strokeWidth={1.9} className="text-content-muted" /></DialogTile>}
          tint={NEUTRAL_TINT}
          labelId={labelId}
          onClose={onClose}
          title={t('dashboard.confirm.copy.title')}
        />
      )}
      footer={(
        <DialogFooter>
          <FooterSpacer />
          <DialogButton onClick={onClose}>{t('common.cancel')}</DialogButton>
          <DialogButton variant="primary" onClick={() => { onConfirm(); onClose() }}>
            {t('dashboard.confirm.copy.confirm')}
          </DialogButton>
        </DialogFooter>
      )}
    >
      <p dir="auto" className="m-0 break-words text-body font-medium text-content">{tripTitle}</p>
      <div className={PANEL}>
        <CardHead icon={<Check size={16} aria-hidden />} title={t('dashboard.confirm.copy.willCopy')} />
        <ul role="list" className="m-0 flex list-none flex-col gap-1.5 p-0 text-body text-content-secondary">
          {WILL_COPY_KEYS.map(key => <li key={key}>{t(key)}</li>)}
        </ul>
      </div>
      <div className={PANEL}>
        <CardHead icon={<X size={16} aria-hidden />} title={t('dashboard.confirm.copy.wontCopy')} />
        <ul role="list" className="m-0 flex list-none flex-col gap-1.5 p-0 text-body text-content-secondary">
          {WONT_COPY_KEYS.map(key => <li key={key}>{t(key)}</li>)}
        </ul>
      </div>
    </DialogShell>
  )
}
