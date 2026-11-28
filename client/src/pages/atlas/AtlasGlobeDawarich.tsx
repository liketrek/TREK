import { DAWARICH_BUCKET_MATCH_MIN_MINUTES, DAWARICH_BUCKET_MATCH_RADIUS_M } from '@trek/shared';
import {
  Building2,
  CalendarDays,
  Check,
  Globe2,
  Hourglass,
  Info,
  Loader2,
  MapPin,
  RefreshCw,
  Star,
} from 'lucide-react';
import React from 'react';
import { cityLine, countryLabel, formatDistance } from '../../components/Dawarich/dawarichAtlasModel';
import { formatDuration } from '../../components/Dawarich/dawarichSuggestionModel';
import { useDawarichAtlas, type DawarichAtlasState } from '../../components/Dawarich/useDawarichAtlas';
import CountryFlag from '../../components/shared/CountryFlag';
import { fs } from '../../components/shared/DialogShell';
import { HUB_CARD, HubEmpty, HubGhost, HubPill, HubPrimary, HubRow, HubRows } from './atlasHubKit';
import type { AtlasGlobeState } from './useAtlasGlobe';

/** What Dawarich offers for one question, built once for the desktop tab; the phone builds its own rows. */
export function dawarichNotes(d: DawarichAtlasState, t: AtlasGlobeState['t']): string[] {
  if (d.tab === 'wishes') {
    return [
      d.scan && d.scan.skippedWithoutCoordinates > 0
        ? t('dawarich.bucket.skipped', { count: d.scan.skippedWithoutCoordinates })
        : null,
      d.scan?.truncated ? t('dawarich.bucket.truncated') : null,
      t('dawarich.bucket.rule', { meters: DAWARICH_BUCKET_MATCH_RADIUS_M, count: DAWARICH_BUCKET_MATCH_MIN_MINUTES }),
    ].filter((n): n is string => !!n);
  }
  return [
    d.countries && d.countries.unresolved.length > 0
      ? t('dawarich.atlas.unresolved', { names: d.countries.unresolved.join(', ') })
      : null,
    d.countries ? t('dawarich.atlas.window') : null,
  ].filter((n): n is string => !!n);
}

/**
 * Dawarich inside the Atlas hub (addon): which wishes the recordings reached,
 * which countries they went through. Every answer is an offer to tick, and
 * one button writes what is ticked.
 */
export default function AtlasGlobeDawarich({ s }: { s: AtlasGlobeState }): React.ReactElement {
  const d = useDawarichAtlas({ initialTab: s.dawarichSub, onChanged: () => void s.reload() });
  const { setTab } = d;
  // An entry from the wishlist or the numbers asks its own question.
  React.useEffect(() => setTab(s.dawarichSub), [s.dawarichSub, setTab]);
  const t = s.t;
  const wishes = d.tab === 'wishes';
  const segments: Array<['wishes' | 'countries', string, number]> = [
    ['wishes', t('dawarich.atlas.tab.wishes'), d.openMatches.length],
    ['countries', t('dawarich.atlas.tab.countries'), d.offered.length],
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex gap-1 rounded-xl bg-surface-tertiary p-1">
        {segments.map(([k, label, n]) => (
          <button
            key={k}
            type="button"
            onClick={() => d.setTab(k)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 font-medium transition-colors ${d.tab === k ? 'bg-surface-card text-content shadow-sm' : 'text-content-muted hover:text-content'}`}
            style={fs(13, 'body')}
          >
            {k === 'wishes' ? <Star size={14} /> : <Globe2 size={14} />} {label}
            {n > 0 && (
              <span className="rounded-full bg-accent px-1.5 tabular-nums text-accent-text" style={fs(10.5, 'caption')}>
                {n}
              </span>
            )}
          </button>
        ))}
      </div>

      {d.busy ? (
        <div className={`${HUB_CARD} flex items-center gap-3 px-5 py-6 text-content-muted`} style={fs(13, 'body')}>
          <Loader2 size={16} className="animate-spin" />{' '}
          {t(wishes ? 'dawarich.bucket.scanning' : 'dawarich.atlas.loading')}
        </div>
      ) : !d.loaded ? (
        <HubEmpty
          Icon={wishes ? Star : Globe2}
          title={t(wishes ? 'dawarich.bucket.title' : 'dawarich.atlas.title')}
          hint={t(wishes ? 'dawarich.bucket.description' : 'dawarich.atlas.description')}
          action={
            <HubPrimary Icon={RefreshCw} onClick={d.run}>
              {t(wishes ? 'dawarich.bucket.scan' : 'dawarich.atlas.load')}
            </HubPrimary>
          }
        />
      ) : !d.anything ? (
        <HubEmpty
          Icon={wishes ? Star : Globe2}
          title={t(wishes ? 'dawarich.bucket.noMatches' : 'dawarich.atlas.empty')}
          action={
            <HubGhost Icon={RefreshCw} onClick={d.run}>
              {t('dawarich.again')}
            </HubGhost>
          }
        />
      ) : (
        <>
          <HubRows>
            {wishes
              ? d.matches.map((m) => (
                  <Pick
                    key={m.itemId}
                    name={m.name}
                    checked={d.picked.has(m.itemId)}
                    disabled={m.alreadyVisited}
                    onToggle={() => d.togglePicked(m.itemId)}
                    leading={<Star size={15} className="text-warning" />}
                  >
                    {m.alreadyVisited ? (
                      <HubPill tone="var(--success)">
                        <Check size={11} /> {t('dawarich.bucket.alreadyVisited')}
                      </HubPill>
                    ) : m.match ? (
                      <>
                        <HubPill>
                          <MapPin size={11} /> {formatDistance(m.match.distanceMeters, t)}
                        </HubPill>
                        <HubPill>
                          <Hourglass size={11} /> {formatDuration(m.match.minutes, t)}
                        </HubPill>
                        <HubPill>
                          <CalendarDays size={11} />{' '}
                          {new Date(m.match.at).toLocaleDateString(s.language, {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </HubPill>
                      </>
                    ) : (
                      <span className="text-content-faint" style={fs(11.5, 'caption')}>
                        {t('dawarich.bucket.noMatches')}
                      </span>
                    )}
                  </Pick>
                ))
              : d.offered.map((c) => (
                  <Pick
                    key={c.countryCode}
                    name={countryLabel(c.countryCode, c.sourceName, s.language)}
                    checked={d.pickedCountries.has(c.countryCode)}
                    onToggle={() => d.togglePickedCountry(c.countryCode)}
                    leading={<CountryFlag code={c.countryCode} size={18} />}
                  >
                    {c.cities.length > 0 && (
                      <>
                        <HubPill>
                          <Building2 size={11} /> {t('dawarich.atlas.cities', { count: c.cities.length })}
                        </HubPill>
                        <span className="min-w-0 truncate text-content-muted" style={fs(11.5, 'caption')}>
                          {cityLine(c.cities)}
                        </span>
                      </>
                    )}
                  </Pick>
                ))}
          </HubRows>
          <div className={`${HUB_CARD} sticky bottom-0 flex items-center gap-2 px-4 py-3`}>
            <span className="min-w-0 flex-1 truncate text-content-muted" style={fs(12, 'caption')}>
              {d.selected > 0 ? t('dawarich.selected', { count: d.selected }) : ''}
            </span>
            <HubGhost Icon={RefreshCw} onClick={d.run}>
              {t('dawarich.again')}
            </HubGhost>
            <HubPrimary Icon={Check} disabled={d.selected === 0 || d.writing} onClick={d.confirm}>
              {wishes
                ? t('dawarich.bucket.confirm', { count: d.selected })
                : t('dawarich.atlas.accept', { count: d.selected })}
            </HubPrimary>
          </div>
        </>
      )}

      {d.loaded &&
        dawarichNotes(d, t).map((note) => (
          <p key={note} className="m-0 -mt-2 flex items-start gap-1.5 text-content-faint" style={fs(11.5, 'caption')}>
            <Info size={12} className="mt-0.5 flex-none" /> {note}
          </p>
        ))}
    </div>
  );
}

/** One offer to tick: the whole row is the control. */
function Pick({
  name,
  checked,
  disabled = false,
  onToggle,
  leading,
  children,
}: {
  name: string;
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
  leading: React.ReactNode;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <HubRow muted={disabled} className="!p-0">
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-label={name}
        disabled={disabled}
        onClick={onToggle}
        className="flex w-full items-center gap-3 px-3 py-2.5 text-start"
      >
        <span
          className={`grid size-5 flex-none place-items-center rounded-full border-2 transition-colors ${checked ? 'border-accent bg-accent' : 'border-edge'}`}
        >
          {checked && <Check size={12} strokeWidth={3} className="text-accent-text" />}
        </span>
        <span className="grid size-9 flex-none place-items-center rounded-full bg-surface-card">{leading}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-content" style={fs(13.5, 'body')}>
            {name}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-1">{children}</span>
        </span>
      </button>
    </HubRow>
  );
}
