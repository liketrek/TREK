import { ArrowDownRight, ArrowUpRight, Footprints, ListOrdered, Mountain } from 'lucide-react';
import React from 'react';
import {
  ActivityFilters,
  ActivityStatusLine,
  BasisBadges,
  UncountedBadges,
} from '../../components/Atlas/tourActivity/tourActivityParts';
import {
  distanceReading,
  heightReading,
  typeIcon,
  typeLabel,
  useDistanceUnit,
} from '../../components/Atlas/tourActivity/tourActivityReading';
import { TourActivityStatsDialog } from '../../components/Atlas/tourActivity/TourActivityStatsDialog';
import { splitMeasure } from '../../components/Atlas/tourActivity/tourActivityStatsModel';
import { useTourActivityStats } from '../../components/Atlas/tourActivity/useTourActivityStats';
import { fs } from '../../components/shared/DialogShell';
import { InfoDot } from '../../components/Tours/tourParts';
import { HUB_CARD, HUB_INSET, HubEmpty, HubGhost, HubHero, HubSection, HubTiles } from './atlasHubKit';
import type { AtlasGlobeState } from './useAtlasGlobe';

/**
 * Your tours (STA-02) in the Atlas hub, in the same build as Statistics: the
 * distance as the headline, tours, climb and descent as tiles, every tour type
 * as a bar by distance, and the way into the full list where a tour can be
 * left out. Same data and filters as before.
 */
export default function AtlasGlobeTours({ s }: { s: AtlasGlobeState }): React.ReactElement {
  const stats = useTourActivityStats(true);
  const unit = useDistanceUnit();
  const [open, setOpen] = React.useState(false);
  const summary = stats.summary;
  const t = s.t;
  const filters = (
    <div className="flex flex-wrap items-center gap-2">
      <ActivityFilters stats={stats} />
    </div>
  );

  if (!summary) {
    return (
      <div className="flex flex-col gap-4">
        {filters}
        <div className={`${HUB_CARD} px-5 py-6`}>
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
        <HubEmpty Icon={Mountain} title={t(stats.data?.entries.length ? 'tours.stats.none' : 'tours.stats.empty')} />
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
    <div className="flex flex-col gap-5">
      {filters}

      <div className="grid gap-3 sm:grid-cols-[1.2fr_1fr]">
        <HubHero value={hero.value} unit={hero.unit || undefined}>
          <div className="flex flex-wrap items-center gap-1.5">
            <BasisBadges byBasis={totals.byBasis} />
            <InfoDot label={t('tours.stats.title')} description={t('tours.stats.basisInfo')} />
          </div>
        </HubHero>
        <HubTiles
          cols="grid-cols-3 sm:grid-cols-1"
          tiles={[
            { Icon: Footprints, value: totals.count, label: t('tours.mode.tours') },
            { Icon: ArrowUpRight, value: ascent?.text ?? '0', label: t('tours.detail.ascent') },
            { Icon: ArrowDownRight, value: descent?.text ?? '0', label: t('tours.detail.descent') },
          ]}
        />
      </div>

      {stats.type === 'all' && types.length > 0 && (
        <HubSection title={t('atlas.globe.byType')} meta={types.length}>
          <div className={`${HUB_CARD} flex flex-col gap-1.5 p-1.5`}>
            {types.map((x) => {
              const Icon = typeIcon(x.type);
              const d = distanceReading(x, unit);
              const share = (x.distanceKm.value ?? 0) / maxKm;
              return (
                <div key={x.type} className={`${HUB_INSET} flex items-center gap-3 px-3 py-2.5`}>
                  <span className="grid size-9 flex-none place-items-center rounded-full bg-surface-card text-content-secondary">
                    <Icon size={15} strokeWidth={1.9} />
                  </span>
                  <span className="w-28 flex-none">
                    <span className="block truncate font-medium text-content" style={fs(13, 'body')}>
                      {typeLabel(x.type, t)}
                    </span>
                    <span className="block tabular-nums text-content-muted" style={fs(11, 'caption')}>
                      {t('atlas.globe.tourCount', { count: x.count })}
                    </span>
                  </span>
                  <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-card">
                    <div
                      className="h-full rounded-full bg-accent transition-[width] duration-700"
                      style={{ width: `${Math.max(4, share * 100)}%` }}
                    />
                  </div>
                  <span
                    className="w-20 flex-none text-end font-semibold tabular-nums text-content"
                    style={fs(13, 'body')}
                  >
                    {d?.text ?? ''}
                  </span>
                </div>
              );
            })}
          </div>
        </HubSection>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <UncountedBadges upcoming={summary.upcoming} {...uncounted} />
        {summary.done.length > 0 && (
          <span className="ms-auto">
            <HubGhost Icon={ListOrdered} onClick={() => setOpen(true)}>
              {t('tours.stats.showTours')}
            </HubGhost>
          </span>
        )}
      </div>
      <TourActivityStatsDialog stats={stats} open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
