import { ChevronRight, Globe2 } from 'lucide-react'
import { useId } from 'react'
import type { GlobeStat } from '../../../components/AtlasGlobe/GlobeStatsBar'
import { WORLD_COUNTRIES } from '../../../pages/atlas/atlasHubModel'
import type { AtlasGlobeState } from '../../../pages/atlas/useAtlasGlobe'

const SUMMARY_KEYS = ['countries', 'continents', 'regions', 'badges', 'wishlist']

/**
 * Floating stats card above the bottom nav, in the same liquid glass as the
 * search on top. At wide widths there is room for the five figures. Each
 * column
 * opens what it counts (the hub's numbers, badges or wishlist).
 */
export default function MAtlasStatsCard({ stats }: { stats: GlobeStat[] }) {
  const cols = SUMMARY_KEYS.map((k) => stats.find((st) => st.key === k)).filter((st): st is GlobeStat => !!st)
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

export function MAtlasProgressCard({ s }: { s: AtlasGlobeState }) {
  const descriptionId = useId()
  return (
    <div className="m-bar-x absolute bottom-[calc(var(--bottom-nav-h,84px)+12px)] z-[5]">
      <button
        type="button"
        className="ag-liquid flex min-h-14 w-full items-center gap-2.5 rounded-[18px] px-3 py-1.5 text-start text-content"
        aria-label={s.t('atlas.globe.hub')}
        aria-describedby={s.data ? descriptionId : undefined}
        aria-haspopup="dialog"
        aria-expanded={s.passportOpen}
        data-atlas-badges-btn
        onClick={() => s.openPassport(s.passportTab)}
      >
        <span className="grid size-9 flex-none place-items-center rounded-xl bg-surface-hover" aria-hidden>
          <Globe2 size={18} />
        </span>
        <span className="min-w-0 flex-1 text-control font-semibold">{s.t('atlas.globe.hub')}</span>
        {s.data && (
          <span id={descriptionId} className="flex min-w-0 flex-col text-end">
            <span className="text-control font-semibold tabular-nums">{s.totals.countries} / {WORLD_COUNTRIES}</span>
            <span className="text-caption text-content-muted">{s.t('atlas.visitedCountries')}</span>
          </span>
        )}
        <ChevronRight size={16} className="flex-none text-content-muted rtl:rotate-180" aria-hidden />
      </button>
    </div>
  )
}
