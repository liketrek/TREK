import React from 'react'
import { Bell, CheckCheck, RotateCw, Trash2 } from 'lucide-react'
import { useTranslation } from '../i18n'
import PageShell from '../components/Layout/PageShell'
import HelpAnchor from '../components/Help/HelpAnchor'
import EmptyState from '../components/shared/EmptyState'
import ConfirmDialog from '../components/shared/ConfirmDialog'
import { Spinner } from '../components/shared/Spinner'
import { Segmented } from '../components/shared/dialogParts'
import NotificationDayList from '../components/Notifications/NotificationDayList'
import { useInAppNotifications } from './inAppNotifications/useInAppNotifications'

export default function InAppNotificationsPage(): React.ReactElement {
  // ViewportRoute in App.tsx picks the branch now, so the phone screen is a
  // chunk of its own instead of a dead limb in this one.
  return <InAppNotificationsPageDesktop />
}

function InAppNotificationsPageDesktop(): React.ReactElement {
  const { t } = useTranslation()
  // Page = wiring container: store, filter, fetch + infinite scroll live in the hook.
  const {
    notifications, unreadCount, total, isLoading, loadError, hasMore,
    unreadOnly, setUnreadOnly, loaderRef, displayed, retryLoad,
    markAllRead, confirmingDeleteAll, requestDeleteAll, cancelDeleteAll, confirmDeleteAll,
  } = useInAppNotifications()

  return (
    <PageShell background="var(--bg-primary)">
      <HelpAnchor id="notifications" />
      <div className="trek-desktop-panel mx-auto max-w-3xl px-4 py-8">
          {/* Header: a tile, the name with how many are unread, the count under it, the bulk tools at the end. */}
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-edge-faint bg-surface-secondary p-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-input text-content-muted">
              <Bell size={18} aria-hidden />
            </span>
            <div className="flex-1 min-w-0">
              <h1 className="m-0 flex items-center gap-2 text-subtitle font-semibold text-content">
                {t('notifications.title')}
                {unreadCount > 0 && (
                  <span className="px-2 h-6 inline-flex items-center rounded-full text-caption font-semibold tabular-nums bg-accent text-accent-text">
                    {unreadCount}
                  </span>
                )}
              </h1>
              <p className="mb-0 mt-0.5 text-caption text-content-muted">
                {total} {t('notifications.countLabel', { count: total })}
              </p>
            </div>

            {/* Bulk actions */}
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button type="button"
                  onClick={markAllRead}
                  aria-label={t('notifications.markAllRead')}
                  className="flex min-h-9 items-center gap-1.5 rounded-full border border-edge-faint bg-surface-input px-3 text-control font-semibold text-content transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover"
                >
                  <CheckCheck className="w-4 h-4" />
                  <span className="hidden sm:inline">{t('notifications.markAllRead')}</span>
                </button>
              )}
              {notifications.length > 0 && (
                <button type="button"
                  onClick={requestDeleteAll}
                  aria-label={t('notifications.deleteAll')}
                  className="flex min-h-9 items-center gap-1.5 rounded-full border border-edge-faint bg-surface-input px-3 text-control font-semibold text-danger transition-colors hover:bg-danger-soft focus-visible:bg-danger-soft"
                >
                  <Trash2 className="w-4 h-4" />
                  <span className="hidden sm:inline">{t('notifications.deleteAll')}</span>
                </button>
              )}
            </div>
          </div>

          {/* Filter: one segmented control rather than two loose buttons. */}
          <div className="mb-4">
            <Segmented
              label={t('notifications.title')}
              value={unreadOnly ? 'unread' : 'all'}
              onChange={value => setUnreadOnly(value === 'unread')}
              options={[{ value: 'all', label: t('notifications.all') }, { value: 'unread', label: t('notifications.unreadOnly') }]}
            />
          </div>

          {/* The list, one card per day. */}
          {isLoading && displayed.length === 0 ? (
            <div className="flex items-center justify-center py-16">
              <Spinner className="w-6 h-6 border-2 border-edge border-t-current" />
            </div>
          ) : displayed.length > 0 ? (
            <NotificationDayList notifications={displayed} />
          ) : !loadError && (
            <div className="rounded-2xl border border-edge-faint bg-surface-secondary">
              <EmptyState scene="notifications" size={96} surface="var(--bg-secondary)" title={t('notifications.empty')} />
            </div>
          )}

          {loadError && (
            <div
              className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-edge-faint bg-surface-secondary px-4 py-3"
              role="status"
            >
              <p className="min-w-0 text-control text-content-muted">{t('common.errorPanelTitle')}</p>
              <button
                type="button"
                onClick={() => { void retryLoad() }}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-edge-faint bg-surface-input px-3 text-control font-semibold text-content hover:bg-surface-hover"
              >
                <RotateCw size={15} aria-hidden />{t('common.errorRetry')}
              </button>
            </div>
          )}

          {/* Infinite scroll trigger */}
          {hasMore && !loadError && (
            <div ref={loaderRef} className="flex items-center justify-center py-4">
              {isLoading && <Spinner className="w-5 h-5 border-2 border-edge border-t-current" />}
            </div>
          )}
        </div>
      <ConfirmDialog
        isOpen={confirmingDeleteAll}
        onClose={cancelDeleteAll}
        onConfirm={confirmDeleteAll}
        title={t('notifications.deleteAllConfirmTitle')}
        message={t('notifications.deleteAllConfirmText')}
        confirmLabel={t('notifications.deleteAll')}
      />
    </PageShell>
  )
}
