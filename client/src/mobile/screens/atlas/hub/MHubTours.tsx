import { ArrowDownRight, ArrowUpRight, Footprints, ListOrdered, Mountain } from 'lucide-react';
import React from 'react';
import {
  ActivityStatusLine,
  BasisBadges,
  UncountedBadges,
} from '../../../../components/Atlas/tourActivity/tourActivityParts';
import {
  distanceReading,
  heightReading,
  periodLabel,
  typeIcon,
  typeLabel,
  useDistanceUnit,
} from '../../../../components/Atlas/tourActivity/tourActivityReading';
import { TourActivityStatsDialog } from '../../../../components/Atlas/tourActivity/TourActivityStatsDialog';
import { splitMeasure } from '../../../../components/Atlas/tourActivity/tourActivityStatsModel';
import { useTourActivityStats } from '../../../../components/Atlas/tourActivity/useTourActivityStats';
import type { AtlasGlobeState } from '../../../../pages/atlas/useAtlasGlobe';
import MChip from '../../../components/MChip';
import MChipStrip from '../../../components/MChipStrip';
import { M_CARD, M_INNER, MHubAction, MHubEmpty, MHubHero, MHubSection, MHubTiles } from './mHubKit';

/** Tours on the phone: the distance large, tours, climb and descent as three tiles, every type as a row with its bar. */
export default function MHubTours({ s }: { s: AtlasGlobeState }): React.ReactElement {
  const stats = useTourActivityStats(true);
  const unit = useDistanceUnit();
  const [open, setOpen] = React.useState(false);
  const summary = stats.summary;
  const t = s.t;
  // The period and the kind of tour as two rows of small chips: the desktop's
  // pickers would open a list over a phone sheet for a choice of a few words.
  const filters = (
    <div className="-mx-4 flex flex-col gap-2">
      <MChipStrip label={t('tours.stats.period')} className="gap-1.5 px-4">
        {stats.periods.map((p) => (
          <MChip key={p} pressable active={stats.period === p} onClick={() => stats.setPeriod(p)}>
            {periodLabel(p, t)}
          </MChip>
        ))}
      </MChipStrip>
      {stats.types.length > 1 && (
        <MChipStrip label={t('tours.filter.type')} className="gap-1.5 px-4">
          {stats.types.map((type) => {
            const Icon = typeIcon(type);
            return (
              <MChip key={type} pressable active={stats.type === type} onClick={() => stats.setType(type)}>
                <Icon size={12} strokeWidth={2.2} /> {typeLabel(type, t)}
              </MChip>
            );
          })}
        </MChipStrip>
      )}
    </div>
  );

  if (!summary) {
    return (
      <div className="flex flex-col gap-4">
        {filters}
        <div className={`${M_CARD} px-4 py-5`}>
          <ActivityStatusLine stats={stats} />
        </div>
      </div>
    );
  }
  const totals = summary.totals;
  if (totals.count === 0) {
    return (
      <div className="flex flex-col gap-4">
        {filters}
        <MHubEmpty Icon={Mountain} title={t(stats.data?.entries.length ? 'tours.stats.none' : 'tours.stats.empty')} />
      </div>
    );
  }

  const distance = distanceReading(totals, unit);
  const hero = distance ? splitMeasure(distance.text) : { value: String(totals.count), unit: '' };
  const ascent = heightReading(totals.ascentM, unit);
  const descent = heightReading(totals.descentM, unit);
  const types = summary.types;
  const maxKm = Math.max(1e-9, ...types.map((x) => x.distanceKm.value ?? 0));
  const uncounted = stats.data?.uncounted ?? { unassigned: 0, undated: 0 };

  return (
    <div className="flex flex-col gap-4">
      {filters}
      <MHubHero value={hero.value} unit={hero.unit || undefined}>
        <div className="flex flex-wrap items-center gap-1.5">
          <BasisBadges byBasis={totals.byBasis} />
        </div>
      </MHubHero>
      <MHubTiles
        cols={3}
        tiles={[
          { Icon: Footprints, value: totals.count, label: t('tours.mode.tours') },
          { Icon: ArrowUpRight, value: ascent?.text ?? '0', label: t('tours.detail.ascent') },
          { Icon: ArrowDownRight, value: descent?.text ?? '0', label: t('tours.detail.descent') },
        ]}
      />
      {stats.type === 'all' && types.length > 0 && (
        <MHubSection title={t('atlas.globe.byType')} meta={types.length}>
          <div className={`${M_CARD} flex flex-col gap-1 p-1.5`}>
            {types.map((x) => {
              const Icon = typeIcon(x.type);
              const d = distanceReading(x, unit);
              return (
                <div key={x.type} className={`${M_INNER} flex flex-col gap-2 px-3 py-3`}>
                  <div className="flex items-center gap-3">
                    <span className="grid size-9 flex-none place-items-center rounded-full bg-[color:var(--m-ic)] text-m-muted">
                      <Icon size={16} strokeWidth={1.9} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body font-semibold text-m-ink">{typeLabel(x.type, t)}</span>
                      <span className="block text-caption tabular-nums text-m-muted">
                        {t('atlas.globe.tourCount', { count: x.count })}
                      </span>
                    </span>
                    <span className="text-body font-bold tabular-nums text-m-ink">{d?.text ?? ''}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[color:var(--m-ic)]">
                    <div
                      className="h-full rounded-full bg-m-act"
                      style={{ width: `${Math.max(4, ((x.distanceKm.value ?? 0) / maxKm) * 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </MHubSection>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <UncountedBadges upcoming={summary.upcoming} {...uncounted} />
      </div>
      {summary.done.length > 0 && (
        <MHubAction Icon={ListOrdered} onClick={() => setOpen(true)}>
          {t('tours.stats.showTours')}
        </MHubAction>
      )}
      <TourActivityStatsDialog stats={stats} open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
