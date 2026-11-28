import type { BadgeMotif, BadgeTier } from '@trek/shared';
import {
  CalendarClock,
  Compass,
  Earth,
  Flag,
  Flame,
  Footprints,
  Globe,
  Map as MapIcon,
  Moon,
  Orbit,
  Plane,
  PlaneTakeoff,
  Sailboat,
  Snowflake,
  Sparkles,
  Star,
  TowerControl,
  TreePalm,
  type LucideIcon,
} from 'lucide-react';
import React from 'react';

/**
 * A badge as a hexagonal glass medal: a tinted glass body, a ring in the tier's
 * metal, and a motif drawn for this badge alone. The shine is a CSS layer that
 * follows the pointer (see .ag-medal in atlasGlobe.css). Map/medal paint, not UI
 * surfaces, so the colours are literal here.
 */

export const TIERS: Record<BadgeTier, [string, string]> = {
  bronze: ['#f5b06b', '#a55a1e'], // theme-lint-disable: medal metal
  silver: ['#eef2f7', '#8a97ab'], // theme-lint-disable: medal metal
  gold: ['#fde68a', '#c98a0e'], // theme-lint-disable: medal metal
  aurora: ['#5eead4', '#a78bfa'], // theme-lint-disable: medal metal
};

const HEX = '46,3 89,27 89,77 46,101 3,77 3,27';
const INNER = '46,12 80,31 80,73 46,92 12,73 12,31';
const INK = '#e0f2fe'; // theme-lint-disable: medal line art
const ACCENT = '#7dd3fc'; // theme-lint-disable: medal line art

/**
 * One drawn symbol per motif, from the same icon set as the rest of TREK so every
 * medal reads at a glance and shares one stroke weight. Badges that come in steps
 * (5, 10, 25 countries) carry their number under the symbol.
 */
const ICONS: Record<BadgeMotif, LucideIcon> = {
  first: Footprints,
  countries: Flag,
  continents: Earth,
  seven: Earth,
  region: MapIcon,
  earth: Orbit,
  moon: Moon,
  flights: Plane,
  longhaul: PlaneTakeoff,
  airports: TowerControl,
  dateline: CalendarClock,
  equator: Globe,
  hemispheres: Compass,
  tropics: TreePalm,
  polar: Snowflake,
  streak: Flame,
  burst: Sparkles,
  wish: Star,
  islands: Sailboat,
};

function Motif({ motif, label }: { motif: BadgeMotif; label?: string }): React.ReactElement {
  const Icon = ICONS[motif];
  if (motif === 'seven') {
    // All seven continents: the globe with seven lit points around it.
    return (
      <>
        <Icon x={31} y={37} size={30} color={INK} strokeWidth={1.6} />
        {Array.from({ length: 7 }, (_, i) => {
          const a = (i / 7) * Math.PI * 2 - Math.PI / 2;
          return <circle key={i} cx={46 + Math.cos(a) * 25} cy={52 + Math.sin(a) * 25} r="2.4" fill={ACCENT} />;
        })}
      </>
    );
  }
  if (!label) return <Icon x={28} y={34} size={36} color={INK} strokeWidth={1.5} />;
  const long = label.length >= 4;
  return (
    <>
      <Icon x={33} y={28} size={26} color={INK} strokeWidth={1.7} />
      <text
        x="46"
        y="75"
        textAnchor="middle"
        fontWeight="700"
        fontSize={long ? 11 : label.length === 3 ? 13 : 15}
        letterSpacing="0.2"
        fill={INK}
      >
        {label}
      </text>
    </>
  );
}

export interface BadgeMedalProps {
  motif: BadgeMotif;
  tier: BadgeTier;
  earned: boolean;
  /** 0..1 progress ring for a badge not yet earned. */
  progress?: number;
  /** Short text some motifs carry (a number, a country code). */
  label?: string;
  /** Back side: shown instead of the motif. */
  back?: React.ReactNode;
  size?: number;
  id: string;
}

export default function BadgeMedal({
  motif,
  tier,
  earned,
  progress = 0,
  label,
  back,
  size = 92,
  id,
}: BadgeMedalProps): React.ReactElement {
  const [c1, c2] = TIERS[tier];
  const g = `bm-${id}`;
  return (
    <svg viewBox="0 0 92 104" width={size} height={(size * 104) / 92} aria-hidden="true">
      <defs>
        <linearGradient id={`${g}-r`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={c1} />
          <stop offset="0.5" stopColor={c2} />
          <stop offset="1" stopColor={c1} />
        </linearGradient>
        <radialGradient id={`${g}-f`} cx="0.35" cy="0.25" r="0.9">
          <stop offset="0" stopColor="rgb(125 211 252 / 0.32)" />
          <stop offset="0.55" stopColor="rgb(30 41 70 / 0.82)" />
          <stop offset="1" stopColor="rgb(10 14 28 / 0.96)" />
        </radialGradient>
        <filter id={`${g}-g`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <polygon
        points={HEX}
        fill={`url(#${g}-f)`}
        stroke={`url(#${g}-r)`}
        strokeWidth={earned ? 5 : 2}
        strokeOpacity={earned ? 1 : 0.35}
        strokeDasharray={earned ? undefined : '4 3'}
      />
      <polygon points={INNER} fill="none" stroke="rgb(255 255 255 / 0.14)" strokeWidth="1" />
      {!earned && progress > 0 && (
        <polygon
          points={INNER}
          fill="none"
          stroke={ACCENT}
          strokeWidth="2.4"
          pathLength={100}
          strokeDasharray={`${Math.round(progress * 100)} 100`}
          strokeLinecap="round"
          filter={`url(#${g}-g)`}
        />
      )}
      <g opacity={earned ? 1 : 0.38} filter={`url(#${g}-g)`}>
        {back ?? <Motif motif={motif} label={label} />}
      </g>
      <path d="M10 28 L46 8 L82 28" fill="none" stroke="rgb(255 255 255 / 0.35)" strokeWidth="1.2" />
    </svg>
  );
}
