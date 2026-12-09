import { Link, List, Grid, MapPin, CalendarRange, Route, MessageCircle, BellPlus, Lock, CalendarClock, Eye, X } from 'lucide-react'
import { useTranslation } from '../../i18n'
import { CustomDatePicker } from '../shared/CustomDateTimePicker'
import { DialogSection, fs } from '../shared/DialogShell'
import { Tooltip } from '../shared/Tooltip'
import ToggleSwitch from '../Settings/ToggleSwitch'
import {
  SHARE_MAP_EXTRAS, useJourneyShareLink, type JourneyShareLink, type JourneyShareMapExtra, type JourneyShareInteraction,
} from './useJourneyShareLink'
import { useJourneyShareAccess } from './useJourneyShareAccess'
import JourneySharePasswordDialog from './JourneySharePasswordDialog'

type ShareAccess = ReturnType<typeof useJourneyShareAccess>

const READER_SWITCHES: { key: JourneyShareInteraction; icon: typeof MessageCircle; labelKey: string; hintKey: string }[] = [
  { key: 'allow_comments', icon: MessageCircle, labelKey: 'journey.share.allowComments', hintKey: 'journey.share.allowCommentsHint' },
  { key: 'allow_subscriptions', icon: BellPlus, labelKey: 'journey.share.allowFollowers', hintKey: 'journey.share.allowFollowersHint' },
]

/** The addresses following the link, folded into two counts until the owner opens them. */
function ShareFollowers({ access }: { access: ShareAccess }) {
  const { t } = useTranslation()
  const { followers } = access
  if (followers.status !== 'ready' || (followers.count === 0 && followers.pending === 0)) return null
  return (
    <div className="ms-5 border-s border-edge ps-3">
      <button
        type="button"
        aria-expanded={access.followersOpen}
        onClick={() => access.setFollowersOpen(!access.followersOpen)}
        className="flex flex-wrap items-center gap-1.5 py-1 text-caption text-content-muted hover:text-content"
      >
        <span className="rounded-full bg-surface-secondary px-2 py-0.5 font-semibold">{t('journey.share.followers', { count: followers.count })}</span>
        {followers.pending > 0 && (
          <span className="rounded-full bg-surface-secondary px-2 py-0.5 text-content-faint">{t('journey.share.followersPending', { count: followers.pending })}</span>
        )}
      </button>
      {access.followersOpen && (
        <ul className="mt-1 flex flex-col">
          {followers.subscribers.map(sub => (
            <li key={sub.id} className="group flex items-center gap-2 py-1">
              <span className={`min-w-0 flex-1 truncate text-caption ${sub.confirmed ? 'text-content' : 'text-content-faint'}`}>{sub.email}</span>
              <Tooltip label={t('journey.share.removeFollower')} placement="top">
                <button
                  type="button"
                  aria-label={t('journey.share.removeFollower')}
                  onClick={() => void access.removeFollower(sub.id)}
                  className="flex h-6 w-6 flex-none items-center justify-center rounded-full text-content-faint opacity-40 transition-opacity hover:bg-danger-soft hover:text-danger group-hover:opacity-100"
                >
                  <X size={12} />
                </button>
              </Tooltip>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** One grouped list of rows, each row a setting: the share options read like the app settings. */
const LIST = 'flex flex-col divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-surface-card'

function ShareSwitchRow({ icon: Icon, label, hint, on, disabledReason, toggle, nested = false }: {
  icon: typeof MessageCircle
  label: string
  hint?: string
  on: boolean
  disabledReason: string
  toggle: () => void
  nested?: boolean
}) {
  return (
    <Tooltip label={disabledReason} placement="top">
      <div className={`flex items-center gap-2.5 px-3 py-2.5 ${nested ? 'ps-8' : ''} ${disabledReason ? 'opacity-50' : ''}`}>
        <Icon size={14} className="flex-none text-content-muted" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-medium text-content" style={fs(12.5, 'body')}>{label}</span>
          {hint && <span className="text-content-faint" style={fs(11)}>{hint}</span>}
        </span>
        <ToggleSwitch on={on} onToggle={toggle} label={label} disabled={!!disabledReason} />
      </div>
    </Tooltip>
  )
}

/** What readers of the link may do besides reading (#1702, #1669): each off until switched on. */
function ShareReaders({ link, access, onToggle }: { link: JourneyShareLink; access: ShareAccess; onToggle: (key: JourneyShareInteraction) => void }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-1.5">
      <div className={LIST}>
      {READER_SWITCHES.map(({ key, icon: Icon, labelKey, hintKey }) => {
        // Comments sit under the entries, so they need the timeline shared.
        const blocked = key === 'allow_comments' && !link.share_timeline
        const on = !blocked && !!link[key]
        return (
          <ShareSwitchRow
            key={key}
            icon={Icon}
            label={t(labelKey)}
            hint={t(hintKey)}
            on={on}
            disabledReason={blocked ? t('journey.share.needsTimeline') : ''}
            toggle={() => onToggle(key)}
          />
        )
      })}
      </div>
      {link.allow_subscriptions && <ShareFollowers access={access} />}
    </div>
  )
}

/** Who may open the link and until when (#2553): a password and an end date, both optional. */
function ShareAccessCard({ access }: { access: ShareAccess }) {
  const { t } = useTranslation()
  return (
    <div className={LIST}>
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <Lock size={14} className="flex-none text-content-muted" />
        <span className="flex-1 font-medium text-content" style={fs(12.5, 'body')}>{t('common.password')}</span>
        {access.hasPassword && (
          <button type="button" onClick={() => void access.removePassword()} className="rounded-full px-2.5 py-1 text-caption font-semibold text-danger hover:bg-danger-soft">
            {t('common.remove')}
          </button>
        )}
        <button type="button" onClick={() => access.setPasswordOpen(true)} className="rounded-full bg-surface-secondary px-2.5 py-1 text-caption font-semibold text-content hover:bg-surface-tertiary">
          {access.hasPassword ? t('common.change') : t('journey.share.passwordSet')}
        </button>
      </div>
      <div className="flex items-center gap-2.5 px-3 py-2">
        <CalendarClock size={14} className="flex-none text-content-muted" />
        <span className="flex-1 font-medium text-content" style={fs(12.5, 'body')}>{t('journey.share.expires')}</span>
        <div className="w-[160px] flex-none">
          <CustomDatePicker
            value={access.expiry}
            onChange={access.setExpiry}
            min={access.minExpiry}
            placeholder={t('journey.share.expiresNever')}
            ariaLabel={t('journey.share.expires')}
            clearLabel={t('journey.share.expiresNever')}
          />
        </div>
      </div>
      {access.passwordOpen && <JourneySharePasswordDialog onSave={access.savePassword} onClose={() => access.setPasswordOpen(false)} />}
    </div>
  )
}

const EXTRA_ICONS = { share_plan: CalendarRange, share_recordings: Route } as const

/**
 * What the shared map shows besides the entries (JRN-04): the trips' plan and
 * the recorded days, each off until the owner switches it on, nested under the
 * map and dimmed with the reason while the map is not shared.
 */
function ShareMapExtras({ link, onToggle }: { link: JourneyShareLink; onToggle: (key: JourneyShareMapExtra) => void }) {
  const { t } = useTranslation()
  const mapShared = !!link.share_map
  return (
    <>
      {SHARE_MAP_EXTRAS.map(({ key, labelKey, hintKey }) => {
        const Icon = EXTRA_ICONS[key]
        const on = mapShared && !!link[key]
        return (
          <ShareSwitchRow
            key={key}
            icon={Icon}
            label={t(labelKey)}
            hint={t(hintKey)}
            on={on}
            disabledReason={mapShared ? '' : t('journey.share.needsMap')}
            toggle={() => onToggle(key)}
            nested
          />
        )
      })}
    </>
  )
}

export default function JourneyShareSection({ journeyId }: { journeyId: number }) {
  const { t } = useTranslation()
  const { link, loading, manageable, copied, shareUrl, createLink, togglePerm, deleteLink, copyLink, setProtection } = useJourneyShareLink(journeyId)
  const access = useJourneyShareAccess(journeyId, link, setProtection)

  if (loading || !manageable) return null

  return (
    <DialogSection icon={Link} label={t('journey.share.publicShare')}>
      {!link ? (
        <button type="button"
          onClick={createLink}
          className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-dashed border-edge text-body font-medium text-content-muted hover:border-content-faint hover:text-content transition-colors"
        >
          <Link size={14} /> {t('journey.share.createLink')}
        </button>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5 rounded-xl border border-edge bg-surface-card p-1.5 ps-3">
              <span className="min-w-0 flex-1 truncate text-caption text-content-muted">{shareUrl}</span>
              <button type="button"
                onClick={copyLink}
                className="flex-shrink-0 px-3 py-1.5 rounded-full bg-accent text-accent-text text-caption font-semibold hover:bg-accent-hover transition-colors"
              >
                {copied ? t('journey.share.copied') : t('journey.share.copy')}
              </button>
              <button type="button"
                onClick={deleteLink}
                className="flex-shrink-0 px-2.5 py-1.5 rounded-full text-caption font-semibold text-danger hover:bg-danger-soft transition-colors"
              >
                {t('share.deleteLink')}
              </button>
            </div>
            {access.views > 0 && (
              <div className="flex items-center gap-1.5 ps-1 text-caption text-content-faint">
                <Eye size={12} />
                <span>{t('journey.share.views', { count: access.views })}</span>
                {access.lastViewed && <span>{t('journey.share.lastViewed', { date: access.lastViewed })}</span>}
              </div>
            )}
          </div>

          <div className={LIST}>
            {[
              { key: 'share_timeline' as const, label: t('journey.share.timeline'), icon: List },
              { key: 'share_gallery' as const, label: t('journey.share.gallery'), icon: Grid },
              { key: 'share_map' as const, label: t('journey.share.map'), icon: MapPin },
            ].map(({ key, label, icon }) => (
              <ShareSwitchRow key={key} icon={icon} label={label} on={!!link[key]} disabledReason="" toggle={() => void togglePerm(key)} />
            ))}
            <ShareMapExtras link={link} onToggle={key => void togglePerm(key)} />
          </div>

          <ShareReaders link={link} access={access} onToggle={key => void togglePerm(key)} />
          <ShareAccessCard access={access} />
        </div>
      )}
    </DialogSection>
  )
}
