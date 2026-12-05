import type { Badge } from '@trek/shared';
import React from 'react';
import BadgeMedal from '../../components/AtlasGlobe/BadgeMedal';
import { fs } from '../../components/shared/DialogShell';
import { medalLabel } from './atlasHubModel';
import type { AtlasGlobeState } from './useAtlasGlobe';

const KEY = (userId: number) => `trek_atlas_badges_seen_${userId}`;

function readSeen(userId: number): Set<string> | null {
  try {
    const raw = window.localStorage.getItem(KEY(userId));
    return raw ? new Set(JSON.parse(raw) as string[]) : null;
  } catch {
    return null;
  }
}

function writeSeen(userId: number, ids: Iterable<string>): void {
  try {
    window.localStorage.setItem(KEY(userId), JSON.stringify([...ids]));
  } catch {
    // Storage blocked: the celebration may repeat next time, nothing else breaks.
  }
}

/**
 * The one loud moment of the Atlas: a badge reached since the last visit rises
 * as a large medal with a ring of light, names itself, and flies into the
 * badges button. The first visit only remembers what is already earned.
 */
export default function AtlasBadgeUnlock({ s }: { s: AtlasGlobeState }): React.ReactElement | null {
  const userId = s.me?.id ?? 0;
  const [queue, setQueue] = React.useState<Badge[]>([]);
  const medalRef = React.useRef<HTMLDivElement>(null);
  const ready = !!s.data && !!s.manifest;

  React.useEffect(() => {
    if (!ready || !userId) return;
    const earned = s.badges.filter((b) => b.earned);
    const seen = readSeen(userId);
    if (!seen) {
      writeSeen(
        userId,
        earned.map((b) => b.id)
      );
      return;
    }
    const fresh = earned.filter((b) => !seen.has(b.id));
    if (fresh.length) setQueue((q) => [...q, ...fresh.filter((f) => !q.some((x) => x.id === f.id))]);
  }, [s.badges, ready, userId]);

  const current = queue[0];

  React.useEffect(() => {
    const el = medalRef.current;
    if (!current || !el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const target = document.querySelector<HTMLElement>('[data-atlas-badges-btn]')?.getBoundingClientRect();
    const from = el.getBoundingClientRect();
    const dx = target ? target.left + target.width / 2 - (from.left + from.width / 2) : 0;
    const dy = target ? target.top + target.height / 2 - (from.top + from.height / 2) : -200;
    const done = () => {
      const seen = readSeen(userId) ?? new Set<string>();
      seen.add(current.id);
      writeSeen(userId, seen);
      setQueue((q) => q.slice(1));
    };
    if (reduce) {
      const t = window.setTimeout(done, 2200);
      return () => window.clearTimeout(t);
    }
    const anim = el.animate(
      [
        { transform: 'translate(0, 40px) scale(0.2) rotateY(-180deg)', opacity: 0 },
        { transform: 'translate(0, 0) scale(1.08) rotateY(0deg)', opacity: 1, offset: 0.18 },
        { transform: 'translate(0, 0) scale(1) rotateY(0deg)', opacity: 1, offset: 0.24 },
        { transform: 'translate(0, 0) scale(1) rotateY(0deg)', opacity: 1, offset: 0.72 },
        { transform: `translate(${dx}px, ${dy}px) scale(0.12) rotateY(360deg)`, opacity: 0.2 },
      ],
      { duration: 3400, easing: 'cubic-bezier(.3,.7,.2,1)' }
    );
    navigator.vibrate?.(18);
    anim.onfinish = done;
    return () => anim.cancel();
  }, [current, userId]);

  if (!current) return null;
  const params = { ...(current.params ?? {}) };
  if (typeof params.country === 'string') params.country = s.resolveName(params.country) || params.country;
  const label = medalLabel(current);
  return (
    <div className="pointer-events-none fixed inset-0 z-[var(--z-overlay)] grid place-items-center" aria-live="polite">
      <div ref={medalRef} className="flex flex-col items-center gap-3" style={{ perspective: 800 }}>
        <span className="ag-unlock-ring" />
        <BadgeMedal
          id={`unlock-${current.id}`}
          motif={current.motif}
          tier={current.tier}
          earned
          label={label}
          size={150}
        />
        <span className="ag-liquid rounded-full px-4 py-1.5 text-center">
          <span className="block text-content-muted" style={fs(11, 'caption')}>
            {s.t('atlas.globe.newBadge')}
          </span>
          <span className="block font-semibold text-content" style={fs(15, 'body')}>
            {s.t(current.titleKey, params)}
          </span>
        </span>
      </div>
    </div>
  );
}
