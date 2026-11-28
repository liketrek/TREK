import { Briefcase, Building2, CalendarDays, ChevronRight, Flame, Map as MapIcon, MapPin, Plane } from 'lucide-react';
import React from 'react';
import { useNavigate } from 'react-router';
import { continentCounts, WORLD_COUNTRIES } from '../../../../pages/atlas/atlasHubModel';
import type { AtlasGlobeState } from '../../../../pages/atlas/useAtlasGlobe';
import MProgress from '../../../components/MProgress';
import { M_CARD, MHubDawarichEntry, MHubHero, MHubSection, MHubTiles } from './mHubKit';

/** The numbers on the phone: countries large, continents as rows of bars, the rest as tiles, the next trip at the foot. */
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
              <span className="text-[0.625rem] font-semibold">{s.t('atlas.daysLeft')}</span>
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
        <div className={`${M_CARD} flex flex-col gap-3 px-4 py-4`}>
          {continents.map((c) => (
            <div key={c.name} className="flex items-center gap-3">
              <span className="w-[38%] truncate text-caption font-semibold text-m-ink">{s.t(c.key)}</span>
              <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-[color:var(--m-ic)]">
                <div
                  className="h-full rounded-full bg-m-act transition-[width] duration-700"
                  style={{ width: `${c.n ? Math.max(6, (c.n / maxC) * 100) : 0}%` }}
                />
              </div>
              <span className="w-6 text-end text-caption font-bold tabular-nums text-m-ink">{c.n}</span>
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

      <MHubTiles
        tiles={[
          { Icon: MapIcon, value: s.totals.regions, label: s.t('atlas.regions', { count: s.totals.regions }) },
          { Icon: Briefcase, value: st?.totalTrips ?? 0, label: s.t('atlas.trips', { count: st?.totalTrips ?? 0 }) },
          { Icon: MapPin, value: st?.totalPlaces ?? 0, label: s.t('atlas.places', { count: st?.totalPlaces ?? 0 }) },
          { Icon: Building2, value: st?.totalCities ?? 0, label: s.t('atlas.cities', { count: st?.totalCities ?? 0 }) },
          { Icon: CalendarDays, value: st?.totalDays ?? 0, label: s.t('atlas.days', { count: st?.totalDays ?? 0 }) },
          { Icon: Flame, value: d?.streak ?? 0, label: s.t('atlas.yearsInRow', { count: d?.streak ?? 0 }) },
          {
            Icon: Plane,
            value: d?.tripsThisYear ?? 0,
            label: `${s.t('atlas.tripsIn', { count: d?.tripsThisYear ?? 0 })} ${new Date().getFullYear()}`,
          },
        ]}
      />
    </div>
  );
}
