import { readFileSync } from 'node:fs';
import type { BookingImportPreviewItem } from '@trek/shared';
import { placeCountryResolver } from '../atlas/place-countries';

const normalize = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const countries = new Map<string, string>();
const localities = new Map<string, string>();
const generic = new Set('hotel resort island beach city central airport park port station walk tour suites inn grand villa garden sunset market plaza center centre street road room travel international transfer guide booking ticket restaurant bay harbor harbour north east south west'.split(' '));

function loadPlaces() {
  if (localities.size) return;
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  const rows: { name: string; country: string }[] = JSON.parse(readFileSync(require.resolve('cities.json'), 'utf8'));
  for (const { name, country } of rows) {
    const key = normalize(name);
    for (const label of new Set([key, key.replace(/ city$/, '')])) {
      if (label.length < 4 || generic.has(label)) continue;
      const previous = localities.get(label);
      localities.set(label, previous === undefined || previous === country ? country : '');
    }
  }
  for (const code of new Set(rows.map(({ country }) => country))) countries.set(normalize(names.of(code) ?? code), code);
  countries.set('usa', 'US');
  for (const [place, code] of Object.entries({
    boracay: 'PH', palawan: 'PH', siargao: 'PH', bohol: 'PH', 'clark freeport': 'PH',
    bali: 'ID', lombok: 'ID', hokkaido: 'JP', 'koh samui': 'TH', santorini: 'GR', maui: 'US',
  })) localities.set(place, code);
}

function lookup(text: string, index: ReadonlyMap<string, string>, title = false) {
  const tokens = normalize(text).split(' ').slice(0, 64);
  const found = new Set<string>();
  for (let start = 0; start < tokens.length; start++) {
    for (let size = Math.min(6, tokens.length - start); size; size--) {
      const phrase = tokens.slice(start, start + size).join(' ');
      if (title && phrase.length < 5) continue;
      const code = index.get(phrase);
      if (code === undefined) continue;
      if (code) found.add(code);
      start += size - 1;
      break;
    }
  }
  return found.size > 1 ? '' : [...found][0];
}

export function bookingCountry(
  item: BookingImportPreviewItem, resolve: ReturnType<typeof placeCountryResolver>,
  countryOf: (code: string) => string | null, known?: { country: string; cities: ReadonlySet<string> },
): string | undefined {
  const venue = item._venue;
  if (venue?.lat != null && venue.lng != null) {
    const code = resolve({ lat: venue.lat, lng: venue.lng, address: venue.address ?? null }, null);
    if (code) return code;
  }
  loadPlaces();
  const address = `${venue?.address ?? ''} ${item.location ?? ''}`;
  const explicit = lookup(address, countries);
  if (explicit !== undefined) return explicit;
  const ports = new Set(item.endpoints?.flatMap(({ code }) => code && countryOf(code) || []));
  if (ports.size) return ports.size === 1 ? [...ports][0] : '';
  for (const [text, title] of [[address, false], [venue?.name ?? '', true], [item.title, true]] as const) {
    if (!text) continue;
    const located = (title ? lookup(text, countries, true) : undefined) ?? lookup(text, localities, title);
    if (located !== undefined) return located;
    const label = ` ${normalize(text)} `;
    if (known && [...known.cities].some((city) => {
      const key = normalize(city);
      return key.length >= 3 && !generic.has(key) && label.includes(` ${key} `);
    })) return known.country;
  }
  return undefined;
}