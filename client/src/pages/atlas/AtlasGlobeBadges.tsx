import { BADGE_CATEGORIES, type Badge } from '@trek/shared';
import { ArrowLeft, CalendarCheck, CheckCircle2, Hourglass, Target, Users } from 'lucide-react';
import React from 'react';
import BadgeMedal, { TIERS } from '../../components/AtlasGlobe/BadgeMedal';
import CountryFlag from '../../components/shared/CountryFlag';
import { fs } from '../../components/shared/DialogShell';
import { HUB_CARD, HubBar, HubGlow, HubPill, HubSection, HubTiles, type HubTileData } from './atlasHubKit';
import { badgeHolders, badgeLadder, formatNum } from './atlasHubModel';
import type { AtlasGlobeState } from './useAtlasGlobe';

/** The number a stepped medal carries under its symbol (5, 10, 25 countries; 3/5 regions; five times round). */
export function medalLabel(b: Pick<Badge, 'motif' | 'target' | 'current'>): string | undefined {
  switch (b.motif) {
    case 'countries':
    case 'continents':
    case 'flights':
    case 'airports':
    case 'streak':
    case 'burst':
    case 'wish':
    case 'islands':
      return String(b.target);
    case 'region':
      return `${b.current}/${b.target}`;
    case 'earth':
      return b.target > 40075 ? `${Math.round(b.target / 40075)}×` : undefined;
    default:
      return undefined;
  }
}

/** Title params with a country code turned into the country's name. */
function badgeParams(s: AtlasGlobeState, b: Badge): Record<string, string | number> {
  const params: Record<string, string | number> = { ...(b.params ?? {}) };
  if (typeof params.country === 'string') params.country = s.resolveName(params.country) || params.country;
  return params;
}

/** Tilts a medal towards the pointer and moves its shine, like a hologram sticker. */
function tilt(e: React.PointerEvent<HTMLElement>, strength = 9): void {
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  const mx = ((e.clientX - r.left) / r.width) * 100;
  const my = ((e.clientY - r.top) / r.height) * 100;
  el.style.setProperty('--mx', `${mx}%`);
  el.style.setProperty('--my', `${my}%`);
  el.style.setProperty('--rx', `${Math.max(-12, Math.min(12, (50 - my) / strength))}deg`);
  el.style.setProperty('--ry', `${Math.max(-12, Math.min(12, (mx - 50) / strength))}deg`);
}

function untilt(e: React.PointerEvent<HTMLElement>): void {
  e.currentTarget.style.setProperty('--rx', '0deg');
  e.currentTarget.style.setProperty('--ry', '0deg');
}

/**
 * The badges of the Atlas hub, by category: each category names how many of
 * its medals are earned; a medal opens its own page with how to get it, when it
 * was reached and by what.
 */
export default function AtlasGlobeBadges({ s }: { s: AtlasGlobeState }): React.ReactElement {
  const [openId, setOpenId] = React.useState<string | null>(null);
  const open = openId ? (s.badges.find((b) => b.id === openId) ?? null) : null;
  if (open) return <BadgeDetail s={s} b={open} onBack={() => setOpenId(null)} onOpen={setOpenId} />;
  return (
    <div className="flex flex-col gap-6">
      {BADGE_CATEGORIES.map((cat) => {
        const list = s.badges.filter((b) => b.category === cat);
        if (!list.length) return null;
        const earned = list.filter((b) => b.earned).length;
        return (
          <section key={cat} className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between border-b border-edge-faint pb-2">
              <h3 className="m-0 font-semibold text-content" style={fs(14.5, 'body')}>
                {s.t(`atlas.badgeCat.${cat}`)}
              </h3>
              <span className="tabular-nums text-content-muted" style={fs(12, 'caption')}>
                {earned} / {list.length}
              </span>
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(124px,1fr))] gap-x-3 gap-y-5">
              {list.map((b) => (
                <MedalTile key={b.id} s={s} b={b} onOpen={() => setOpenId(b.id)} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function MedalTile({ s, b, onOpen }: { s: AtlasGlobeState; b: Badge; onOpen: () => void }): React.ReactElement {
  const params = badgeParams(s, b);
  const sub = b.earned ? (b.year ? String(b.year) : '') : `${formatNum(b.current)} / ${formatNum(b.target)}`;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="ag-medal group flex flex-col items-center gap-2 rounded-[16px] px-1 pb-2 pt-1 text-center transition-colors hover:bg-surface-hover"
      data-earned={b.earned ? '1' : '0'}
      onPointerMove={(e) => tilt(e)}
      onPointerLeave={untilt}
    >
      <span className="ag-medal-body" style={{ width: 104, height: 117 }}>
        <span className="ag-medal-face">
          <BadgeMedal
            id={b.id}
            motif={b.motif}
            tier={b.tier}
            earned={b.earned}
            size={104}
            progress={b.target ? b.current / b.target : 0}
            label={medalLabel(b)}
          />
          <span className="ag-medal-shine" />
        </span>
      </span>
      <span className="line-clamp-2 px-1 font-medium leading-tight text-content" style={fs(12.5, 'caption')}>
        {s.t(b.titleKey, params)}
      </span>
      {sub && (
        <span className="tabular-nums leading-none text-content-muted" style={fs(11, 'caption')}>
          {sub}
        </span>
      )}
    </button>
  );
}

function BadgeDetail({
  s,
  b,
  onBack,
  onOpen,
}: {
  s: AtlasGlobeState;
  b: Badge;
  onBack: () => void;
  onOpen: (id: string) => void;
}): React.ReactElement {
  const params = badgeParams(s, b);
  const share = b.target ? Math.min(1, b.current / b.target) : 0;
  const country = b.country ? s.resolveName(b.country) || b.country : null;
  const metal = TIERS[b.tier][0];
  const { loadPeople, compareEnabled } = s;
  React.useEffect(() => {
    if (compareEnabled) loadPeople();
  }, [compareEnabled, loadPeople]);
  // The other stages of the same series (5, 10, 25 countries ...), in order.
  const ladder = badgeLadder(s.badges, b);
  const holders = compareEnabled ? badgeHolders(s.people, b) : null;
  const tiles: HubTileData[] = [
    { Icon: Target, value: `${formatNum(b.current)} / ${formatNum(b.target)}`, label: s.t('atlas.globe.progress') },
    b.earned
      ? { Icon: CalendarCheck, value: b.year ?? '✓', label: s.t('atlas.globe.reached') }
      : { Icon: Hourglass, value: formatNum(Math.max(0, b.target - b.current)), label: s.t('atlas.globe.toGo') },
  ];
  if (holders)
    tiles.push({ Icon: Users, value: `${holders.holders} / ${holders.of}`, label: s.t('atlas.globe.holders') });
  return (
    <div className="flex flex-col gap-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 self-start rounded-full px-2.5 py-1.5 text-content-secondary hover:bg-surface-hover"
        style={fs(12.5, 'caption')}
      >
        <ArrowLeft size={14} /> {s.t(`atlas.badgeCat.${b.category}`)}
      </button>

      <div className={`${HUB_CARD} relative grid items-center gap-6 overflow-hidden p-6 sm:grid-cols-[auto_1fr]`}>
        <HubGlow color={metal} />
        <div
          className="ag-medal relative mx-auto"
          data-earned={b.earned ? '1' : '0'}
          onPointerMove={(e) => tilt(e, 6)}
          onPointerLeave={untilt}
        >
          <span className="ag-medal-body" style={{ width: 190, height: 214 }}>
            <span className="ag-medal-face">
              <BadgeMedal
                id={`d-${b.id}`}
                motif={b.motif}
                tier={b.tier}
                earned={b.earned}
                size={190}
                progress={share}
                label={medalLabel(b)}
              />
              <span className="ag-medal-shine" />
            </span>
          </span>
        </div>
        <div className="relative flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap gap-1.5">
            <HubPill>{s.t(`atlas.badgeCat.${b.category}`)}</HubPill>
            <HubPill tone={metal}>
              <span className="size-2 rounded-full" style={{ background: metal }} /> {s.t(`atlas.badgeTier.${b.tier}`)}
            </HubPill>
            {b.earned && (
              <HubPill tone="var(--success)">
                <CheckCircle2 size={11} /> {s.t('atlas.globe.reached')}
              </HubPill>
            )}
          </div>
          <h3 className="m-0 font-bold leading-tight text-content" style={fs(26, 'title')}>
            {s.t(b.titleKey, params)}
          </h3>
          <div className="flex flex-col items-start gap-2">
            <span
              className="inline-flex rounded-full border border-edge-faint bg-surface-tertiary px-2.5 py-1 font-semibold text-content-secondary"
              style={fs(11.5, 'caption')}
            >
              {s.t('atlas.globe.howTo')}
            </span>
            <p className="m-0 text-content" style={fs(14.5, 'body')}>
              {s.t(b.descKey, { ...params, count: b.target })}
            </p>
          </div>
          {!b.earned && <HubBar share={share} color={metal} />}
        </div>
      </div>

      <HubTiles tiles={tiles} cols={tiles.length === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'} />

      {country && b.earned && b.country && (
        <div className={`${HUB_CARD} flex items-center gap-4 px-5 py-4`}>
          <span className="grid size-11 flex-none place-items-center rounded-full bg-surface-tertiary">
            <CountryFlag code={b.country} size={22} />
          </span>
          <span className="min-w-0">
            <span className="block text-content-muted" style={fs(11.5, 'caption')}>
              {s.t('atlas.globe.madeBy')}
            </span>
            <span className="block truncate font-semibold text-content" style={fs(16, 'subtitle')}>
              {country}
            </span>
          </span>
        </div>
      )}

      {ladder.length > 1 && (
        <HubSection
          title={s.t('atlas.globe.stages')}
          meta={`${ladder.filter((x) => x.earned).length} / ${ladder.length}`}
        >
          <div className={`${HUB_CARD} flex gap-2 overflow-x-auto p-2`}>
            {ladder.map((x) => (
              <button
                key={x.id}
                type="button"
                onClick={() => onOpen(x.id)}
                aria-current={x.id === b.id}
                className={`flex w-[84px] flex-none flex-col items-center gap-1 rounded-[13px] px-1 py-2 transition-colors ${x.id === b.id ? 'bg-surface-tertiary ring-1 ring-edge' : 'hover:bg-surface-hover'}`}
              >
                <BadgeMedal
                  id={`l-${x.id}`}
                  motif={x.motif}
                  tier={x.tier}
                  earned={x.earned}
                  size={58}
                  progress={x.target ? x.current / x.target : 0}
                  label={medalLabel(x)}
                />
                <span className="w-full truncate text-center text-content-secondary" style={fs(11, 'caption')}>
                  {s.t(x.titleKey, badgeParams(s, x))}
                </span>
              </button>
            ))}
          </div>
        </HubSection>
      )}
    </div>
  );
}
