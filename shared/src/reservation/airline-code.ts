const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value : null);
const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : null;

/**
 * The code a flight booking stores for one of its airlines, or null.
 *
 * AirTrail names the airline and gives its code; the name stands in `airline` and
 * the code beside it in `airline_code`, on the booking and on each leg. A booking
 * whose airline was changed since, or whose legs were imported before they held a
 * code, still has the right one only where the name matches, so it is looked up by
 * the name. `leg` is the stored leg it is asked for, whose own code comes first.
 */
export function storedAirlineCode(metadata: unknown, airline: unknown, leg?: unknown): string | null {
  const booking = record(metadata);
  const name = text(airline);
  if (!booking || !name) return null;
  const legs: unknown[] = Array.isArray(booking.legs) ? booking.legs : [];
  for (const entry of [leg, ...legs, booking]) {
    const named = record(entry);
    if (named?.airline === name && text(named.airline_code)) return text(named.airline_code);
  }
  return null;
}
