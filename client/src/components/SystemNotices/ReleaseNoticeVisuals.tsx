import {
  BedDouble,
  Check,
  Clock,
  Coffee,
  Eye,
  Globe,
  Heart,
  Image as ImageIcon,
  Landmark,
  Link2,
  Lock,
  Mail,
  MapPin,
  Merge,
  MessageCircle,
  Mountain,
  Phone,
  Plane,
  Search,
  Sparkles,
  Star,
  Undo2,
  Zap,
} from 'lucide-react';
import React from 'react';
import { lucideIconByName } from '../shared/lucideIconLookup';
import './releaseNoticeVisuals.css';
import './releaseNoticeVisualsTravel.css';

/*
 * The small pictures on the release cards: pieces of TREK itself, drawn at card
 * size rather than screenshotted, because a screenshot this small is a blur. They
 * carry no words, only place names, greetings and figures that read the same in
 * every language, so nothing here needs translating. Every colour lives in
 * releaseNoticeVisuals.css, and every motion stops under reduced motion.
 */

// ── Booking mails: a forwarded mail flies into the trip and becomes its booking ──

function MailVisual() {
  return (
    <div className="rn-vis rn-vis-mail">
      <span className="rn-vis-mail-env">
        <Mail size={13} strokeWidth={2.2} />
      </span>
      <div className="rn-vis-mail-trip">
        <span className="rn-vis-mail-head">Tokyo</span>
        <span className="rn-vis-mail-row">
          <BedDouble size={9} strokeWidth={2.4} />
          <i />
        </span>
        <span className="rn-vis-mail-row rn-vis-mail-row-new">
          <Plane size={9} strokeWidth={2.4} />
          <b>LH 716</b>
          <span className="rn-vis-mail-check">
            <Check size={8} strokeWidth={3.2} />
          </span>
        </span>
      </div>
    </div>
  );
}

// ── Live flight status: the aircraft on its way, and how late it runs ──

const FLIGHT_ARC = 'M24 86 C 70 18, 130 18, 176 86';

function FlightVisual() {
  return (
    <div className="rn-vis rn-vis-flight">
      <svg className="rn-vis-flight-map" viewBox="0 0 200 112" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path className="rn-vis-flight-arc" d={FLIGHT_ARC} pathLength={1} />
        <circle className="rn-vis-flight-airport" cx="24" cy="86" r="3.4" />
        <circle className="rn-vis-flight-airport" cx="176" cy="86" r="3.4" />
        <g className="rn-vis-flight-plane">
          <path d="M-6 0 L5 0 M1 -4 L4 0 L1 4 M-5 -2 L-3 0 L-5 2" />
          <animateMotion dur="4.2s" begin="0.4s" repeatCount="indefinite" rotate="auto" path={FLIGHT_ARC} />
        </g>
      </svg>
      <span className="rn-vis-flight-code rn-vis-flight-from">FRA</span>
      <span className="rn-vis-flight-code rn-vis-flight-to">HND</span>
      <span className="rn-vis-flight-live">
        <i />
        +12 min
      </span>
    </div>
  );
}

// ── The trip PDF: a cover with the route in the day colours, the days behind it ──

const COVER_ROUTE = 'M10 40 L22 30 L30 34 L40 22 L50 26';

function PdfVisual() {
  return (
    <div className="rn-vis rn-vis-pdf">
      <span className="rn-vis-pdf-page rn-vis-pdf-back">
        {[0, 1, 2, 3].map((i) => (
          <i key={i} />
        ))}
      </span>
      <span className="rn-vis-pdf-page rn-vis-pdf-mid">
        {[0, 1, 2].map((i) => (
          <i key={i} />
        ))}
      </span>
      <span className="rn-vis-pdf-page rn-vis-pdf-cover">
        <svg viewBox="0 0 60 50" aria-hidden="true">
          <path className="rn-vis-pdf-route" d={COVER_ROUTE} pathLength={1} />
          <circle cx="10" cy="40" r="2.2" />
          <circle cx="50" cy="26" r="2.2" />
        </svg>
        <b />
        <i />
      </span>
    </div>
  );
}

// ── Place search: a query typed into the search field, the right place on top ──

const RESULTS: Array<{ name: string; Kind: React.ElementType; tone: string }> = [
  { name: 'Kölner Dom', Kind: Landmark, tone: 'sight' },
  { name: 'CGN', Kind: Plane, tone: 'air' },
  { name: 'Café Reichard', Kind: Coffee, tone: 'food' },
];

function SearchVisual() {
  return (
    <div className="rn-vis rn-vis-search">
      <div className="rn-vis-search-field">
        <Search size={10} strokeWidth={2.6} />
        <span className="rn-vis-search-query">Kölner Dom</span>
        <span className="rn-vis-search-caret" />
      </div>
      <div className="rn-vis-search-list">
        {RESULTS.map(({ name, Kind, tone }, i) => (
          <div
            key={name}
            className={i === 0 ? 'rn-vis-search-row rn-vis-search-row-top' : 'rn-vis-search-row'}
            style={{ animationDelay: `${1.3 + i * 0.16}s` }}
          >
            <span className={`rn-vis-search-pin rn-vis-search-pin-${tone}`}>
              <Kind size={8} strokeWidth={2.6} />
            </span>
            <span className="rn-vis-search-name">{name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Place details, shared: one place's details travelling out to other TREKs ──

const DETAILS = [Globe, Clock, Phone, ImageIcon];

function ShareVisual() {
  return (
    <div className="rn-vis rn-vis-share">
      <svg className="rn-vis-share-links" viewBox="0 0 200 112" preserveAspectRatio="none" aria-hidden="true">
        <path d="M82 56 C 110 56, 120 24, 156 22" />
        <path d="M82 56 C 112 56, 126 56, 160 56" />
        <path d="M82 56 C 110 56, 120 88, 156 90" />
      </svg>
      <div className="rn-vis-share-card">
        <span className="rn-vis-share-pin">
          <MapPin size={11} strokeWidth={2.4} />
        </span>
        <div className="rn-vis-share-fields">
          {DETAILS.map((Detail, i) => (
            <span key={i} className="rn-vis-share-field" style={{ animationDelay: `${0.5 + i * 0.18}s` }}>
              <Detail size={8} strokeWidth={2.4} />
              <i />
            </span>
          ))}
        </div>
      </div>
      {['top', 'mid', 'bottom'].map((at, i) => (
        <span
          key={at}
          className={`rn-vis-share-node rn-vis-share-node-${at}`}
          style={{ animationDelay: `${1.5 + i * 0.2}s` }}
        >
          <img src="/icons/icon-white.svg" alt="" />
        </span>
      ))}
    </div>
  );
}

// ── Routing: a day's stops joined in one go ──

const DAY_ROUTE = 'M16 92 C 34 78, 42 84, 56 70 S 76 40, 96 48 S 120 78, 138 62 S 160 26, 184 22';
const DAY_STOPS: Array<[number, number]> = [
  [16, 92],
  [56, 70],
  [96, 48],
  [138, 62],
  [184, 22],
];

function RoutingVisual() {
  return (
    <div className="rn-vis rn-vis-route">
      <svg className="rn-vis-route-map" viewBox="0 0 200 112" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path
          className="rn-vis-route-street"
          d="M0 30 L200 44 M0 76 L200 64 M40 0 L64 112 M118 0 L104 112 M168 0 L176 112"
        />
        <path className="rn-vis-route-water" d="M0 104 C 50 96, 90 112, 140 102 S 190 98, 200 100 V112 H0 Z" />
        <path className="rn-vis-route-line" d={DAY_ROUTE} pathLength={1} />
        {DAY_STOPS.map(([cx, cy], i) => (
          <circle
            key={i}
            className="rn-vis-route-stop"
            cx={cx}
            cy={cy}
            r="4.2"
            style={{ animationDelay: `${0.3 + i * 0.22}s` }}
          />
        ))}
      </svg>
      <span className="rn-vis-route-badge">
        <Zap size={9} strokeWidth={2.6} />
        20
      </span>
    </div>
  );
}

// ── Places: the library of every place, a stray copy folding into its original ──

const SPIRES = 'M6 36 V20 L9 8 L12 20 V36 Z M20 36 V20 L23 8 L26 20 V36 Z M10 36 V24 H22 V36 Z';
const SKYLINE = 'M0 36 V26 H5 V20 H9 V28 H13 V14 H15 V8 H16 V14 H18 V24 H23 V18 H27 V30 H32 V22 H36 V36 Z';
const AWNING = 'M3 18 H33 L30 24 H6 Z M6 24 H30 V36 H6 Z';

const SHELF: Array<{ name: string; Kind: React.ElementType; tone: string; art: string; stars: string }> = [
  { name: 'Kölner Dom', Kind: Landmark, tone: 'sight', art: SPIRES, stars: '4.8' },
  { name: 'Shibuya Sky', Kind: Mountain, tone: 'view', art: SKYLINE, stars: '4.7' },
  { name: 'Café Reichard', Kind: Coffee, tone: 'food', art: AWNING, stars: '4.5' },
];

function PlaceCard({ name, Kind, tone, art, stars }: (typeof SHELF)[number]) {
  return (
    <>
      <span className={`rn-pl-thumb rn-pl-thumb-${tone}`}>
        <svg viewBox="0 0 36 36" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
          <circle className="rn-pl-sun" cx="27" cy="9" r="4" />
          <path className="rn-pl-art" d={art} />
        </svg>
      </span>
      <span className="rn-pl-name">{name}</span>
      <span className="rn-pl-meta">
        <span className={`rn-vis-search-pin rn-vis-search-pin-${tone} rn-pl-pin`}>
          <Kind size={6} strokeWidth={2.8} />
        </span>
        <Star size={7} strokeWidth={2.6} className="rn-pl-star" />
        {stars}
      </span>
    </>
  );
}

function PlacesVisual() {
  return (
    <div className="rn-vis rn-vis-places">
      <div className="rn-pl-bar">
        <Search size={8} strokeWidth={2.8} />
        <i />
        <span className="rn-pl-chip rn-pl-chip-sight" />
        <span className="rn-pl-chip rn-pl-chip-view" />
        <span className="rn-pl-chip rn-pl-chip-food" />
      </div>
      <div className="rn-pl-shelf">
        {SHELF.map((place, i) => (
          <div
            key={place.name}
            className={i === 0 ? 'rn-pl-card rn-pl-card-keep' : 'rn-pl-card'}
            style={{ animationDelay: `${0.15 + i * 0.14}s` }}
          >
            <PlaceCard {...place} />
            {i === 0 && (
              <span className="rn-pl-merged">
                <Merge size={7} strokeWidth={3} />2
              </span>
            )}
          </div>
        ))}
        <div className="rn-pl-card rn-pl-card-copy">
          <PlaceCard {...SHELF[0]} />
        </div>
      </div>
      <span className="rn-pl-toast">
        <Check size={8} strokeWidth={3.2} />
        <i />
        <Undo2 size={8} strokeWidth={2.8} />
      </span>
    </div>
  );
}

// ── Atlas: a lit globe turning under the routes you flew ──

const CONTINENTS = [
  'M-58 -22 C -50 -34, -30 -36, -22 -26 C -16 -18, -26 -10, -34 -12 C -40 -4, -48 -2, -54 -8 C -62 -12, -64 -18, -58 -22 Z',
  'M-44 2 C -36 -2, -28 4, -30 14 C -32 24, -40 32, -44 26 C -48 18, -50 8, -44 2 Z',
  'M-8 -28 C 0 -34, 10 -32, 14 -26 C 10 -20, 2 -20, -2 -16 C -8 -18, -12 -22, -8 -28 Z',
  'M-6 -12 C 4 -14, 14 -8, 14 2 C 14 14, 6 26, 0 28 C -6 22, -10 8, -12 -2 C -12 -8, -10 -10, -6 -12 Z',
  'M16 -30 C 30 -36, 52 -32, 62 -24 C 66 -16, 56 -8, 44 -8 C 36 -2, 26 -6, 20 -12 C 14 -18, 12 -26, 16 -30 Z',
  'M40 10 C 48 6, 58 10, 58 18 C 54 24, 44 24, 40 18 Z',
];
const VISITED = new Set([2, 3, 4]);
const STARS: Array<[number, number, number]> = [
  [14, 18, 0],
  [36, 84, 1.2],
  [58, 30, 2.1],
  [190, 16, 0.6],
  [214, 70, 1.6],
  [226, 34, 2.6],
  [176, 96, 0.3],
  [22, 58, 1.9],
];
const PARALLELS = [-26, -13, 0, 13, 26];
const AIRPORTS: Array<[number, number]> = [
  [96, 36],
  [146, 32],
  [104, 70],
  [152, 60],
];
const ROUTE_WEST = 'M96 36 C 106 14, 136 12, 146 32';
const ROUTE_EAST = 'M104 70 C 120 86, 146 82, 152 60';

function GlobeVisual() {
  return (
    <div className="rn-vis rn-vis-globe">
      <svg className="rn-vis-globe-map" viewBox="0 0 240 112" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <radialGradient id="rn-globe-ocean" cx="36%" cy="32%" r="72%">
            <stop className="rn-gl-ocean-hi" offset="0%" />
            <stop className="rn-gl-ocean-lo" offset="100%" />
          </radialGradient>
          <radialGradient id="rn-globe-night" cx="30%" cy="28%" r="80%">
            <stop className="rn-gl-night-off" offset="55%" />
            <stop className="rn-gl-night-on" offset="100%" />
          </radialGradient>
          <radialGradient id="rn-globe-air" cx="50%" cy="50%" r="50%">
            <stop className="rn-gl-air-in" offset="78%" />
            <stop className="rn-gl-air-out" offset="100%" />
          </radialGradient>
          <clipPath id="rn-globe-clip">
            <circle cx="120" cy="54" r="40" />
          </clipPath>
        </defs>
        {STARS.map(([cx, cy, delay], i) => (
          <circle
            key={i}
            className="rn-gl-star"
            cx={cx}
            cy={cy}
            r={i % 3 === 0 ? 1.1 : 0.7}
            style={{ animationDelay: `${delay}s` }}
          />
        ))}
        <circle cx="120" cy="54" r="50" fill="url(#rn-globe-air)" />
        <circle cx="120" cy="54" r="40" fill="url(#rn-globe-ocean)" />
        <g clipPath="url(#rn-globe-clip)">
          <g className="rn-gl-spin">
            {[0, 128].map((dx) => (
              <g key={dx} transform={`translate(${120 + dx} 54)`}>
                {CONTINENTS.map((d, i) => (
                  <path key={i} className={VISITED.has(i) ? 'rn-gl-land rn-gl-visited' : 'rn-gl-land'} d={d} />
                ))}
              </g>
            ))}
          </g>
          {[10, 24, 34].map((rx) => (
            <ellipse key={rx} className="rn-gl-grid" cx="120" cy="54" rx={rx} ry="40" />
          ))}
          {PARALLELS.map((dy) => (
            <ellipse key={dy} className="rn-gl-grid" cx="120" cy={54 + dy} rx={Math.sqrt(1600 - dy * dy)} ry={3.5} />
          ))}
          <circle cx="120" cy="54" r="40" fill="url(#rn-globe-night)" />
        </g>
        <ellipse className="rn-gl-shine" cx="106" cy="36" rx="12" ry="6" transform="rotate(-28 106 36)" />
        <circle className="rn-gl-rim" cx="120" cy="54" r="40" />
        <path className="rn-gl-route" d={ROUTE_WEST} pathLength={1} />
        <path className="rn-gl-route rn-gl-route-late" d={ROUTE_EAST} pathLength={1} />
        {AIRPORTS.map(([cx, cy], i) => (
          <g key={i}>
            <circle className="rn-gl-pulse" cx={cx} cy={cy} r="2" style={{ animationDelay: `${0.6 + i * 0.35}s` }} />
            <circle className="rn-gl-airport" cx={cx} cy={cy} r="1.8" />
          </g>
        ))}
        <circle className="rn-gl-plane" r="2.2">
          <animateMotion dur="3.6s" begin="1.4s" repeatCount="indefinite" path={ROUTE_WEST} />
        </circle>
        <circle className="rn-gl-plane" r="2.2">
          <animateMotion dur="3.6s" begin="3.2s" repeatCount="indefinite" path={ROUTE_EAST} />
        </circle>
      </svg>
      <span className="rn-gl-chip rn-gl-chip-countries">
        <Globe size={9} strokeWidth={2.6} />
        23
      </span>
      <span className="rn-gl-chip rn-gl-chip-km">
        <Plane size={9} strokeWidth={2.6} />
        41 200 km
      </span>
    </div>
  );
}

// ── Journeys for readers: a journal page shared behind a password, read and answered ──

const READERS = ['rn-jr-face-a', 'rn-jr-face-b', 'rn-jr-face-c'];

function JourneyVisual() {
  return (
    <div className="rn-vis rn-vis-journey">
      <div className="rn-jr-page">
        <svg className="rn-jr-hero" viewBox="0 0 80 40" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect className="rn-jr-sky" width="80" height="40" />
          <circle className="rn-jr-sun" cx="58" cy="14" r="6" />
          <path className="rn-jr-far" d="M0 30 L14 18 L24 26 L38 12 L52 24 L64 16 L80 28 V40 H0 Z" />
          <path className="rn-jr-near" d="M0 34 L18 26 L30 32 L46 24 L62 32 L80 28 V40 H0 Z" />
          <path
            className="rn-jr-pagoda"
            d="M20 36 V31 H17 L20 29 H18 L21 26 H19.5 L22 22 L24.5 26 H23 L26 29 H24 L27 31 H24 V36 Z"
          />
        </svg>
        <span className="rn-jr-title" />
        <span className="rn-jr-line" />
        <span className="rn-jr-line rn-jr-line-short" />
        <span className="rn-jr-readers">
          {READERS.map((face, i) => (
            <i key={face} className={face} style={{ animationDelay: `${2.4 + i * 0.18}s` }} />
          ))}
        </span>
      </div>
      <span className="rn-jr-comment">
        <MessageCircle size={8} strokeWidth={2.6} />
        <Heart size={7} strokeWidth={2.8} />
      </span>
      <div className="rn-jr-share">
        <span className="rn-jr-row rn-jr-url">
          <Link2 size={8} strokeWidth={2.6} />
          trek/j/kyoto
        </span>
        <span className="rn-jr-row">
          <Lock size={8} strokeWidth={2.6} />
          <b className="rn-jr-dots">
            <i />
            <i />
            <i />
            <i />
          </b>
        </span>
        <span className="rn-jr-row">
          <Clock size={8} strokeWidth={2.6} />7 d
        </span>
        <span className="rn-jr-row rn-jr-views">
          <Eye size={8} strokeWidth={2.6} />
          <b className="rn-jr-count" />
        </span>
      </div>
    </div>
  );
}

const VISUALS: Record<string, () => React.ReactElement> = {
  places: PlacesVisual,
  globe: GlobeVisual,
  journey: JourneyVisual,
  mail: MailVisual,
  flight: FlightVisual,
  pdf: PdfVisual,
  search: SearchVisual,
  share: ShareVisual,
  routing: RoutingVisual,
};

/** The card's picture, or its icon when the release names no drawing this client knows. */
export function ReleaseFeatureVisual({ visual, iconName }: { visual?: string; iconName: string }) {
  const Drawing = visual ? VISUALS[visual] : undefined;
  if (Drawing) return <Drawing />;
  const Icon = lucideIconByName[iconName] ?? Sparkles;
  return (
    <div className="rn-vis rn-vis-icon">
      <Icon size={30} strokeWidth={1.6} aria-hidden="true" />
    </div>
  );
}
