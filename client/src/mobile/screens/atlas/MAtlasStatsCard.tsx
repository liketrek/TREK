import type { GlobeStat } from '../../../components/AtlasGlobe/GlobeStatsBar'

/** The five figures the phone card has room for, in this order when they exist. */
const PHONE_KEYS = ['countries', 'continents', 'regions', 'badges', 'wishlist']

/**
 * Floating stats card above the bottom nav, in the same liquid glass as the
 * search on top: five columns, a large number over
 * a small caps label, as the phone Atlas has always shown them. Each column
 * opens what it counts (the hub's numbers, badges or wishlist).
 */
export default function MAtlasStatsCard({ stats }: { stats: GlobeStat[] }) {
  const cols = PHONE_KEYS.map((k) => stats.find((st) => st.key === k)).filter((st): st is GlobeStat => !!st)
  return (
    <div className="m-bar-x absolute bottom-[calc(var(--bottom-nav-h,84px)+16px)] z-[5] wide:mx-auto wide:max-w-[720px]">
      <div className="ag-liquid flex w-full rounded-[22px] px-2 py-[12px]">
        {cols.map((st) => (
          <button key={st.key} type="button" onClick={st.onClick} className="min-w-0 flex-1 rounded-[14px] px-0.5 py-0.5 text-center active:bg-surface-hover">
            <div className="text-[1.375rem] font-extrabold leading-none tabular-nums text-content">{st.value}</div>
            <div className="mt-1 truncate font-geist text-[0.53125rem] font-bold uppercase tracking-[.06em] text-content-muted">{st.label}</div>
          </button>
        ))}
      </div>
    </div>
  )
}
