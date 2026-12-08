import { getIntlLanguage } from '@trek/shared';
import { Check, Globe2, Info, Loader2, RefreshCw, Star } from 'lucide-react';
import React from 'react';
import { cityLine, countryLabel, formatDistance } from '../../../../components/Dawarich/dawarichAtlasModel';
import { formatDuration } from '../../../../components/Dawarich/dawarichSuggestionModel';
import {
  type DawarichAtlasTab,
  dawarichNotes,
  useDawarichAtlas,
} from '../../../../components/Dawarich/useDawarichAtlas';
import CountryFlag from '../../../../components/shared/CountryFlag';
import type { AtlasGlobeState } from '../../../../pages/atlas/useAtlasGlobe';
import MSegmented from '../../../components/MSegmented';
import { M_CARD, M_INNER, MHubAction, MHubEmpty } from './mHubKit';

/**
 * Dawarich on the phone, inside the hub sheet: the two questions as a
 * segmented control, each offer as one tappable row with its facts on a single
 * line, and one full-width button that writes what is ticked.
 */
export default function MHubDawarich({ s }: { s: AtlasGlobeState }): React.ReactElement {
  const d = useDawarichAtlas({ initialTab: s.dawarichSub, onChanged: () => void s.reload() });
  const { setTab } = d;
  React.useEffect(() => setTab(s.dawarichSub), [s.dawarichSub, setTab]);
  const t = s.t;
  const wishes = d.tab === 'wishes';
  const day = (iso: string) =>
    new Date(iso).toLocaleDateString(getIntlLanguage(s.language), { day: 'numeric', month: 'short' });

  return (
    <div className="flex flex-col gap-4">
      <MSegmented<DawarichAtlasTab>
        value={d.tab}
        onChange={d.setTab}
        options={[
          {
            value: 'wishes',
            label: `${t('dawarich.atlas.tab.wishes')}${d.openMatches.length ? ` ${d.openMatches.length}` : ''}`,
          },
          {
            value: 'countries',
            label: `${t('dawarich.atlas.tab.countries')}${d.offered.length ? ` ${d.offered.length}` : ''}`,
          },
        ]}
      />

      {d.busy ? (
        <div className={`${M_CARD} flex items-center justify-center gap-2.5 px-4 py-8 text-body text-m-muted`}>
          <Loader2 size={17} className="animate-spin" />{' '}
          {t(wishes ? 'dawarich.bucket.scanning' : 'dawarich.atlas.loading')}
        </div>
      ) : !d.loaded ? (
        <MHubEmpty
          Icon={wishes ? Star : Globe2}
          title={t(wishes ? 'dawarich.bucket.title' : 'dawarich.atlas.title')}
          hint={t(wishes ? 'dawarich.bucket.description' : 'dawarich.atlas.description')}
          action={
            <MHubAction Icon={RefreshCw} onClick={d.run}>
              {t(wishes ? 'dawarich.bucket.scan' : 'dawarich.atlas.load')}
            </MHubAction>
          }
        />
      ) : !d.anything ? (
        <MHubEmpty
          Icon={wishes ? Star : Globe2}
          title={t(wishes ? 'dawarich.bucket.noMatches' : 'dawarich.atlas.empty')}
          action={
            <MHubAction Icon={RefreshCw} onClick={d.run}>
              {t('dawarich.again')}
            </MHubAction>
          }
        />
      ) : (
        <>
          <div className={`${M_CARD} flex flex-col gap-1 p-1.5`}>
            {wishes
              ? d.matches.map((m) => (
                  <Pick
                    key={m.itemId}
                    name={m.name}
                    checked={d.picked.has(m.itemId)}
                    disabled={m.alreadyVisited}
                    onToggle={() => d.togglePicked(m.itemId)}
                    leading={<Star size={15} style={{ color: 'var(--m-st-pending)' }} />}
                    line={
                      m.alreadyVisited
                        ? t('dawarich.bucket.alreadyVisited')
                        : m.match
                          ? `${day(m.match.at)}, ${formatDuration(m.match.minutes, t)}, ${formatDistance(m.match.distanceMeters, t)}`
                          : t('dawarich.bucket.noMatches')
                    }
                  />
                ))
              : d.offered.map((c) => (
                  <Pick
                    key={c.countryCode}
                    name={countryLabel(c.countryCode, c.sourceName, s.language)}
                    checked={d.pickedCountries.has(c.countryCode)}
                    onToggle={() => d.togglePickedCountry(c.countryCode)}
                    leading={<CountryFlag code={c.countryCode} size={18} />}
                    line={c.cities.length ? cityLine(c.cities) : ''}
                  />
                ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={d.run}
              aria-label={t('dawarich.again')}
              className="grid size-[50px] flex-none place-items-center rounded-[16px] bg-[color:var(--m-ic)] text-m-ink"
            >
              <RefreshCw size={18} />
            </button>
            <div className="min-w-0 flex-1">
              <MHubAction Icon={Check} disabled={d.selected === 0 || d.writing} onClick={d.confirm}>
                {wishes
                  ? t('dawarich.bucket.confirm', { count: d.selected })
                  : t('dawarich.atlas.accept', { count: d.selected })}
              </MHubAction>
            </div>
          </div>
        </>
      )}

      {d.loaded &&
        dawarichNotes(d, t).map((note) => (
          <p key={note} className="m-0 flex items-start gap-1.5 px-1 text-caption text-m-faint">
            <Info size={12} className="mt-0.5 flex-none" /> {note}
          </p>
        ))}
    </div>
  );
}

/** One offer: the whole row ticks it; the facts sit on one line under the name. */
function Pick({
  name,
  line,
  checked,
  disabled = false,
  onToggle,
  leading,
}: {
  name: string;
  line: string;
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
  leading: React.ReactNode;
}): React.ReactElement {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={name}
      disabled={disabled}
      onClick={onToggle}
      className={`${M_INNER} flex w-full items-center gap-3 px-3 py-3 text-start ${disabled ? 'opacity-60' : ''}`}
    >
      <span className="grid size-10 flex-none place-items-center rounded-full bg-[color:var(--m-ic)]">{leading}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-semibold text-m-ink">{name}</span>
        {line && <span className="block truncate text-caption text-m-muted">{line}</span>}
      </span>
      <span
        className={`grid size-6 flex-none place-items-center rounded-full border-2 ${checked || disabled ? 'border-[color:var(--m-act)] bg-m-act text-m-actfg' : 'border-[color:var(--m-checkbr)]'}`}
      >
        {(checked || disabled) && <Check size={13} strokeWidth={3} />}
      </span>
    </button>
  );
}
