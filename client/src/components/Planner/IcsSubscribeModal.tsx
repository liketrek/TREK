import { useId, type ReactNode } from 'react'
import { useIcsSubscription } from './useIcsSubscription'
import { RefreshCw, Calendar, Power } from 'lucide-react'
import { SubscribeLinks } from './SubscribeLinks'
import ToggleSwitch from '../Settings/ToggleSwitch'
import { useTranslation } from '../../i18n'
import { DialogButton, DialogFooter, DialogHeader, DialogShell, DialogTile, FooterSpacer, NEUTRAL_TINT, fs } from '../shared/DialogShell'

export interface IcsSubscribeModalProps {
  /** Token endpoint base, e.g. `/api/trips/123/feed` or `/api/feed/user`. */
  endpoint: string
  title: string
  description: string
  onClose: () => void
}

/** The switch for those summaries, above the links it changes, on both shells. */
export function DayEventsSwitch({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  const { t } = useTranslation()
  const hintId = useId()
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="text-body font-medium text-content">{t('dashboard.ics.dayEvents')}</div>
        <p id={hintId} className="m-0 mt-0.5 text-caption leading-normal text-content-faint">
          {t('dashboard.ics.dayEventsHint')}
        </p>
      </div>
      <ToggleSwitch on={on} onToggle={onToggle} label={t('dashboard.ics.dayEvents')} describedBy={hintId} />
    </div>
  )
}

export function IcsSubscribeModal({ endpoint, title, description, onClose }: IcsSubscribeModalProps) {
  const titleId = useId()
  const { loading, busy, feedUrl, httpsUrl, webcalUrl, mutate, dayEvents, toggleDayEvents } = useIcsSubscription(endpoint)
  return (
    <DesktopSubscribeDialog
      titleId={titleId}
      title={title}
      description={description}
      onClose={onClose}
      loading={loading}
      busy={busy}
      feedUrl={feedUrl}
      httpsUrl={httpsUrl}
      webcalUrl={webcalUrl}
      mutate={mutate}
      dayEvents={dayEvents}
      onToggleDayEvents={toggleDayEvents}
    />
  )
}

// A secondary footer button in the danger colour, for the switch that takes the link away.
const TURN_OFF_BTN = 'inline-flex items-center gap-1.5 rounded-[10px] bg-surface-tertiary px-3.5 py-2 font-medium text-danger hover:bg-danger-soft disabled:cursor-default disabled:opacity-50'

function DesktopSubscribeDialog({ titleId, title, description, onClose, loading, busy, feedUrl, httpsUrl, webcalUrl, mutate, dayEvents, onToggleDayEvents }: {
  titleId: string
  title: string
  description: string
  onClose: () => void
  loading: boolean
  busy: boolean
  feedUrl: string | null
  httpsUrl: string
  webcalUrl: string
  mutate: (method: 'POST' | 'PUT' | 'DELETE') => Promise<void>
  dayEvents: boolean
  onToggleDayEvents: () => void
}) {
  const { t } = useTranslation()
  const header = (
    <DialogHeader
      tile={<DialogTile><Calendar size={20} strokeWidth={1.9} className="text-content-muted" /></DialogTile>}
      tint={NEUTRAL_TINT}
      labelId={titleId}
      onClose={onClose}
      title={title}
      sub={description}
      subWraps
    />
  )

  const hint = 'm-0 leading-normal text-content-muted'
  let body: ReactNode
  let footer: ReactNode = null
  if (loading) {
    body = <div className="py-4 text-center text-content-muted" style={fs(12.5, 'body')}>{t('common.loading')}</div>
  } else if (!feedUrl) {
    body = (
      <p className={hint} style={fs(12.5, 'body')}>
        {t('dashboard.ics.enableHint')}
      </p>
    )
    footer = (
      <DialogFooter>
        <FooterSpacer />
        <DialogButton variant="primary" onClick={() => void mutate('POST')} disabled={busy} icon={<Calendar size={14} strokeWidth={2} />}>
          {t('dashboard.ics.enable')}
        </DialogButton>
      </DialogFooter>
    )
  } else {
    body = (
      <>
        <DayEventsSwitch on={dayEvents} onToggle={onToggleDayEvents} />
        <SubscribeLinks httpsUrl={httpsUrl} webcalUrl={webcalUrl} />
        <p className={hint} style={fs(11.5)}>
          {t('dashboard.ics.manageHint')}
        </p>
      </>
    )
    footer = (
      <DialogFooter>
        <DialogButton onClick={() => void mutate('PUT')} disabled={busy} icon={<RefreshCw size={14} strokeWidth={2} className={busy ? 'animate-spin' : ''} />}>
          {t('dashboard.ics.regenerate')}
        </DialogButton>
        <FooterSpacer />
        <button type="button" onClick={() => void mutate('DELETE')} disabled={busy} className={TURN_OFF_BTN} style={fs(13, 'body')}>
          <Power size={14} strokeWidth={2} />
          {t('dashboard.ics.turnOff')}
        </button>
      </DialogFooter>
    )
  }

  return (
    <DialogShell onClose={onClose} labelledBy={titleId} width="narrow" header={header} footer={footer}>
      {body}
    </DialogShell>
  )
}
