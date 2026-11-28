import { Briefcase, Building2, CalendarDays, ChevronRight, Flame, Map as MapIcon, MapPin, Plane } from 'lucide-react';
import React from 'react';
import { useNavigate } from 'react-router';
import { fs } from '../../components/shared/DialogShell';
import { HUB_CARD, HubBar, HubDawarichEntry, HubHero, HubTiles, type HubTileData } from './atlasHubKit';
import { WORLD_COUNTRIES, continentCounts } from './atlasHubModel';
import type { AtlasGlobeState } from './useAtlasGlobe';

const CARD = HUB_CARD;

/**
 * The Atlas numbers: one large figure (countries, with the share of the world),
 * the continents as a small bar chart, the rest as a quiet list, and the next
 * trip counting down.
 */
export default function AtlasGlobeOverview({ s }: { s: AtlasGlobeState }): React.ReactElement {
  const navigate = useNavigate();
  const d = s.data;
  const st = d?.stats;
  const countries = s.totals.countries;
  const share = Math.min(1, countries / WORLD_COUNTRIES);
  const planned = (st?.totalCountriesPlanned ?? 0) + (st?.totalCountriesIdea ?? 0);
  const continents = continentCounts(d);
  const maxC = Math.max(1, ...continents.map((c) => c.n));
  // The server also sends how many days are left, which the shared type does not list yet.
  const next = d?.nextTrip as { id: number; title: string; daysUntil?: number } | null | undefined;

  const figures: HubTileData[] = [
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
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-[1fr_1.45fr]">
      {/* The headline: countries and how much of the world that is. */}
      <HubHero value={countries} unit={s.t('atlas.countries', { count: countries })}>
        <HubBar share={share} />
        <div className="mt-2 flex items-center justify-between text-content-muted" style={fs(12, 'caption')}>
          <span>{s.t('atlas.globe.worldShare', { share: Math.round(share * 100) })}</span>
          {planned > 0 && (
            <span>
              +{planned} {s.t('atlas.planned')}
            </span>
          )}
        </div>
      </HubHero>

      {/* Continents as a small bar chart. */}
      <div className={`${CARD} flex flex-col px-5 py-4`}>
        <div className="flex items-baseline justify-between">
          <span className="font-semibold text-content" style={fs(13.5, 'body')}>
            {s.t('atlas.globe.continents')}
          </span>
          <span className="tabular-nums text-content-muted" style={fs(12, 'caption')}>
            {s.totals.continents} / {continents.length}
          </span>
        </div>
        <div className="mt-3 flex flex-1 items-end gap-2">
          {continents.map((c) => (
            <div key={c.name} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
              <span className="tabular-nums text-content-secondary" style={fs(11, 'caption')}>
                {c.n || ''}
              </span>
              <div className="flex h-16 w-full items-end">
                <div
                  className={`w-full rounded-t-[6px] transition-[height] duration-700 ${c.n ? 'bg-accent' : 'bg-surface-tertiary'}`}
                  style={{
                    height: `${c.n ? Math.max(12, (c.n / maxC) * 100) : 8}%`,
                    opacity: c.n ? 0.35 + 0.65 * (c.n / maxC) : 1,
                  }}
                />
              </div>
              <span
                className="w-full truncate text-center text-content-muted"
                style={fs(10, 'caption')}
                title={s.t(c.key)}
              >
                {s.t(c.key)}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Everything else, quietly. */}
      <HubTiles tiles={figures} className="sm:col-span-2" />

      {s.dawarichEnabled && (
        <div className="sm:col-span-2">
          <HubDawarichEntry
            title={s.t('atlas.globe.dawarichCountries')}
            hint={s.t('atlas.globe.dawarichCountriesHint')}
            onClick={() => s.openDawarich('countries')}
          />
        </div>
      )}

      {next && (
        <button
          type="button"
          onClick={() => navigate(`/trips/${next.id}`)}
          className={`${CARD} group flex items-center gap-4 px-5 py-4 text-start transition-colors hover:bg-surface-hover sm:col-span-2`}
        >
          {typeof next.daysUntil === 'number' && (
            <span className="flex flex-none flex-col items-center rounded-[14px] bg-accent px-3.5 py-2 text-accent-text">
              <span className="font-bold tabular-nums leading-none" style={fs(22, 'title')}>
                {next.daysUntil}
              </span>
              <span style={fs(10, 'caption')}>{s.t('atlas.daysLeft')}</span>
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block text-content-muted" style={fs(11.5, 'caption')}>
              {s.t('atlas.nextTrip')}
            </span>
            <span className="block truncate font-semibold text-content" style={fs(16, 'subtitle')}>
              {next.title}
            </span>
          </span>
          <ChevronRight size={18} className="text-content-faint transition-transform group-hover:translate-x-0.5" />
        </button>
      )}
    </div>
  );
}
