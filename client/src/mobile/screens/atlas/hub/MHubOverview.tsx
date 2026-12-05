import { ChevronRight } from 'lucide-react';
import React from 'react';
import { useNavigate } from 'react-router';
import { fs } from '../../../../components/shared/DialogShell';
import { continentCounts, overviewFigures, WORLD_COUNTRIES } from '../../../../pages/atlas/atlasHubModel';
import type { AtlasGlobeState } from '../../../../pages/atlas/useAtlasGlobe';
import MProgress from '../../../components/MProgress';
import { M_CARD, MHubDawarichEntry, MHubHero, MHubSection } from './mHubKit';

const STATS_CARD = `${M_CARD} flex flex-col gap-3 px-4 py-4`;
const STAT_LABEL = 'text-caption font-semibold text-m-ink';
const STAT_VALUE = 'text-end text-caption font-bold tabular-nums text-m-ink';

/** Country progress, the next trip, and the atlas figures in reading order. */
export default function MHubOverview({ s }: { s: AtlasGlobeState }): React.ReactElement {
  const navigate = useNavigate();
  const d = s.data;
  const st = d?.stats;
  const countries = s.totals.countries;
  const share = Math.min(1, countries / WORLD_COUNTRIES);
  const planned = (st?.totalCountriesPlanned ?? 0) + (st?.totalCountriesIdea ?? 0);
  const continents = continentCounts(d);
  const maxC = Math.max(1, ...continents.map((c) => c.n));
  const next = d?.nextTrip as { id: number; title: string; daysUntil?: number } | null | undefined;

  return (
    <div className="flex flex-col gap-4">
      <MHubHero value={countries} unit={s.t('atlas.countries', { count: countries })}>
        <MProgress value={share * 100} height={6} />
        <div className="mt-2 flex items-center justify-between text-caption text-m-muted">
          <span>{s.t('atlas.globe.worldShare', { share: Math.round(share * 100) })}</span>
          {planned > 0 && (
            <span>
              +{planned} {s.t('atlas.planned')}
            </span>
          )}
        </div>
      </MHubHero>

      {next && (
        <button
          type="button"
          onClick={() => navigate(`/trips/${next.id}`)}
          className={`${M_CARD} flex items-center gap-3.5 px-4 py-3.5 text-start active:opacity-80`}
        >
          {typeof next.daysUntil === 'number' && (
            <span className="flex flex-none flex-col items-center rounded-[14px] bg-m-act px-3 py-1.5 text-m-actfg">
              <span className="text-subtitle font-bold tabular-nums leading-none">{next.daysUntil}</span>
              <span className="font-semibold" style={fs(10, 'caption')}>
                {s.t('atlas.daysLeft')}
              </span>
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block text-caption text-m-muted">{s.t('atlas.nextTrip')}</span>
            <span className="block truncate text-body font-bold text-m-ink">{next.title}</span>
          </span>
          <ChevronRight size={18} className="text-m-faint" />
        </button>
      )}

      <MHubSection title={s.t('atlas.globe.continents')} meta={`${s.totals.continents} / ${continents.length}`}>
        <div className={STATS_CARD}>
          {continents.map((c) => (
            <div key={c.name} className="flex items-center gap-3">
              <span className={`w-[38%] truncate ${STAT_LABEL}`}>{s.t(c.key)}</span>
              <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-[color:var(--m-ic)]">
                <div
                  className="h-full rounded-full bg-m-act transition-[width] duration-700"
                  style={{ width: `${c.n ? Math.max(6, (c.n / maxC) * 100) : 0}%` }}
                />
              </div>
              <span className={`w-6 ${STAT_VALUE}`}>{c.n}</span>
            </div>
          ))}
        </div>
      </MHubSection>

      {s.dawarichEnabled && (
        <MHubDawarichEntry
          title={s.t('atlas.globe.dawarichCountries')}
          hint={s.t('atlas.globe.dawarichCountriesHint')}
          onClick={() => s.openDawarich('countries')}
        />
      )}

      <dl className={`m-0 ${STATS_CARD}`}>
        {overviewFigures(s.t, s.totals.regions, d).map(({ label, value }) => (
          <div key={label} className="flex items-center justify-between gap-3">
            <dt className={`min-w-0 break-words ${STAT_LABEL}`}>{label}</dt>
            <dd className={`m-0 shrink-0 ${STAT_VALUE}`}>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
