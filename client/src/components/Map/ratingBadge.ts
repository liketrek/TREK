import './ratingBadge.css';

/**
 * The rating a place carries, as a disc on the corner of its marker.
 *
 * Bottom right, where a trip's day numbers sit — the two never appear together, since
 * a numbered stop is one you have already planned and this answers the question you
 * ask before that: of all these photos, which did I like. Amber rather than the number
 * badge's white, so a glance tells them apart without reading either.
 *
 * A rounded value and no star: at eighteen pixels a star is a smudge, and "4.5" is
 * already the whole sentence.
 */
export function ratingBadgeHtml(rating: number | null | undefined): string {
  if (typeof rating !== 'number' || !(rating > 0)) return '';
  const label = Number.isInteger(rating) ? String(rating) : rating.toFixed(1);
  // Its amber and white live in ratingBadge.css, beside the list's badge of the same look.
  return `<span class="trek-rating-badge" style="
    position:absolute;bottom:-4px;right:-4px;
    min-width:18px;height:18px;border-radius:9px;
    padding:0 4px;
    border:1.5px solid rgba(255,255,255,0.92);
    box-shadow:0 1px 4px rgba(0,0,0,0.25);
    display:flex;align-items:center;justify-content:center;
    font-size:9px;font-weight:800;
    font-family:var(--font-system);line-height:1;
    box-sizing:border-box;white-space:nowrap;
  ">${label}</span>`;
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
