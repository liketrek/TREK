import { useState } from 'react'
import { ArrowRight, Bell, Check, Mail, MailOpen, MoreHorizontal, Trash2, X } from 'lucide-react'
import { useTranslation } from '../../../i18n'
import type { InAppNotification } from '../../../store/inAppNotificationStore'
import { compactTime, useNotificationItemActions } from '../../../components/Notifications/useNotificationItemActions'
import { localizedParams } from '../../../components/Notifications/notificationModel'
import MContextMenu from '../../components/MContextMenu'
import MIconBtn from '../../components/MIconBtn'

interface MNotificationRowProps {
  notification: InAppNotification
}

export default function MNotificationRow({ notification }: MNotificationRowProps) {
  const { t, locale } = useTranslation()
  const [menuOpen, setMenuOpen] = useState(false)
  const { responding, handleRespond, handleNavigate, markRead, markUnread, deleteNotification } =
    useNotificationItemActions(notification)
  const { id, is_read: read, response, navigate_text_key: linkKey } = notification

  const title = t(notification.title_key, notification.title_params)
  const body = t(notification.text_key, localizedParams(notification.text_params, locale))
  const link = notification.type === 'navigate' && linkKey && notification.navigate_target ? t(linkKey) : null
  const activate = link ? handleNavigate : read ? undefined : () => markRead(id)
  const responses = notification.type === 'boolean' && notification.positive_text_key && notification.negative_text_key
    ? [
        { key: 'positive' as const, label: t(notification.positive_text_key), Icon: Check },
        { key: 'negative' as const, label: t(notification.negative_text_key), Icon: X },
      ]
    : []

  const summary = (
    <>
      <NotificationAvatar notification={notification} />
      <span className="min-w-0 flex-1">
        <span dir="auto" className={`block break-words text-body leading-tight text-m-ink ${read ? 'font-medium' : 'font-semibold'}`}>{title}</span>
        {body && <span dir="auto" className="mt-1 block break-words text-caption text-m-muted">{body}</span>}
        <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-m-muted">
          {!read && <span className="size-1.5 flex-none rounded-full bg-m-act" aria-hidden />}
          {!read && <span className="sr-only">{t('notifications.unreadOnly')}</span>}
          <time dateTime={notification.created_at}>{compactTime(notification.created_at, t('common.justNow'))}</time>
          {link && (
            <span className="inline-flex items-center gap-1 font-semibold text-m-ink">
              {link}<ArrowRight size={13} className="shrink-0 rtl:rotate-180" aria-hidden />
            </span>
          )}
        </span>
      </span>
    </>
  )
  const summaryClass = 'flex min-h-11 w-full min-w-0 items-start gap-3 rounded-xl text-start'
  const ReadIcon = read ? Mail : MailOpen

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-1 px-3 py-3">
      <div className="min-w-0">
        {activate ? (
          <button type="button" className={summaryClass} onClick={() => { void activate() }}>
            {summary}
          </button>
        ) : <div className={summaryClass}>{summary}</div>}
        {responses.length > 0 && (
          <div className="ms-12 mt-2 flex flex-wrap gap-1.5">
            {responses.map(({ key, label, Icon }) => (
              <button
                key={key}
                type="button"
                disabled={responding || response !== null}
                aria-pressed={response === key}
                onClick={() => { void handleRespond(key) }}
                className={`flex min-h-11 max-w-full items-center gap-1.5 rounded-full px-3 text-caption font-semibold
                  ${response === key ? 'bg-m-act text-m-actfg' : 'bg-m-ic text-m-ink disabled:opacity-55'}`}
              >
                <Icon size={14} className="shrink-0" aria-hidden />
                <span className="min-w-0 break-words">{label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <MIconBtn ariaLabel={t('mobileNav.more')} ariaHaspopup="dialog" ariaExpanded={menuOpen}
        size={44} variant="neutral" onClick={() => setMenuOpen(true)}>
        <MoreHorizontal size={18} aria-hidden />
      </MIconBtn>
      {menuOpen && (
        <MContextMenu
          open
          title={title}
          onClose={() => setMenuOpen(false)}
          actions={[
            {
              key: 'read',
              label: t(read ? 'notifications.markUnread' : 'notifications.markRead'),
              icon: <ReadIcon size={16} />,
              onClick: () => { void (read ? markUnread(id) : markRead(id)) },
            },
            { key: 'delete', label: t('notifications.delete'), icon: <Trash2 size={16} />, onClick: () => { void deleteNotification(id) } },
          ]}
        />
      )}
    </li>
  )
}

function NotificationAvatar({ notification }: MNotificationRowProps) {
  return (
    <>
      {notification.sender_avatar ? (
        <img src={notification.sender_avatar} alt="" className="size-9 flex-none rounded-full object-cover" />
      ) : (
        <span className="grid size-9 flex-none place-items-center rounded-full bg-m-ic text-caption font-semibold text-m-muted">
          {notification.sender_username
            ? notification.sender_username.charAt(0).toUpperCase()
            : <Bell size={16} aria-hidden />}
        </span>
      )}
    </>
  )
}
