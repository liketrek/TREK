import { ArrowLeft, Globe2, Layers } from 'lucide-react';
import React from 'react';
import BadgeMedal from '../../components/AtlasGlobe/BadgeMedal';
import { DialogHeader, DialogShell, DialogTile, NEUTRAL_TINT, fs } from '../../components/shared/DialogShell';
import AtlasGlobeBadges from './AtlasGlobeBadges';
import AtlasGlobeDawarich from './AtlasGlobeDawarich';
import AtlasGlobeOverview from './AtlasGlobeOverview';
import AtlasGlobeTours from './AtlasGlobeTours';
import AtlasGlobeTravellers from './AtlasGlobeTravellers';
import AtlasGlobeWishlist from './AtlasGlobeWishlist';
import { medalLabel } from './atlasHubModel';
import type { AtlasGlobeState, AtlasHubTab } from './useAtlasGlobe';
import { useHubTabs } from './useHubTabs';

/** The Passport: badges as glass medals, and the other travellers of this instance. */
export default function AtlasGlobePassport({ s }: { s: AtlasGlobeState }): React.ReactElement | null {
  const tab = s.passportTab;
  const hubTabs = useHubTabs(s);
  const setTab = s.setPassportTab;
  if (!s.passportOpen) return null;
  const earned = s.badges.filter((b) => b.earned).length;
  const tabs = hubTabs.map((e): [AtlasHubTab, string] => [e.tab, e.label]);

  return (
    <DialogShell
      onClose={() => s.setPassportOpen(false)}
      labelledBy={PASSPORT_TITLE}
      width="wide"
      header={
        <DialogHeader
          tile={
            <DialogTile>
              <Globe2 size={20} strokeWidth={1.9} />
            </DialogTile>
          }
          tint={NEUTRAL_TINT}
          labelId={PASSPORT_TITLE}
          onClose={() => s.setPassportOpen(false)}
          title={s.t('atlas.globe.hub')}
          sub={tab === 'badges' ? s.t('atlas.globe.collected', { earned, total: s.badges.length }) : undefined}
        />
      }
    >
      <div
        className="flex flex-none gap-1 self-start overflow-x-auto rounded-xl bg-surface-tertiary p-1"
        style={{ maxWidth: '100%' }}
      >
        {tabs.map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setTab(k);
              s.setProfileId(null);
            }}
            className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${tab === k ? 'bg-surface-card text-content shadow-sm' : 'text-content-muted hover:text-content'}`}
            style={fs(12.5, 'caption')}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'overview' ? (
        <AtlasGlobeOverview s={s} />
      ) : tab === 'wishlist' ? (
        <AtlasGlobeWishlist s={s} />
      ) : tab === 'dawarich' ? (
        <AtlasGlobeDawarich s={s} />
      ) : tab === 'tours' ? (
        <AtlasGlobeTours s={s} />
      ) : tab === 'badges' ? (
        <AtlasGlobeBadges s={s} />
      ) : s.profile ? (
        <TravellerProfile s={s} />
      ) : (
        <AtlasGlobeTravellers s={s} />
      )}
    </DialogShell>
  );
}

const PASSPORT_TITLE = 'atlas-globe-passport-title';

/** Another traveller's page: their numbers, their medals, and the way onto the globe next to yours. */
function TravellerProfile({ s }: { s: AtlasGlobeState }): React.ReactElement | null {
  const p = s.profile;
  if (!p) return null;
  const stat = (value: React.ReactNode, label: string) => (
    <div className="flex flex-col rounded-[14px] border border-edge-faint bg-surface-card px-3 py-2.5">
      <span className="font-semibold tabular-nums text-content" style={fs(20, 'title')}>
        {value}
      </span>
      <span className="text-content-muted" style={fs(11.5, 'caption')}>
        {label}
      </span>
    </div>
  );
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => s.setProfileId(null)}
          className="grid size-8 place-items-center rounded-full text-content-muted hover:bg-surface-hover"
          aria-label={s.t('common.back')}
        >
          <ArrowLeft size={16} />
        </button>
        {p.avatar_url ? (
          <img src={p.avatar_url} alt="" className="size-12 rounded-full object-cover" />
        ) : (
          <span
            className="grid size-12 place-items-center rounded-full font-semibold"
            style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            {p.username.slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold text-content" style={fs(17, 'subtitle')}>
            {p.username}
          </div>
          <div className="text-content-muted" style={fs(12, 'caption')}>
            {s.t('atlas.globe.collected', { earned: p.badges.length, total: s.badges.length })}
          </div>
        </div>
        <button
          type="button"
          onClick={() => s.startCompare(p)}
          className="inline-flex items-center gap-1.5 rounded-[10px] bg-accent px-3.5 py-2 font-medium text-accent-text hover:opacity-90"
          style={fs(13, 'body')}
        >
          <Layers size={14} /> {s.t('atlas.globe.compareOnGlobe')}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stat(p.countries, s.t('atlas.countries'))}
        {stat(p.continents, s.t('atlas.globe.continents'))}
        {stat(p.regions, s.t('atlas.regions'))}
        {stat(`${Math.round(p.flightKm / 1000)}k`, s.t('atlas.globe.flightKm'))}
      </div>
      {p.badges.length ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-4">
          {p.badges.map((b) => {
            const params = { ...(b.params ?? {}) };
            if (typeof params.country === 'string') params.country = s.resolveName(params.country) || params.country;
            const label = medalLabel({ motif: b.motif, target: b.target, current: b.target });
            return (
              <div key={b.id} className="flex flex-col items-center gap-2 text-center">
                <BadgeMedal id={`p${p.id}-${b.id}`} motif={b.motif} tier={b.tier} earned label={label} />
                <span className="font-medium leading-tight text-content" style={fs(12.5, 'caption')}>
                  {s.t(b.titleKey, params)}
                </span>
                {b.year ? (
                  <span className="leading-tight text-content-muted" style={fs(11, 'caption')}>
                    {s.t('atlas.globe.reachedIn', { year: b.year })}
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="py-6 text-center text-content-muted" style={fs(12.5, 'caption')}>
          {s.t('atlas.globe.noBadgesYet')}
        </div>
      )}
    </div>
  );
}
