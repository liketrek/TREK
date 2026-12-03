import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { CheckCheck, ChevronLeft, MoreHorizontal, RotateCw, Trash2 } from 'lucide-react'
import MDancingTrek from '../../components/MDancingTrek'
import { useTranslation } from '../../../i18n'
import { useInAppNotifications } from '../../../pages/inAppNotifications/useInAppNotifications'
import MContextMenu from '../../components/MContextMenu'
import MGlassBar from '../../components/MGlassBar'
import MIconBtn from '../../components/MIconBtn'
import MSegmented from '../../components/MSegmented'
import MNotificationRow from './MNotificationRow'
import MConfirmSheet from '../settings/MConfirmSheet'
import { usePullToRefresh } from '../../usePullToRefresh'
import MPullIndicator from '../../components/MPullIndicator'
import MSkeleton from '../../components/MSkeleton'

export default function MNotifications() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const {
    total, unreadCount, isLoading, loadError, hasMore,
    unreadOnly, setUnreadOnly, loaderRef, displayed, refresh, retryLoad,
    markAllRead, confirmingDeleteAll, requestDeleteAll, cancelDeleteAll, confirmDeleteAll,
  } = useInAppNotifications()
  const contentRef = useRef<HTMLDivElement>(null)
  const pull = usePullToRefresh(contentRef, refresh)
  const actions = [
    ...(unreadCount > 0 ? [{
      key: 'read', label: t('notifications.markAllRead'), icon: <CheckCheck size={17} />,
      onClick: () => { void markAllRead() },
    }] : []),
    ...(total > 0 ? [{
      key: 'delete', label: t('notifications.deleteAll'), icon: <Trash2 size={17} />, onClick: requestDeleteAll,
    }] : []),
  ]

  return (
    <>
      <MGlassBar column="wide:max-w-[808px]">
        <MIconBtn ariaLabel={t('common.back')} size={40} onClick={() => navigate(-1)}>
          <ChevronLeft size={18} strokeWidth={2.2} className="rtl:rotate-180" aria-hidden />
        </MIconBtn>
        <h1 className="min-w-0 flex-1 break-words text-subtitle font-bold leading-tight text-m-ink">{t('notifications.title')}</h1>
        {actions.length > 0 && (
          <MIconBtn ariaLabel={t('mobileNav.more')} ariaHaspopup="dialog" ariaExpanded={menuOpen} size={40}
            onClick={() => setMenuOpen(true)}>
            <MoreHorizontal size={18} aria-hidden />
          </MIconBtn>
        )}
      </MGlassBar>

      <MPullIndicator state={pull} label={t('common.loading')} />
      <div ref={contentRef} className="px-4 pb-[calc(var(--bottom-nav-h)+24px)] pt-[calc(var(--m-safe-top,12px)+70px)] wide:mx-auto wide:max-w-[808px] wide:px-6">
        <MSegmented
          className="min-h-11"
          options={[
            { value: 'all', label: t('notifications.all') },
            { value: 'unread', label: <>
              {t('notifications.unreadOnly')}
              {unreadCount > 0 && <span aria-hidden className="ms-1.5 rounded-full bg-m-sheetop px-1.5 py-0.5 text-caption font-semibold text-m-ink">{unreadCount}</span>}
            </> },
          ]}
          value={unreadOnly ? 'unread' : 'all'}
          onChange={v => setUnreadOnly(v === 'unread')}
        />

        <div className="mt-3 overflow-hidden rounded-[20px] border border-m-rowbr bg-m-sheetop" aria-busy={isLoading}>
          {isLoading && displayed.length === 0 && <MSkeleton variant="rows" count={5} framed={false} />}
          {displayed.length > 0 && (
            <ul className="divide-y divide-m-rowbr">
              {displayed.map(notification => <MNotificationRow key={notification.id} notification={notification} />)}
            </ul>
          )}
          {!isLoading && !loadError && displayed.length === 0 && (
            <div className="flex min-h-56 flex-col items-center justify-center px-4 py-8 text-center">
              <MDancingTrek scene="notifications" className="mb-1" />
              <p className="text-control font-medium text-m-muted">
                {t(unreadOnly ? 'notifications.emptyDescription' : 'notifications.empty')}
              </p>
            </div>
          )}
          {loadError && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3" role="status">
              <p className="min-w-0 text-control text-m-muted">{t('common.errorPanelTitle')}</p>
              <button type="button" onClick={() => { void retryLoad() }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-m-ic px-3 text-control font-semibold">
                <RotateCw size={15} aria-hidden />{t('common.errorRetry')}
              </button>
            </div>
          )}
          {hasMore && !loadError && (
            <div ref={loaderRef} className="flex min-h-8 justify-center py-3">
              {isLoading && <span className="size-5 animate-spin rounded-full border-2 border-m-rowbr border-t-m-ink" aria-hidden />}
            </div>
          )}
        </div>
      </div>
      {menuOpen && <MContextMenu open title={t('notifications.title')} actions={actions} onClose={() => setMenuOpen(false)} />}
      <MConfirmSheet
        open={confirmingDeleteAll}
        onClose={cancelDeleteAll}
        onConfirm={() => { void confirmDeleteAll() }}
        title={t('notifications.deleteAllConfirmTitle')}
        message={t('notifications.deleteAllConfirmText')}
        confirmLabel={t('notifications.deleteAll')}
        cancelLabel={t('common.cancel')}
        danger
      />
    </>
  )
}
