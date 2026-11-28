import { ChevronRight, Users } from 'lucide-react';
import React from 'react';
import ToggleSwitch from '../../components/Settings/ToggleSwitch';
import { fs } from '../../components/shared/DialogShell';
import { HUB_CARD, HUB_INSET, HubEmpty, HubSection } from './atlasHubKit';
import type { AtlasGlobeState } from './useAtlasGlobe';

/**
 * Everyone on this instance, ranked by countries. Each row opens the overlay
 * of their map on yours. Your own row is marked; the switch at the top takes
 * you out of everybody else's list.
 */
export default function AtlasGlobeTravellers({ s }: { s: AtlasGlobeState }): React.ReactElement {
  const { loadPeople } = s;
  React.useEffect(() => {
    loadPeople();
  }, [loadPeople]);
  const rows = s.ranking;

  return (
    <div>
      <div className={`${HUB_CARD} mb-5 flex items-center gap-3 px-4 py-3`}>
        <span className="flex-1 text-content" style={fs(13.5, 'body')}>
          {s.t('atlas.globe.visibleToOthers')}
        </span>
        <ToggleSwitch
          on={!s.hidden}
          onToggle={() => s.setHidden(!s.hidden)}
          label={s.t('atlas.globe.visibleToOthers')}
        />
      </div>
      {!rows ? (
        <div className="py-6 text-center text-content-muted" style={fs(12.5, 'caption')}>
          …
        </div>
      ) : rows.length <= 1 ? (
        <HubEmpty Icon={Users} title={s.t('atlas.globe.noTravellers')} />
      ) : (
        <HubSection title={s.t('atlas.globe.ranking')} meta={rows.length}>
          <ol className={`${HUB_CARD} m-0 flex list-none flex-col gap-1.5 p-1.5`}>
            {rows.map((p, i) => {
              const isMe = p.id === s.me?.id;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={isMe}
                    onClick={() => s.setProfileId(p.id)}
                    className={`${HUB_INSET} flex w-full items-center gap-3 px-3 py-2.5 text-start transition-colors ${isMe ? '!border-accent' : 'hover:bg-surface-hover'}`}
                  >
                    <span
                      className="w-6 text-center font-semibold tabular-nums"
                      style={{ color: i < 3 ? 'var(--accent)' : 'var(--text-muted)' }}
                    >
                      {i + 1}
                    </span>
                    {p.avatar_url ? (
                      <img src={p.avatar_url} alt="" className="size-8 rounded-full object-cover" />
                    ) : (
                      <span
                        className="grid size-8 place-items-center rounded-full text-caption font-semibold"
                        style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
                      >
                        {p.username.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span className="min-w-0 flex-1 truncate font-medium text-content" style={fs(13.5, 'body')}>
                      {isMe ? `${p.username} (${s.t('atlas.globe.you')})` : p.username}
                    </span>
                    <Stat value={p.countries} label={s.t('atlas.countries')} />
                    <Stat value={p.continents} label={s.t('atlas.globe.continents')} />
                    <Stat value={p.regions} label={s.t('atlas.regions')} />
                    <Stat value={`${Math.round(p.flightKm / 1000)}k`} label={s.t('atlas.globe.flightKm')} />
                    <ChevronRight
                      size={15}
                      className={`shrink-0 text-content-muted ${isMe ? 'invisible' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                </li>
              );
            })}
          </ol>
        </HubSection>
      )}
    </div>
  );
}

function Stat({ value, label }: { value: React.ReactNode; label: string }): React.ReactElement {
  return (
    <span className="hidden w-[72px] flex-col items-end sm:flex">
      <span className="font-semibold tabular-nums text-content" style={fs(13.5, 'body')}>
        {value}
      </span>
      <span className="text-content-muted" style={fs(10, 'caption')}>
        {label}
      </span>
    </span>
  );
}
