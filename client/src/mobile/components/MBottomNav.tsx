import { useEffect, useState } from 'react'
import { useNavigate, useLocation, matchPath } from 'react-router'
import { useSettingsStore } from '../../store/settingsStore'
import { useTranslation } from '../../i18n'
import { MoreHorizontal, Plus, Search, Upload } from 'lucide-react'
import { normalizeAppearance } from '@trek/shared'
import { useDockNavItems, splitMobileNav, ASSISTANT_NAV_ID, type NavItemDef } from '../../components/Layout/navItems'
import { isNavItemActive, useCreateAction } from '../../components/Layout/useCreateAction'
import MFab from './MFab'
import { useAssistantHomeLauncher } from '../../components/Assistant/useAssistantHome'
import MDockScrim from './MDockScrim'
import MMenuRow from './MMenuRow'
import MSheet from './MSheet'

/**
 * Labelled destination dock with a persistent slot for the screen's primary action.
 */
export default function MBottomNav() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  // The "+" result is unused on /vacay: that screen draws its own centre FAB, so
  // the dock yields the slot instead (see screenFabSlot below, #1811).
  const create = useCreateAction(true)
  const [moreOpen, setMoreOpen] = useState(false)
  // The home chat, an entry of the dock like the pages (useDockNavItems): sorted
  // into the bar or under More in the settings, there only while it can run.
  const assistant = useAssistantHomeLauncher()

  // Close the popover when the route changes underneath it (browser back etc.).
  useEffect(() => setMoreOpen(false), [location.pathname])

  // The dock split + order is user-configurable (Settings → Appearance → Mobile);
  // an un-customised account uses the default addon priority.
  const navItems = useDockNavItems()
  const appearance = useSettingsStore(s => s.settings.appearance)
  const split = splitMobileNav(navItems, normalizeAppearance(appearance).mobileNav)

  const dockItems = split.bar
  const moreItems = split.more

  const isAssistant = (item: NavItemDef) => item.id === ASSISTANT_NAV_ID
  const isActive = (item: NavItemDef) => !isAssistant(item) && isNavItemActive(location.pathname, item.to)
  const open = (item: NavItemDef): void => {
    if (isAssistant(item)) assistant.open()
    else void navigate(item.to)
  }
  const moreActive = moreItems.some(isActive)
  const hasMore = moreItems.length > 0

  const logoSlot = ['/settings', '/admin'].some(path => location.pathname.startsWith(path))
  const searchFab = location.pathname.startsWith('/atlas')
  // /vacay owns the centre slot itself: MVacay draws its jump to today into
  // exactly this 56px circle. The dock keeps the geometry but stays empty there,
  // so the generic "+" can never sit underneath as a second, different action:
  // not while the lazy screen chunk loads, and not while its data loads (#1811).
  const screenFabSlot = location.pathname.startsWith('/vacay')

  // Split so the raised centre slot sits dead centre; the More slot always
  // closes the right group.
  const slotCount = dockItems.length + (hasMore ? 1 : 0)
  const splitAt = Math.ceil(slotCount / 2)
  const left = dockItems.slice(0, splitAt)
  const right = dockItems.slice(splitAt)

  // A map runs to the screen's edge on purpose; everything else fades out under the dock.
  const overMap = location.pathname.startsWith('/atlas') || matchPath('/journey/:id', location.pathname) !== null

  const renderItem = (item: NavItemDef) => {
    const { id, label, icon: Icon } = item
    const active = isActive(item)
    const shortLabel = id === 'dashboard' ? t('dashboard.mobile.trips')
      : id === 'collections' ? t('dashboard.mobile.places') : label
    // Fixed sizes per slot (demo): the dashboard grid is 18/2.1, every other
    // slot 21/1.9 — independent of the active state.
    const dash = id === 'dashboard'
    return (
      <button
        key={id}
        type="button"
        onClick={() => open(item)}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        className="m-dock-item"
      >
        <span className="m-dock-symbol"><Icon size={dash ? 18 : 21} strokeWidth={dash ? 2.1 : 1.9} /></span>
        <span className={`m-dock-label${dash ? ' capitalize' : ''}`}>{shortLabel}</span>
      </button>
    )
  }

  return (
    <>
      {hasMore && (
        <MSheet open={moreOpen} covered={!moreOpen} onClose={() => setMoreOpen(false)} variant="bottom" dimTransparent ariaLabel={t('mobileNav.more')}>
          <div className="min-h-0 divide-y divide-[color:var(--m-rowbr)] overflow-y-auto overscroll-contain px-2 py-2">
            {moreItems.map(item => (
              <MMenuRow
                key={item.id}
                icon={item.icon}
                label={item.label}
                current={isActive(item)}
                disabled={!moreOpen}
                onClick={() => { setMoreOpen(false); open(item) }}
              />
            ))}
          </div>
        </MSheet>
      )}

      {!overMap && <MDockScrim />}
      <nav aria-label={t('mobileNav.navigation')} className="m-dock-vt m-labelled-dock fixed inset-x-4 z-40 flex h-[62px] items-center rounded-[24px] border border-[color:var(--m-gbr)] bg-[color:var(--m-dock)] px-2 backdrop-blur-[24px] bottom-[calc(env(safe-area-inset-bottom,0px)+12px)]">
        <div className="flex min-w-0 flex-1 items-center justify-around">{left.map(renderItem)}</div>

        {logoSlot ? (
          <span aria-hidden="true" className="mx-2 flex h-14 w-14 flex-none items-center justify-center rounded-full bg-[color:var(--m-ic)] opacity-70">
            <img src="/icons/icon-dark.svg" alt="" className="block h-6 w-6 opacity-75 dark:hidden" />
            <img src="/icons/icon-white.svg" alt="" className="hidden h-6 w-6 opacity-75 dark:block" />
          </span>
        ) : screenFabSlot ? (
          // Same box as MFab (56px, flex-none, mx-2) so both tab groups keep
          // sitting symmetrically around the centre in every dock configuration.
          <span aria-hidden="true" className="mx-2 h-14 w-14 flex-none" />
        ) : (
          <MFab onClick={create.run} ariaLabel={create.label} className="mx-2">
            {searchFab
              ? <Search size={24} strokeWidth={2.4} />
              : create.upload
                ? <Upload size={23} strokeWidth={2.4} />
                : <Plus size={26} strokeWidth={2.4} />}
          </MFab>
        )}

        <div className="flex min-w-0 flex-1 items-center justify-around">
          {right.map(renderItem)}
          {hasMore && (
            <button
              type="button"
              onClick={() => setMoreOpen(v => !v)}
              aria-label={t('mobileNav.more')}
              aria-expanded={moreOpen}
              aria-haspopup="dialog"
              aria-current={moreActive ? 'page' : undefined}
              className="m-dock-item"
            >
              <span className="m-dock-symbol"><MoreHorizontal size={21} strokeWidth={1.9} /></span>
              <span className="m-dock-label">{t('mobileNav.more')}</span>
            </button>
          )}
        </div>
      </nav>
    </>
  )
}
