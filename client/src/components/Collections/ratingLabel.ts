/** A vote average as the badge on a place's picture shows it: whole stars bare, the rest to one place. */
export const ratingLabel = (rating: number): string => (Number.isInteger(rating) ? String(rating) : rating.toFixed(1));

/** The badge text of an average, or null when there is no vote to show. */
export function ratingBadge(average: number | null | undefined): string | null {
  return typeof average === 'number' && average > 0 ? ratingLabel(average) : null;
}
