import { BADGE_CATEGORIES, type Badge } from '@trek/shared';
import { CheckCircle2, X } from 'lucide-react';
import React from 'react';
import BadgeMedal from '../../../../components/AtlasGlobe/BadgeMedal';
import { TIERS } from '../../../../components/AtlasGlobe/badgeTiers';
import CountryFlag from '../../../../components/shared/CountryFlag';
import { fs } from '../../../../components/shared/DialogShell';
import { badgeHolders, badgeLadder, formatNum, medalLabel } from '../../../../pages/atlas/atlasHubModel';
import type { AtlasGlobeState } from '../../../../pages/atlas/useAtlasGlobe';
import MIconBtn from '../../../components/MIconBtn';
import MProgress from '../../../components/MProgress';
import MSheet from '../../../components/MSheet';
import { M_CARD, M_INNER, MHubSection } from './mHubKit';

function titleOf(s: AtlasGlobeState, b: Badge): string {
  const params: Record<string, string | number> = { ...(b.params ?? {}) };
  if (typeof params.country === 'string') params.country = s.resolveName(params.country) || params.country;
  return s.t(b.titleKey, params);
}

/** Badges on the phone: every category as a three-column grid; a tap opens the badge's own sheet. */
export default function MHubBadges({ s }: { s: AtlasGlobeState }): React.ReactElement {
  const [openId, setOpenId] = React.useState<string | null>(null);
  const open = openId ? (s.badges.find((b) => b.id === openId) ?? null) : null;
  return (
    <div className="flex flex-col gap-5">
      {BADGE_CATEGORIES.map((cat) => {
        const list = s.badges.filter((b) => b.category === cat);
        if (!list.length) return null;
        return (
          <MHubSection
            key={cat}
            title={s.t(`atlas.badgeCat.${cat}`)}
            meta={`${list.filter((b) => b.earned).length} / ${list.length}`}
          >
            <div className={`${M_CARD} grid grid-cols-3 gap-1 p-2`}>
              {list.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setOpenId(b.id)}
                  className="flex flex-col items-center gap-1.5 rounded-[16px] px-1 pb-2.5 pt-2 text-center active:bg-[color:var(--m-ic)]"
                >
                  <BadgeMedal
                    id={`m-${b.id}`}
                    motif={b.motif}
                    tier={b.tier}
                    earned={b.earned}
                    size={78}
                    progress={b.target ? b.current / b.target : 0}
                    label={medalLabel(b)}
                  />
                  <span className="line-clamp-2 text-caption font-semibold leading-tight text-m-ink">
                    {titleOf(s, b)}
                  </span>
                  <span className="tabular-nums text-m-muted" style={fs(11, 'caption')}>
                    {b.earned ? (b.year ?? '') : `${formatNum(b.current)} / ${formatNum(b.target)}`}
                  </span>
                </button>
              ))}
            </div>
          </MHubSection>
        );
      })}
      <MSheet open={!!open} onClose={() => setOpenId(null)} variant="bottom" ariaLabel={open ? titleOf(s, open) : ''}>
        {open && <BadgeSheet s={s} b={open} onClose={() => setOpenId(null)} onOpen={setOpenId} />}
      </MSheet>
    </div>
  );
}

function BadgeSheet({
  s,
  b,
  onClose,
  onOpen,
}: {
  s: AtlasGlobeState;
  b: Badge;
  onClose: () => void;
  onOpen: (id: string) => void;
}): React.ReactElement {
  const share = b.target ? Math.min(1, b.current / b.target) : 0;
  const metal = TIERS[b.tier][0];
  const { loadPeople, compareEnabled } = s;
  React.useEffect(() => {
    if (compareEnabled) loadPeople();
  }, [compareEnabled, loadPeople]);
  const ladder = badgeLadder(s.badges, b);
  const holders = compareEnabled ? badgeHolders(s.people, b) : null;
  const metrics = [
    { value: `${formatNum(b.current)} / ${formatNum(b.target)}`, label: s.t('atlas.globe.progress') },
    b.earned
      ? { value: b.year ?? '✓', label: s.t('atlas.globe.reached') }
      : { value: formatNum(Math.max(0, b.target - b.current)), label: s.t('atlas.globe.toGo') },
  ];
  if (holders) metrics.push({ value: `${holders.holders} / ${holders.of}`, label: s.t('atlas.globe.travellers') });
  return (
    <div className="flex min-h-0 flex-col overflow-y-auto px-5 pb-8 pt-4">
      <div className="flex justify-end">
        <MIconBtn variant="neutral" size={34} ariaLabel={s.t('common.close')} onClick={onClose}>
          <X size={17} />
        </MIconBtn>
      </div>
      <div className="relative -mt-4 flex flex-col items-center gap-3 text-center">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 size-56 rounded-full opacity-60"
          style={{
            background: `radial-gradient(circle, color-mix(in srgb, ${metal} 30%, transparent), transparent 70%)`,
          }}
        />
        <div className="relative">
          <BadgeMedal
            id={`ms-${b.id}`}
            motif={b.motif}
            tier={b.tier}
            earned={b.earned}
            size={150}
            progress={share}
            label={medalLabel(b)}
          />
        </div>
        <div className="relative flex flex-wrap justify-center gap-1.5">
          <span className="rounded-full bg-[color:var(--m-ic)] px-2.5 py-1 text-caption font-semibold text-m-muted">
            {s.t(`atlas.badgeCat.${b.category}`)}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[color:var(--m-ic)] px-2.5 py-1 text-caption font-semibold text-m-ink">
            <span className="size-2 rounded-full" style={{ background: metal }} /> {s.t(`atlas.badgeTier.${b.tier}`)}
          </span>
          {b.earned && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-[color:var(--m-ic)] px-2.5 py-1 text-caption font-semibold"
              style={{ color: 'var(--m-st-confirmed)' }}
            >
              <CheckCircle2 size={12} /> {s.t('atlas.globe.reached')}
            </span>
          )}
        </div>
        <div className="relative text-title font-bold leading-tight text-m-ink">{titleOf(s, b)}</div>
      </div>

      <div className={`${M_CARD} mt-5 flex flex-col gap-2 px-4 py-4`}>
        <span className="self-start rounded-full bg-[color:var(--m-ic)] px-2.5 py-1 text-caption font-semibold text-m-muted">
          {s.t('atlas.globe.howTo')}
        </span>
        <p className="m-0 text-body text-m-ink">
          {s.t(b.descKey, {
            ...(b.params ?? {}),
            country: b.country ? s.resolveName(b.country) || b.country : '',
            count: b.target,
          })}
        </p>
        {!b.earned && <MProgress value={share * 100} height={6} color={metal} className="mt-1" />}
      </div>

      <dl className={`m-0 mt-3 grid gap-2 ${metrics.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {metrics.map(({ label, value }) => (
          <div key={label} className="flex min-w-0 flex-col gap-1 rounded-xl bg-m-ic px-2.5 py-2.5">
            <dt className="break-words text-caption leading-snug text-m-muted">{label}</dt>
            <dd className="order-first m-0 text-body font-semibold tabular-nums leading-tight text-m-ink">{value}</dd>
          </div>
        ))}
      </dl>

      {b.earned && b.country && (
        <div className={`${M_CARD} mt-3 flex items-center gap-3 px-4 py-3`}>
          <span className={`${M_INNER} grid size-10 flex-none place-items-center rounded-full`}>
            <CountryFlag code={b.country} size={20} />
          </span>
          <span className="min-w-0">
            <span className="block text-caption text-m-muted">{s.t('atlas.globe.madeBy')}</span>
            <span className="block truncate text-body font-bold text-m-ink">
              {s.resolveName(b.country) || b.country}
            </span>
          </span>
        </div>
      )}

      {ladder.length > 1 && (
        <div className="mt-5">
          <MHubSection
            title={s.t('atlas.globe.stages')}
            meta={`${ladder.filter((x) => x.earned).length} / ${ladder.length}`}
          >
            <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
              {ladder.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  onClick={() => onOpen(x.id)}
                  aria-current={x.id === b.id}
                  className={`flex w-[78px] flex-none flex-col items-center gap-1 rounded-[16px] px-1 py-2 ${x.id === b.id ? 'bg-[color:var(--m-ic)]' : ''}`}
                >
                  <BadgeMedal
                    id={`ml-${x.id}`}
                    motif={x.motif}
                    tier={x.tier}
                    earned={x.earned}
                    size={56}
                    progress={x.target ? x.current / x.target : 0}
                    label={medalLabel(x)}
                  />
                  <span className="w-full truncate font-semibold text-m-muted" style={fs(11, 'caption')}>
                    {titleOf(s, x)}
                  </span>
                </button>
              ))}
            </div>
          </MHubSection>
        </div>
      )}
    </div>
  );
}
