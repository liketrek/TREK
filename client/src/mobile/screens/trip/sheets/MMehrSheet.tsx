import { Settings2, Sparkles } from 'lucide-react'
import { useState } from 'react'
import MSheet from '../../../components/MSheet'
import MMenuRow from '../../../components/MMenuRow'
import { edgeFadeClass, useEdgeFade } from '../../../components/useEdgeFade'
import type { MTripSheetsProps } from '../MTripShell'
import { dockTabIds } from '../dockTabs'
import { useIsWide } from '../../../../hooks/sizeClass'
import { useTranslation } from '../../../../i18n'
import { useAssistantAsk } from '../../../../components/Assistant/useAssistantAsk'
import { useAssistantHints } from '../../../../components/Assistant/useAssistantHints'

export default function MMehrSheet({ planner, shell }: MTripSheetsProps) {
  const { t } = useTranslation()
  const open = shell.sheet?.id === 'mehr'
  const assistant = useAssistantAsk(planner.tripId)
  const hints = useAssistantHints(planner.tripId, { withStays: false })
  const [list, setList] = useState<HTMLDivElement | null>(null)
  const fade = useEdgeFade(list, 'y')

  const mobileTabs = planner.TRIP_TABS.filter(tab => !tab.desktopOnly)
  const wide = useIsWide()
  const docked = dockTabIds(new Set(mobileTabs.map(tab => tab.id)))
  const overflowTabs = wide ? [] : mobileTabs.filter(tab => !docked.has(tab.id))

  return (
    <MSheet open={open} covered={!open} onClose={shell.closeSheet} variant="bottom" dimTransparent wideWidth="compact" wideAnchor="rail-foot" ariaLabel={t('mobileTrip.more')}>
      <div ref={setList} className={`min-h-0 divide-y divide-[color:var(--m-rowbr)] overflow-y-auto overscroll-contain px-2 py-2 ${edgeFadeClass(fade, 'y')}`}>
        {overflowTabs.map(tab => (
          <MMenuRow
            key={tab.id}
            icon={tab.icon}
            label={tab.label}
            disabled={!open}
            onClick={() => {
              shell.closeSheet()
              shell.setTrTab(tab.id)
            }}
          />
        ))}
        {assistant.available && (
          <MMenuRow
            icon={Sparkles}
            label={t('assistant.mobile.tile')}
            value={hints.unseenWarn > 0 ? hints.unseenWarn : undefined}
            valueLabel={t('assistant.mobile.tileHints', { count: hints.unseenWarn })}
            disabled={!open}
            onClick={() => {
              shell.closeSheet()
              hints.markWarnsSeen()
              assistant.open()
            }}
          />
        )}
        <MMenuRow
          icon={Settings2}
          label={t('trip.settings.title')}
          disabled={!open}
          onClick={() => shell.openSheet('members')}
        />
      </div>
    </MSheet>
  )
}
