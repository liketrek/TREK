import { ChevronRight, Flag, Globe2, Layers, Map as MapIcon, Plane, Users, X } from 'lucide-react';
import React from 'react';
import BadgeMedal from '../../../../components/AtlasGlobe/BadgeMedal';
import { fs } from '../../../../components/shared/DialogShell';
import { medalLabel } from '../../../../pages/atlas/atlasHubModel';
import type { AtlasGlobeState } from '../../../../pages/atlas/useAtlasGlobe';
import MIconBtn from '../../../components/MIconBtn';
import MSheet from '../../../components/MSheet';
import MToggle from '../../../components/MToggle';
import { M_CARD, M_INNER, MHubAction, MHubEmpty, MHubSection, MHubTiles } from './mHubKit';

/** Gold, silver and bronze for the first three places. */
const PODIUM = ['#f5c542', '#c9d1db', '#d08a4f']; // theme-lint-disable: podium medal colours

function Avatar({
  name,
  url,
  size,
}: {
  name: string;
  url: string | null | undefined;
  size: number;
}): React.ReactElement {
  return url ? (
    <img src={url} alt="" className="flex-none rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <span
      className="grid flex-none place-items-center rounded-full bg-m-act font-bold text-m-actfg"
      style={{ width: size, height: size }}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** The travellers on the phone: being visible as a switch, the ranking as rows, a profile as its own sheet. */
export default function MHubTravellers({ s }: { s: AtlasGlobeState }): React.ReactElement {
  const { loadPeople } = s;
  React.useEffect(() => {
    loadPeople();
  }, [loadPeople]);
  const rows = s.ranking;
  return (
    <div className="flex flex-col gap-4">
      <div className={`${M_CARD} flex items-center gap-3 px-4 py-3.5`}>
        <span className="min-w-0 flex-1 text-body font-semibold text-m-ink">{s.t('atlas.globe.visibleToOthers')}</span>
        <MToggle
          checked={!s.hidden}
          onChange={() => s.setHidden(!s.hidden)}
          ariaLabel={s.t('atlas.globe.visibleToOthers')}
        />
      </div>
      {!rows ? null : rows.length <= 1 ? (
        <MHubEmpty Icon={Users} title={s.t('atlas.globe.noTravellers')} />
      ) : (
        <MHubSection title={s.t('atlas.globe.ranking')} meta={rows.length}>
          <ol className={`${M_CARD} m-0 flex list-none flex-col gap-1 p-1.5`}>
            {rows.map((p, i) => {
              const isMe = p.id === s.me?.id;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={isMe}
                    onClick={() => s.setProfileId(p.id)}
                    className={`${M_INNER} flex w-full items-center gap-3 px-3 py-2.5 text-start ${isMe ? 'bg-[color:var(--m-ic)]' : 'active:opacity-80'}`}
                  >
                    <span
                      className={`grid size-7 flex-none place-items-center rounded-full text-caption font-bold tabular-nums ${i < 3 ? 'text-m-ink' : 'text-m-faint'}`}
                      style={
                        i < 3
                          ? {
                              background: `color-mix(in srgb, ${PODIUM[i]} 30%, transparent)`,
                              boxShadow: `inset 0 0 0 1.5px ${PODIUM[i]}`,
                            }
                          : undefined
                      }
                    >
                      {i + 1}
                    </span>
                    <Avatar name={p.username} url={p.avatar_url} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-body font-semibold text-m-ink">{p.username}</span>
                        {isMe && (
                          <span
                            className="flex-none rounded-full bg-m-act px-1.5 py-px font-bold text-m-actfg"
                            style={fs(10, 'caption')}
                          >
                            {s.t('atlas.globe.you')}
                          </span>
                        )}
                      </span>
                      <span className="flex items-center gap-2.5 text-caption tabular-nums text-m-muted">
                        <span className="inline-flex items-center gap-1">
                          <Globe2 size={11} /> {p.continents}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapIcon size={11} /> {p.regions}
                        </span>
                      </span>
                    </span>
                    <span className="flex w-12 flex-none flex-col items-end">
                      <span className="text-subtitle font-bold tabular-nums leading-none text-m-ink">
                        {p.countries}
                      </span>
                      <span className="mt-0.5 text-m-muted" style={fs(10, 'caption')}>
                        {s.t('atlas.countries')}
                      </span>
                    </span>
                    <ChevronRight
                      size={16}
                      className={`flex-none text-m-faint ${isMe ? 'invisible' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                </li>
              );
            })}
          </ol>
        </MHubSection>
      )}
      <MSheet
        open={!!s.profile}
        onClose={() => s.setProfileId(null)}
        variant="bottom"
        ariaLabel={s.profile?.username ?? ''}
      >
        {s.profile && <ProfileSheet s={s} />}
      </MSheet>
    </div>
  );
}

function ProfileSheet({ s }: { s: AtlasGlobeState }): React.ReactElement | null {
  const p = s.profile;
  if (!p) return null;
  return (
    <div className="flex min-h-0 flex-col overflow-y-auto px-5 pb-6 pt-5">
      <div className="flex items-center gap-3">
        <Avatar name={p.username} url={p.avatar_url} size={52} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-title font-bold text-m-ink">{p.username}</div>
          <div className="text-caption text-m-muted">
            {s.t('atlas.globe.collected', { earned: p.badges.length, total: s.badges.length })}
          </div>
        </div>
        <MIconBtn variant="neutral" size={34} ariaLabel={s.t('common.close')} onClick={() => s.setProfileId(null)}>
          <X size={17} />
        </MIconBtn>
      </div>
      <div className="mt-4">
        <MHubTiles
          tiles={[
            { Icon: Flag, value: p.countries, label: s.t('atlas.countries') },
            { Icon: Globe2, value: p.continents, label: s.t('atlas.globe.continents') },
            { Icon: MapIcon, value: p.regions, label: s.t('atlas.regions') },
            { Icon: Plane, value: `${Math.round(p.flightKm / 1000)}k`, label: s.t('atlas.globe.flightKm') },
          ]}
        />
      </div>
      <div className="mt-4">
        {p.badges.length ? (
          <MHubSection title={s.t('atlas.globe.badges')} meta={p.badges.length}>
            <div className={`${M_CARD} grid grid-cols-3 gap-1 p-2`}>
              {p.badges.map((b) => {
                const params: Record<string, string | number> = { ...(b.params ?? {}) };
                if (typeof params.country === 'string')
                  params.country = s.resolveName(params.country) || params.country;
                return (
                  <div key={b.id} className="flex flex-col items-center gap-1 px-1 py-2 text-center">
                    <BadgeMedal
                      id={`mp${p.id}-${b.id}`}
                      motif={b.motif}
                      tier={b.tier}
                      earned
                      size={68}
                      label={medalLabel({ motif: b.motif, target: b.target, current: b.target })}
                    />
                    <span className="line-clamp-2 text-caption font-semibold leading-tight text-m-ink">
                      {s.t(b.titleKey, params)}
                    </span>
                  </div>
                );
              })}
            </div>
          </MHubSection>
        ) : (
          <MHubEmpty Icon={Users} title={s.t('atlas.globe.noBadgesYet')} />
        )}
      </div>
      <div className="mt-5">
        <MHubAction
          Icon={Layers}
          onClick={() => {
            s.setProfileId(null);
            s.startCompare(p);
          }}
        >
          {s.t('atlas.globe.compareOnGlobe')}
        </MHubAction>
      </div>
    </div>
  );
}
