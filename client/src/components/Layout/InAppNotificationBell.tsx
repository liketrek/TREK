import React, { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'
import { Bell, Trash2, CheckCheck, ChevronRight } from 'lucide-react'
import { useTranslation } from '../../i18n'
import { useInAppNotificationStore } from '../../store/inAppNotificationStore.ts'
import { useAuthStore } from '../../store/authStore'
import NotificationDayList from '../Notifications/NotificationDayList'
import ConfirmDialog from '../shared/ConfirmDialog'
import EmptyState from '../shared/EmptyState'
import { useOverlay } from '../../hooks/overlayStack'

export default function InAppNotificationBell(): React.ReactElement {
  const { t } = useTranslation()
  const navigate = useNavigate()

  const isAuthenticated = useAuthStore(s => s.isAuthenticated)
  const { notifications, unreadCount, isLoading, fetchNotifications, fetchUnreadCount, markAllRead, deleteAll } = useInAppNotificationStore()

  const [open, setOpen] = useState(false)
  const [confirmingDeleteAll, setConfirmingDeleteAll] = useState(false)
  const popupId = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const showAll = useRef<HTMLButtonElement>(null)
  useOverlay(open && !confirmingDeleteAll, () => {
    setOpen(false)
    trigger.current?.focus()
  }, true)
  useEffect(() => {
    if (open) showAll.current?.focus({ preventScroll: true })
  }, [open])

  useEffect(() => {
    if (isAuthenticated) {
      fetchUnreadCount()
    }
  }, [isAuthenticated])

  const handleOpen = () => {
    if (!open) {
      fetchNotifications(true)
    }
    setOpen(v => !v)
  }

  const handleShowAll = () => {
    setOpen(false)
    navigate('/notifications')
  }

  const displayCount = unreadCount > 99 ? '99+' : unreadCount

  return (
    <div className="relative flex-shrink-0">
      <button type="button"
        ref={trigger}
        onClick={handleOpen}
        title={t('notifications.title')}
        aria-expanded={open}
        aria-controls={open ? popupId : undefined}
        className={`relative rounded-full p-2 text-content-muted transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover ${open ? 'bg-surface-hover' : ''}`}
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span
            data-testid="notification-badge"
            className="absolute -top-1.5 -end-1.5 flex items-center justify-center rounded-full bg-danger text-white font-bold tabular-nums ring-2 ring-surface-card"
            style={{
              fontSize: 'calc(10.5px * var(--fs-scale-caption, 1))',
              minWidth: 20,
              height: 20,
              padding: '0 5px',
              lineHeight: 1,
            }}
          >
            {displayCount}
          </span>
        )}
      </button>

      {open && createPortal(
        <>
          {/* Click-away catcher. */}
          <div role="presentation" style={{ position: 'fixed', inset: 0, zIndex: 9998 }} onClick={() => setOpen(false)} />
          <div
            id={popupId}
            className="trek-desktop-panel trek-menu-enter gap-2 overflow-hidden rounded-[20px] border border-edge bg-surface-card p-2 shadow-xl"
            style={{
              position: 'fixed',
              top: 'calc(var(--nav-h) + 6px)',
              insetInlineEnd: 12,
              width: 360,
              maxWidth: 'calc(100vw - 24px)',
              maxHeight: 'min(560px, calc(100dvh - var(--nav-h) - 18px))',
              zIndex: 9999,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* Header: the dialogs' head, a tile, the name and how many are unread, the tools at the end. */}
            <div className="flex shrink-0 items-center gap-2.5 rounded-xl bg-surface-secondary p-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-input text-content-muted">
                <Bell size={16} aria-hidden />
              </span>
              <h2 className="m-0 flex min-w-0 flex-1 items-center gap-2 text-body font-semibold text-content">
                {t('notifications.title')}
                {unreadCount > 0 && (
                  <span className="px-2 h-5 inline-flex items-center rounded-full text-caption font-semibold tabular-nums bg-accent text-accent-text">
                    {unreadCount}
                  </span>
                )}
              </h2>
              <div className="flex items-center gap-1">
                {unreadCount > 0 && (
                  <button type="button"
                    onClick={markAllRead}
                    title={t('notifications.markAllRead')}
                    aria-label={t('notifications.markAllRead')}
                    className="grid size-8 place-items-center rounded-full bg-surface-input text-content-muted transition-colors hover:bg-surface-hover hover:text-content focus-visible:bg-surface-hover"
                  >
                    <CheckCheck className="w-4 h-4" />
                  </button>
                )}
                {notifications.length > 0 && (
                  <button type="button"
                    onClick={() => setConfirmingDeleteAll(true)}
                    title={t('notifications.deleteAll')}
                    aria-label={t('notifications.deleteAll')}
                    className="grid size-8 place-items-center rounded-full bg-surface-input text-content-muted transition-colors hover:bg-danger-soft hover:text-danger focus-visible:bg-danger-soft"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Notification list */}
            <div className="min-h-0 flex-1 overflow-y-auto rounded-xl">
              {isLoading && notifications.length === 0 ? (
                <div className="flex items-center justify-center py-10">
                  <div className="w-5 h-5 border-2 rounded-full animate-spin border-edge border-t-content" />
                </div>
              ) : notifications.length === 0 ? (
                <EmptyState scene="notifications" size={62} title={t('notifications.empty')}
                  action={<p className="m-0 text-caption text-content-muted">{t('notifications.emptyDescription')}</p>} />
              ) : (
                <NotificationDayList notifications={notifications.slice(0, 10)} onClose={() => setOpen(false)} compact />
              )}
            </div>

            {/* Footer */}
            <div className="shrink-0 border-t border-edge-faint pt-2">
              <button type="button"
                ref={showAll}
                onClick={handleShowAll}
                className="flex min-h-9 w-full items-center justify-between gap-2 rounded-xl bg-surface-secondary px-3 text-start text-control font-semibold text-content transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover"
              >
                {t('notifications.showAll')}
                <ChevronRight className="size-4 shrink-0 text-content-muted rtl:rotate-180" aria-hidden />
              </button>
            </div>
          </div>
        </>,
        document.body
      )}
      <ConfirmDialog
        isOpen={confirmingDeleteAll}
        onClose={() => setConfirmingDeleteAll(false)}
        onConfirm={() => { setConfirmingDeleteAll(false); void deleteAll() }}
        title={t('notifications.deleteAllConfirmTitle')}
        message={t('notifications.deleteAllConfirmText')}
        confirmLabel={t('notifications.deleteAll')}
      />
    </div>
  )
}
