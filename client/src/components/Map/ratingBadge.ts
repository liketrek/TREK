/** Lucide's star, the one the lists wear. */
const STAR_PATH =
  'M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z';

/**
 * The rating a place carries, as a star on the corner of its marker.
 *
 * Bottom right, where a trip's day numbers sit — the two never appear together, since
 * a numbered stop is one you have already planned and this answers the question you
 * ask before that: of all these photos, which did I like. Amber rather than the number
 * badge's white, so a glance tells them apart without reading either.
 *
 * A star like the one the lists put on a place's picture, so the vote reads the same on
 * the map and beside it; the figure inside is rounded to one decimal.
 */
export function ratingBadgeHtml(rating: number | null | undefined): string {
  if (typeof rating !== 'number' || !(rating > 0)) return '';
  const label = Number.isInteger(rating) ? String(rating) : rating.toFixed(1);
  // A star rather than a disc, as in the lists; its box a little over the old disc,
  // since a star fills less of it. Leaflet lifts every svg in a marker to z-index 200,
  // so both layers name theirs, or the star covers its own figure.
  return `<span style="
    position:absolute;bottom:-6px;right:-6px;
    width:22px;height:22px;
    display:flex;align-items:center;justify-content:center;
  "><svg viewBox="0 0 24 24" width="22" height="22" style="position:absolute;inset:0;z-index:0;overflow:visible"
    fill="#fbbf24" stroke="rgba(255,255,255,0.92)" stroke-width="1.3" stroke-linejoin="round"><path d="${STAR_PATH}"/></svg>
    <span style="position:relative;z-index:1;margin-top:2px;font-size:${label.length > 1 ? 6.5 : 8.5}px;font-weight:800;line-height:1;
    color:#111;font-family:var(--font-system);white-space:nowrap;">${label}</span></span>`;
}

/**
 * The marker's corner badge: the day numbers of a planned stop, or else its rating.
 * Both maps draw the same badge; only how far it hangs off the pin differs, since the
 * GL wrapper is the pin's full outer size and the Leaflet one is not.
 */
export function cornerBadgeHtml(
  orderNumbers: readonly number[] | null | undefined,
  rating: number | null | undefined,
  showRating: boolean,
  inset: number
): string {
  if (!orderNumbers || orderNumbers.length === 0) return showRating ? ratingBadgeHtml(rating) : '';
  const many = orderNumbers.length > 1;
  return `<span style="
    position:absolute;bottom:${inset}px;inset-inline-end:${inset}px;
    min-width:18px;height:${many ? 16 : 18}px;border-radius:${many ? 8 : 9}px;
    padding:0 ${many ? 4 : 3}px;
    background:rgba(255,255,255,0.94);
    border:1.5px solid rgba(0,0,0,0.15);
    box-shadow:0 1px 4px rgba(0,0,0,0.18);
    display:flex;align-items:center;justify-content:center;
    font-size:${many ? 7.5 : 9}px;font-weight:800;color:#111827;
    font-family:var(--font-system);line-height:1;
    box-sizing:border-box;white-space:nowrap;
  ">${orderNumbers.join(' · ')}</span>`;
}
