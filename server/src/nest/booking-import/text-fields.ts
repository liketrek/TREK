import type { KiReservation } from './kitinerary.types';

/** The fields the mapper reads as text, wherever in a node they stand. */
const TEXT_FIELDS: ReadonlySet<string> = new Set([
  'reservationNumber',
  'flightNumber',
  'trainNumber',
  'trainName',
  'busNumber',
  'busName',
  'name',
  'iataCode',
  'make',
  'model',
  'telephone',
  'url',
]);

function asText(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  return typeof value === 'number' ? String(value) : undefined;
}

function convert(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(convert);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, TEXT_FIELDS.has(key) ? asText(entry) : convert(entry)]),
  );
}

/**
 * A node with its text fields as text. A model can answer `"trainNumber": 9612`
 * without quotes, and only the `@type` of a node is validated before the mapper.
 */
export function withTextFields(node: KiReservation): KiReservation {
  return convert(node) as KiReservation;
}
