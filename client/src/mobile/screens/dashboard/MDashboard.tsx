import React, { useEffect, useRef, useState } from 'react'
import {
  Archive, ArchiveRestore, ArrowRight, Bell, CalendarDays, CalendarPlus, Copy,
  Check, ChevronDown, LayoutGrid, List, MapPin, MoreHorizontal, Pencil, Plus, RefreshCw, Sparkles, Tag, Trash2, Users,
} from 'lucide-react'
import { useTranslation } from '../../../i18n'
import { useDashboard } from '../../../pages/dashboard/useDashboard'
import {
  type DashboardTrip, MS_PER_DAY, daysUntil, fullDate, getTripStatus,
} from '../../../pages/dashboard/dashboardModel'
import { useAuthStore } from '../../../store/authStore'
import { useInAppNotificationStore } from '../../../store/inAppNotificationStore'
import { useDashboardPlugins } from '../../../components/Dashboard/useDashboardPlugins'
import { useAssistantHomeLauncher } from '../../../components/Assistant/useAssistantHome'
import { TripTagChips } from '../../../components/Trips/TripTagField'
import type { TripCardBadge } from '../../../api/client'
import MDemoWelcome from './MDemoWelcome'
import MIcsSubscribeSheet from '../trip/sheets/MIcsSubscribeSheet'
import PluginWidgets from '../../../components/Plugins/PluginWidgets'
import { entityGradient } from '../../../utils/gradients';
import MGlassBar from '../../components/MGlassBar'
import MIconBtn from '../../components/MIconBtn'
import MSegmented from '../../components/MSegmented'
import MUserMenu from './MUserMenu'
import { useMobileDashOrder, useMobileDashVisibility, MobileDashWidget } from './MDashWidgets'
import MNewTripSheet from './MNewTripSheet'
import MContextMenu from '../../components/MContextMenu'
import { useLongPress } from '../../components/useLongPress'
import { tripTagKey, type MobileDashToken } from '@trek/shared'
import { usePullToRefresh } from '../../usePullToRefresh'
import MPullIndicator from '../../components/MPullIndicator'
import SharedConfirmSheet from '../settings/MConfirmSheet'
import { edgeFadeClass, useEdgeFade } from '../../components/useEdgeFade'

type TripFilter = 'planned' | 'archive' | 'completed'

interface CardAction {
  key: string
  label: string
  icon: React.ReactElement
  onClick: () => void
}

/**
 * Mobile dashboard screen. Pure presentation over the shared useDashboard()
 * data hook — every mutation runs through the same store/hook actions the
 * desktop page uses.
 */
function tripTagActions(t: ReturnType<typeof useTranslation>['t'], tagOptions: string[], selectedTag: string, setTripTagFilter: (tag: string) => void): CardAction[] {
  return [
    { key: '', label: t('dashboard.tags.all') },
    ...tagOptions.map(tag => ({ key: tripTagKey(tag), label: tag })),
  ].map(({ key, label }) => ({
    key, label, icon: key === selectedTag ? <Check size={18} /> : <Tag size={18} />,
    pressed: key === selectedTag,
    onClick: () => setTripTagFilter(key),
  }))
}

export default function MDashboard(): React.ReactElement {
  const {
    demoMode, locale, t, navigate,
    spotlight, upcoming, gridTrips, hasTrips, isLoading, loadError, retryLoad, refreshQuietly,
    tripFilter, setTripFilter, viewMode, toggleViewMode,
    tagOptions, selectedTag, setTripTagFilter,
    showForm, setShowForm, editingTrip, setEditingTrip,
    deleteTrip, setDeleteTrip, copyTrip, setCopyTrip, applyCoverUpdate,
    handleCreate, handleUpdate, confirmDelete, handleArchive, handleUnarchive, confirmCopy,
  } = useDashboard()

  const user = useAuthStore(s => s.user)
  const isAuthenticated = useAuthStore(s => s.isAuthenticated)
  const unread = useInAppNotificationStore(s => s.unreadCount)
  const fetchUnreadCount = useInAppNotificationStore(s => s.fetchUnreadCount)
  const [menuOpen, setMenuOpen] = useState(false)
  // The trip a long press opened the menu for; kept while the menu slides away.
  const [heldTrip, setHeldTrip] = useState<{ trip: DashboardTrip; open: boolean } | null>(null)
  const holdTrip = (trip: DashboardTrip) => setHeldTrip({ trip, open: true })
  const { available: assistantAvailable, open: openAssistant } = useAssistantHomeLauncher()
  const [subOpen, setSubOpen] = useState(false)
  const [tripOptionsOpen, setTripOptionsOpen] = useState(false)
  const [tagFilterOpen, setTagFilterOpen] = useState(false)
  const [widgetsOpen, setWidgetsOpen] = useState(false)
  // Long filter labels may need to scroll at narrow widths or large text sizes.
  const [filterStrip, setFilterStrip] = useState<HTMLDivElement | null>(null)
  const filterFade = useEdgeFade(filterStrip)

  // Plugin dashboard widgets + trip-card badges, mirroring the desktop page:
  // same slot filter (only true dashboard widgets), one badge fetch for all
  // visible cards, gated on any plugin being active. Fail-safe like desktop.
  const { widgetPlugins, badgesFor } = useDashboardPlugins(gridTrips.map(trip => trip.id))

  // Mobile-only dashboard arrangement: the featured trip stays on top, then the
  // trip list + widgets render in the user's chosen order (Settings → Appearance).
  const dashOrder = useMobileDashOrder()
  const dashVisible = useMobileDashVisibility()

  useEffect(() => { if (isAuthenticated) fetchUnreadCount() }, [isAuthenticated, fetchUnreadCount])
  const contentRef = useRef<HTMLDivElement>(null)
  const pull = usePullToRefresh(contentRef, async () => {
    await Promise.all([refreshQuietly(), fetchUnreadCount()])
  })

  const openCreate = () => { setEditingTrip(null); setShowForm(true) }
  const openEdit = (trip: DashboardTrip) => { setEditingTrip(trip); setShowForm(true) }

  const isArchivedFilter = tripFilter === 'archive'

  const actionsFor = (trip: DashboardTrip): CardAction[] => {
    if (isArchivedFilter) {
      return [
        { key: 'copy', label: t('dashboard.aria.duplicate'), icon: <Copy size={15} strokeWidth={2.1} />, onClick: () => setCopyTrip(trip) },
        { key: 'restore', label: t('dashboard.restore'), icon: <ArchiveRestore size={15} strokeWidth={2.1} />, onClick: () => handleUnarchive(trip.id) },
        { key: 'delete', label: t('common.delete'), icon: <Trash2 size={15} strokeWidth={2.1} />, onClick: () => setDeleteTrip(trip) },
      ]
    }
    return [
      { key: 'edit', label: t('common.edit'), icon: <Pencil size={15} strokeWidth={2.1} />, onClick: () => openEdit(trip) },
      { key: 'copy', label: t('dashboard.aria.duplicate'), icon: <Copy size={15} strokeWidth={2.1} />, onClick: () => setCopyTrip(trip) },
      { key: 'archive', label: t('dashboard.archive'), icon: <Archive size={15} strokeWidth={2.1} />, onClick: () => handleArchive(trip.id) },
      { key: 'delete', label: t('common.delete'), icon: <Trash2 size={15} strokeWidth={2.1} />, onClick: () => setDeleteTrip(trip) },
    ]
  }

  const showEmpty = tripFilter === 'planned' && !spotlight && gridTrips.length === 0 && !isLoading && !loadError
  const visibleWidgets = dashOrder.filter(id => id !== 'trips' && dashVisible[id])
  const tripOptions: CardAction[] = [
    ...(tagOptions.length ? [{
      key: 'tags', label: t('dashboard.tags.filter'),
      icon: <Tag size={18} />, onClick: () => setTagFilterOpen(true),
    }] : []),
    {
      key: 'view',
      label: t(viewMode === 'grid' ? 'dashboard.listView' : 'dashboard.gridView'),
      icon: viewMode === 'grid' ? <List size={18} /> : <LayoutGrid size={18} />,
      onClick: toggleViewMode,
    },
    {
      key: 'calendar', label: t('dashboard.subscribeAllTrips'),
      icon: <CalendarPlus size={18} />, onClick: () => setSubOpen(true),
    },
  ]
  const tagFilterActions = tripTagActions(t, tagOptions, selectedTag, setTripTagFilter)

  // One dashboard block by token: 'trips' is the filter row + trip list; the
  // rest are the inline widgets (rendered only when their toggle is on).
  const renderBlock = (id: MobileDashToken): React.ReactNode => {
    if (id !== 'trips') {
      return dashVisible[id] ? <MobileDashWidget id={id} upcoming={upcoming} /> : null
    }
    return (
      <>
        <div className="mt-4 flex items-center justify-between gap-2">
          <h1 className="min-w-0 flex-1 text-title font-bold tracking-tight text-m-ink">{t('nav.myTrips')}</h1>
          {(!showEmpty || hasTrips) && (
            <button
              type="button"
              aria-label={t('mobileNav.more')}
              aria-haspopup="dialog"
              aria-expanded={tripOptionsOpen}
              onClick={() => setTripOptionsOpen(true)}
              className="m-round-control relative grid size-11 flex-none place-items-center rounded-full text-m-muted hover:bg-[color:var(--m-ic)] active:bg-[color:var(--m-ic)]"
            >
              <MoreHorizontal size={21} aria-hidden />
              {selectedTag && <span className="absolute end-1.5 top-1.5 size-2 rounded-full bg-m-act" aria-hidden />}
            </button>
          )}
        </div>
        {(!showEmpty || hasTrips) && (
          <div ref={setFilterStrip} className={`m-hscroll mt-1 min-w-0 ${edgeFadeClass(filterFade)}`}>
            <MSegmented<TripFilter>
              value={tripFilter}
              onChange={setTripFilter}
              variant="intrinsic"
              className="min-w-max"
              options={[
                { value: 'planned', label: t('dashboard.filter.planned') },
                { value: 'archive', label: t('dashboard.archived') },
                { value: 'completed', label: t('dashboard.mobile.completed') },
              ]}
            />
          </div>
        )}

        {!isLoading && selectedTag && gridTrips.length === 0 && (
          <p role="status" className="mt-3 rounded-[20px] border border-[color:var(--m-cbr)] bg-[color:var(--m-card)] p-4 text-center text-body text-m-muted">
            {t('dashboard.tags.empty')}
          </p>
        )}

        {showEmpty && (
          <div className="mt-[10px] flex flex-col items-center rounded-[20px] border border-[color:var(--m-gbr)] bg-[color:var(--m-glass)] px-4 py-8 text-center">
            <div className="text-[0.9375rem] font-bold">{t('dashboard.emptyTitle')}</div>
            <div className="mt-1 font-geist text-[0.6875rem] text-m-muted">{t('dashboard.emptyText')}</div>
            <button
              type="button"
              onClick={openCreate}
              className="mt-4 flex min-h-11 items-center gap-2 rounded-full bg-m-act px-4 py-2 text-body font-semibold text-m-actfg"
            >
              <Plus size={14} strokeWidth={2.4} />
              {t('dashboard.emptyButton')}
            </button>
          </div>
        )}

        {viewMode === 'grid' ? (
          <div className="mt-[10px] flex flex-col gap-3 wide:grid wide:grid-cols-[repeat(auto-fill,minmax(300px,1fr))] wide:gap-4">
            {gridTrips.map(trip => (
              <MTripGridCard
                key={trip.id}
                trip={trip}
                locale={locale}
                pluginBadges={badgesFor(trip.id)}
                onOpen={() => navigate(`/trips/${trip.id}`)}
                onLongPress={() => holdTrip(trip)}
              />
            ))}
          </div>
        ) : (
          <div className="mt-[10px] flex flex-col gap-3 wide:grid wide:grid-cols-[repeat(auto-fill,minmax(300px,1fr))] wide:gap-x-4">
            {gridTrips.map(trip => (
              <MTripListCard
                key={trip.id}
                trip={trip}
                locale={locale}
                t={t}
                pluginBadges={badgesFor(trip.id)}
                onOpen={() => navigate(`/trips/${trip.id}`)}
                onLongPress={() => holdTrip(trip)}
              />
            ))}
          </div>
        )}
      </>
    )
  }

  return (
    <>
      {/* In the column the cards below stand in, so their edges line up. */}
      <MGlassBar column="wide:max-w-[1280px]">
        <button
          type="button"
          // The page itself is the scroller since #1809, no inner container to walk up to.
          onClick={() => { window.scrollTo({ top: 0, behavior: 'smooth' }) }}
          aria-label="TREK"
          className="flex flex-none items-center gap-[7px]"
        >
          <span className="flex h-[38px] w-[38px] items-center justify-center rounded-[11px] bg-[#101013]">{/* theme-lint-disable — brand tile stays black in both themes */}
            <img src="/icons/icon-white.svg" alt="" className="block h-[22px] w-[22px]" />
          </span>
        </button>
        <div className="min-w-0 flex-1" />
        {assistantAvailable && (
          <MIconBtn ariaLabel={t('assistant.launcher.tooltip')} onClick={openAssistant}>
            <Sparkles size={18} strokeWidth={2} />
          </MIconBtn>
        )}
        <MIconBtn ariaLabel={t('notifications.title')} onClick={() => navigate('/notifications')}>
          <Bell size={18} strokeWidth={2} />
          {unread > 0 && (
            <span aria-hidden className="absolute end-[9px] top-2 h-[7px] w-[7px] rounded-full bg-m-ink" />
          )}
        </MIconBtn>
        <button
          type="button"
          onClick={() => setMenuOpen(o => !o)}
          aria-label={t('nav.profile')}
          aria-expanded={menuOpen}
          className="flex h-10 w-10 flex-none items-center justify-center overflow-hidden rounded-full border-2 border-[color:var(--m-avbr)] bg-[image:linear-gradient(135deg,#6A6A74,#1A1A1E)] text-[0.9375rem] font-bold text-white shadow-[0_8px_18px_-8px_rgba(0,0,0,.45)]"
        >
          {user?.avatar_url
            ? <img src={user.avatar_url} alt="" className="h-full w-full object-cover" />
            : (user?.username || '?')[0].toUpperCase()}
        </button>
      </MGlassBar>

      <MUserMenu open={menuOpen} onClose={() => setMenuOpen(false)} />

      {demoMode && <MDemoWelcome />}

      <MPullIndicator state={pull} label={t('common.loading')} />
      <div ref={contentRef} className="px-4 pb-[calc(var(--bottom-nav-h,84px)+32px)] pt-[calc(var(--m-safe-top,12px)+82px)] wide:mx-auto wide:max-w-[1280px] wide:px-6">
        {loadError && (
          <div role="alert" className="mb-3 flex items-center gap-3 rounded-[20px] border border-[color:var(--m-gbr)] bg-[color:var(--m-glass)] p-[14px]">
            <span className="min-w-0 flex-1 text-[0.8125rem] font-medium text-m-ink">{t('dashboard.loadErrorBanner')}</span>
            <button
              type="button"
              onClick={retryLoad}
              className="flex flex-none items-center gap-[6px] rounded-full bg-m-act px-3 py-[7px] text-[0.75rem] font-semibold text-m-actfg"
            >
              <RefreshCw size={13} strokeWidth={2.2} />
              {t('dashboard.retry')}
            </button>
          </div>
        )}

        {/* Beside each other from the split size class on, the way the desktop
            dashboard holds them: the trips in the main column, the widgets in a
            column of their own, each in the order the user set. Narrower, both
            columns dissolve (display: contents) into one stack ordered the same
            way, so crossing the split size never moves a widget to another
            parent and its state (the converter's amount, its rates) stays. */}
        <div className="flex flex-col split:grid split:grid-cols-[minmax(0,1fr)_minmax(300px,360px)] split:items-start split:gap-6">
          <div className="contents min-w-0 split:block">
            {spotlight && (
              <MSpotlightCard
                trip={spotlight}
                t={t}
                onOpen={() => navigate(`/trips/${spotlight.id}`)}
                onLongPress={() => holdTrip(spotlight)}
              />
            )}
            <div style={{ order: dashOrder.indexOf('trips') }}>{renderBlock('trips')}</div>
          </div>
          <div className="contents min-w-0 split:sticky split:top-[calc(var(--m-safe-top,12px)+70px)] split:-mt-3 split:block split:max-h-[calc(100dvh-var(--m-safe-top,12px)-70px)] split:overflow-y-auto split:overscroll-contain split:pb-[calc(env(safe-area-inset-bottom,0px)+12px)] split:[scrollbar-width:none]">
            {visibleWidgets.length > 0 && (
              <>
                <button type="button" aria-expanded={widgetsOpen} onClick={() => setWidgetsOpen(open => !open)}
                  className="mt-4 flex min-h-11 w-full items-center justify-between rounded-xl bg-[color:var(--m-card)] px-4 text-start text-body font-semibold text-m-ink split:hidden">
                  {t('settings.appearance.dashboardWidgets')}
                  <ChevronDown size={17} className={widgetsOpen ? 'rotate-180' : ''} aria-hidden />
                </button>
                <div className={widgetsOpen ? 'contents' : 'hidden split:contents'}>
                  {visibleWidgets.map(id => (
                    <div key={id} style={{ order: dashOrder.indexOf(id) }}>{renderBlock(id)}</div>
                  ))}
                </div>
              </>
            )}
            {widgetPlugins.length > 0 && (
              <div className="mt-3 flex flex-col gap-3" style={{ order: dashOrder.length }}>
                <PluginWidgets plugins={widgetPlugins} tripId={spotlight ? String(spotlight.id) : null} />
              </div>
            )}
          </div>
        </div>
      </div>

      <MContextMenu open={tripOptionsOpen} title={t('nav.myTrips')} actions={tripOptions} onClose={() => setTripOptionsOpen(false)} />
      <MContextMenu open={tagFilterOpen} title={t('dashboard.tags.filter')} actions={tagFilterActions} onClose={() => setTagFilterOpen(false)} />
      <MContextMenu
        open={!!heldTrip?.open}
        title={heldTrip?.trip.title ?? ''}
        actions={heldTrip ? actionsFor(heldTrip.trip) : []}
        onClose={() => setHeldTrip(h => (h ? { ...h, open: false } : h))}
      />
      <MNewTripSheet
        open={showForm}
        trip={editingTrip}
        onClose={() => { setShowForm(false); setEditingTrip(null) }}
        onSave={editingTrip ? handleUpdate : handleCreate}
        onCoverUpdate={applyCoverUpdate}
        onArchive={editingTrip
          ? () => (editingTrip.is_archived ? handleUnarchive(editingTrip.id) : handleArchive(editingTrip.id))
          : undefined}
      />

      <MConfirmSheet
        open={!!deleteTrip}
        title={t('common.delete')}
        message={deleteTrip ? t('dashboard.confirm.delete', { title: deleteTrip.title }) : ''}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={confirmDelete}
        onClose={() => setDeleteTrip(null)}
      />
      <MConfirmSheet
        open={!!copyTrip}
        title={t('dashboard.confirm.copy.title')}
        message={copyTrip?.title || ''}
        confirmLabel={t('dashboard.confirm.copy.confirm')}
        onConfirm={confirmCopy}
        onClose={() => setCopyTrip(null)}
      />

      {subOpen && (
        <MIcsSubscribeSheet
          endpoint="/api/feed/user"
          title={t('dashboard.subscribeAllTrips')}
          description={t('dashboard.subscribeAllTripsDesc')}
          onClose={() => setSubOpen(false)}
        />
      )}
    </>
  )
}

// ── Spotlight ────────────────────────────────────────────────────────────────
function MSpotlightCard({ trip, t, onOpen, onLongPress }: {
  trip: DashboardTrip
  t: (key: string, params?: Record<string, string | number>) => string
  onOpen: () => void
  onLongPress?: () => void
}): React.ReactElement {
  const press = useLongPress(onLongPress)
  const status = getTripStatus(trip)
  const ongoing = status === 'ongoing'
  const until = daysUntil(trip.start_date)

  // Day-of-trip + total for the ongoing badge and progress bar.
  let dayOfTrip = 0
  let totalDays = trip.day_count ?? 0
  if (trip.start_date && trip.end_date) {
    const start = new Date(trip.start_date + 'T00:00:00'); start.setHours(0, 0, 0, 0)
    const end = new Date(trip.end_date + 'T00:00:00'); end.setHours(0, 0, 0, 0)
    const span = Math.round((end.getTime() - start.getTime()) / MS_PER_DAY) + 1
    if (!totalDays) totalDays = span
    if (ongoing) {
      const today = new Date(); today.setHours(0, 0, 0, 0)
      dayOfTrip = Math.min(span, Math.max(1, Math.round((today.getTime() - start.getTime()) / MS_PER_DAY) + 1))
    }
  }
  const progress = ongoing && totalDays > 0 ? Math.round((dayOfTrip / totalDays) * 100) : 0

  const primaryBadge = status === 'past' ? null
    : ongoing ? t('dashboard.status.ongoing')
    : t('dashboard.hero.badgeNext')
  const secondaryBadge = ongoing ? t('dashboard.mobile.spotlightDayOf', { day: dayOfTrip, total: totalDays })
    : status === 'today' ? t('dashboard.hero.badgeToday')
    : status === 'tomorrow' ? t('dashboard.hero.badgeTomorrow')
    : status === 'future' && until !== null ? t('dashboard.mobile.inDays', { count: until })
    : null

  const days = trip.day_count ?? totalDays
  const places = trip.place_count ?? 0
  const people = (trip.shared_count ?? 0) + 1

  return (
    <div
      {...press}
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={e => { if (e.key === 'Enter') onOpen() }}
      // A phone on its side has no 300px to spare between the top bar and the dock:
      // the card ends above the dock rather than under it.
      className="relative h-[clamp(200px,calc(100svh-var(--m-safe-top,12px)-82px-var(--bottom-nav-h,84px)-14px),300px)] cursor-pointer overflow-hidden rounded-[26px] shadow-[0_24px_56px_-22px_rgba(0,0,0,.5)] outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--m-act)] wide:h-[clamp(300px,42vh,440px)]"
    >
      {trip.cover_image
        ? <img src={trip.cover_image} alt={trip.title} className="absolute inset-0 h-full w-full object-cover" />
        : <div className="absolute inset-0" style={{ backgroundImage: entityGradient(trip.id) }} />}
      <CoverMenuButton onOpen={onLongPress} />
      <div className="absolute bottom-[10px] inset-x-[10px] rounded-[18px] border border-white/[.16] bg-[rgba(14,14,17,.52)] p-[12px_14px] text-white backdrop-blur-[22px] backdrop-saturate-[1.6] wide:bottom-4 wide:end-auto wide:start-4 wide:w-[min(560px,calc(100%-32px))] wide:p-[16px_18px]">{/* theme-lint-disable — fixed dark glass on the cover photo */}
        {(primaryBadge || secondaryBadge) && (
          <span className="mb-[7px] flex gap-[6px]">
            {primaryBadge && (
              <span className="rounded-full bg-white/[.92] px-2 py-[3px] text-[0.625rem] font-bold uppercase tracking-[.07em] text-[#101013]">{/* theme-lint-disable — fixed on-photo badge */}
                {primaryBadge}
              </span>
            )}
            {secondaryBadge && (
              <span className="rounded-full bg-white/[.28] px-2 py-[3px] text-[0.625rem] font-bold uppercase tracking-[.07em] text-white">
                {secondaryBadge}
              </span>
            )}
          </span>
        )}
        <TripTagChips tags={trip.tags} limit={3} className="mb-[7px]" />
        <div dir="auto" className="truncate text-[1.4375rem] font-bold">{trip.title}</div>
        {ongoing && (
          <div className="relative mb-2 mt-[9px] h-1 rounded-full bg-white/25">
            <span className="absolute bottom-0 start-0 top-0 rounded-full bg-white" style={{ width: `${progress}%` }} />
          </div>
        )}
        <div className={`flex flex-wrap gap-[6px] ${ongoing ? '' : 'mt-[9px]'}`}>
          <SpotlightPill icon={<CalendarDays size={11} strokeWidth={2.2} />} label={t('dashboard.mobile.spotlightDays', { count: days })} />
          <SpotlightPill icon={<MapPin size={11} strokeWidth={2.2} />} label={t('dashboard.hero.destinations', { count: places })} />
          <SpotlightPill icon={<Users size={11} strokeWidth={2.2} />} label={t('dashboard.hero.travelers', { count: people })} />
        </div>
      </div>
    </div>
  )
}

/**
 * One fact about the spotlight trip: how long, how many places, how many people.
 *
 * Set like the DAY x OF y badge above it, a size down. The three used to be
 * sentence case while the two badges over them were capitals, so the card had two
 * voices in the same corner.
 *
 * No backdrop blur of its own: the glass panel these sit on already blurs, and a
 * second backdrop-filter inside one opens a new backdrop root, so the same
 * white/.28 composited darker here than on the badge two rows up.
 */
function SpotlightPill({ icon, label }: { icon: React.ReactElement; label: string }): React.ReactElement {
  return (
    // One line per chip: a narrow card wraps whole chips rather than breaking the number from its word.
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-white/[.28] px-[9px] py-[3px] font-geist text-[0.5625rem] font-bold tracking-[.07em] text-white uppercase">
      {icon}
      {label}
    </span>
  )
}

// ── Trip cards ───────────────────────────────────────────────────────────────
function CoverMenuButton({ onOpen }: { onOpen?: () => void }): React.ReactElement {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      aria-label={t('mobileNav.more')}
      aria-haspopup="dialog"
      onClick={e => { e.stopPropagation(); onOpen?.() }}
      onKeyDown={e => e.stopPropagation()}
      // A dark ground, not a white veil: over a bright sky the veil and its white
      // icon disappeared together.
      className="m-round-control absolute end-2 top-2 grid size-11 place-items-center rounded-full border border-white/25 bg-[color:var(--overlay)] text-white backdrop-blur-[8px]"
    >
      <MoreHorizontal size={20} aria-hidden />
    </button>
  )
}

// Plugin-contributed chips on a trip card (tripCardProvider hook). Server-bounded
// primitives only — same trust model as the desktop TripCardBadges, restyled for
// the mobile cards since the desktop CSS is scoped to .trek-dash.
const BADGE_TONE: Record<TripCardBadge['tone'], string> = {
  default: 'text-m-ink',
  success: 'text-[color:var(--m-st-confirmed)]',
  warn: 'text-[color:var(--m-st-pending)]',
  danger: 'text-[color:var(--m-st-danger)]',
}

function MTripBadges({ items }: { items: TripCardBadge[] }): React.ReactElement | null {
  if (!items.length) return null
  return (
    <div className="mt-2 flex flex-wrap gap-[6px]">
      {items.map(b => {
        const cls = 'inline-flex max-w-full items-center gap-1 rounded-full border border-[color:var(--m-rowbr)] bg-[color:var(--m-ic)] px-2 py-[3px] font-geist text-[0.625rem]'
        const inner = (
          <>
            <span className={`font-semibold ${BADGE_TONE[b.tone]}`}>{b.label}</span>
            {b.value != null && b.value !== '' && <span className="truncate text-m-muted">{b.value}</span>}
          </>
        )
        return b.url
          ? <a key={b.pluginId + b.id} href={b.url} target="_blank" rel="noreferrer noopener" className={cls} onClick={e => e.stopPropagation()}>{inner}</a>
          : <span key={b.pluginId + b.id} className={cls}>{inner}</span>
      })}
    </div>
  )
}

function coverStyle(trip: DashboardTrip): React.CSSProperties {
  return trip.cover_image
    ? { backgroundImage: `url(${trip.cover_image})`, backgroundSize: 'cover', backgroundPosition: 'center' }
    : { backgroundImage: entityGradient(trip.id) }
}

function MTripGridCard({ trip, locale, pluginBadges, onOpen, onLongPress }: {
  trip: DashboardTrip; locale: string; pluginBadges: TripCardBadge[]
  onOpen: () => void; onLongPress?: () => void
}): React.ReactElement {
  const press = useLongPress(onLongPress)
  return (
    <div
      {...press}
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={e => { if (e.key === 'Enter') onOpen() }}
      className="min-w-0 cursor-pointer overflow-hidden rounded-[20px] border border-[color:var(--m-cbr)] bg-[color:var(--m-card)]"
    >
      <div className="relative h-[96px]" style={coverStyle(trip)}>
        <div className="absolute inset-0 bg-[image:linear-gradient(180deg,rgba(0,0,0,.32),rgba(0,0,0,0)_60%)]" />
        <CoverMenuButton onOpen={onLongPress} />
      </div>
      <div className="p-[9px_12px_12px]">
        {/* The name has the card's whole width; the dates take the line under it. */}
        <div dir="auto" className="truncate text-[0.875rem] font-semibold">{trip.title}</div>
        <span className="mt-[6px] inline-flex max-w-full items-center gap-[6px] rounded-full bg-[color:var(--m-ic)] px-[10px] py-1 font-geist text-[0.6875rem] font-semibold text-m-ink">
          <span className="truncate">{fullDate(trip.start_date, locale) ?? '—'}</span>
          <ArrowRight size={12} strokeWidth={2.2} className="flex-none text-m-faint" />
          <span className="truncate">{fullDate(trip.end_date, locale) ?? '—'}</span>
        </span>
        <MTripBadges items={pluginBadges} />
      </div>
    </div>
  )
}

function MTripListCard({ trip, locale, t, pluginBadges, onOpen, onLongPress }: {
  trip: DashboardTrip; locale: string
  t: (key: string, params?: Record<string, string | number>) => string
  pluginBadges: TripCardBadge[]; onOpen: () => void; onLongPress?: () => void
}): React.ReactElement {
  const press = useLongPress(onLongPress)
  return (
    <div
      {...press}
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={e => { if (e.key === 'Enter') onOpen() }}
      className="cursor-pointer overflow-hidden rounded-[22px] border border-[color:var(--m-cbr)] bg-[color:var(--m-card)] shadow-[0_12px_30px_-18px_rgba(0,0,0,.35)]"
    >
      <div className="relative h-[188px]" style={coverStyle(trip)}>
        <div className="absolute inset-0 bg-[image:linear-gradient(180deg,rgba(0,0,0,.28),rgba(0,0,0,0)_42%,rgba(0,0,0,.55))]" />
        <CoverMenuButton onOpen={onLongPress} />
        <div className="absolute bottom-[14px] inset-x-4">
          <TripTagChips tags={trip.tags} limit={3} className="mb-1.5 !flex-nowrap" />
          <div dir="auto" className="truncate text-[1.625rem] font-extrabold text-white [text-shadow:0_2px_12px_rgba(0,0,0,.4)]">{trip.title}</div>
        </div>
      </div>
      <div className="p-[14px_16px_16px]">
        <div className="flex justify-center">
          <div className="inline-flex items-center gap-[9px] rounded-full bg-[color:var(--m-ic)] px-[15px] py-[7px] text-[0.875rem] font-medium">
            <span>{fullDate(trip.start_date, locale) ?? '—'}</span>
            <ArrowRight size={15} strokeWidth={2.2} className="text-m-faint" />
            <span>{fullDate(trip.end_date, locale) ?? '—'}</span>
          </div>
        </div>
        <div className="my-[13px] h-px bg-[color:var(--m-rowbr)]" />
        <div className="flex text-center">
          <ListStat value={trip.day_count ?? 0} label={t('dashboard.days', { count: trip.day_count ?? 0 })} />
          <ListStat value={trip.place_count ?? 0} label={t('dashboard.places', { count: trip.place_count ?? 0 })} />
          <ListStat value={trip.shared_count ?? 0} label={t('dashboard.card.buddies', { count: trip.shared_count ?? 0 })} />
        </div>
        <MTripBadges items={pluginBadges} />
      </div>
    </div>
  )
}

function ListStat({ value, label }: { value: number; label: string }): React.ReactElement {
  return (
    <div className="flex-1">
      <div className="text-[1.0625rem] font-extrabold tabular-nums">{value}</div>
      <div className="mt-[2px] font-geist text-[0.5rem] font-bold uppercase tracking-[.09em] text-m-faint">{label}</div>
    </div>
  )
}

// ── Confirm sheet (delete / copy): the shared one, with the common cancel ─────
function MConfirmSheet(props: {
  open: boolean; title: string; message: string; confirmLabel: string
  danger?: boolean; onConfirm: () => void; onClose: () => void
}): React.ReactElement {
  const { t } = useTranslation()
  return <SharedConfirmSheet {...props} cancelLabel={t('common.cancel')} />
}
