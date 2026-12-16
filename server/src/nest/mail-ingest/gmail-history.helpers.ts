import { placeCountryResolver } from '../atlas/place-countries';
import { bookingCountry } from './gmail-history.places';
import type { TripOption } from './mail-ingest-checks';
import { gmailHistoryExpenseSchema, type BookingImportPreviewItem } from '@trek/shared';

import { z } from 'zod';

const calendarDate = z.iso.date();

const words = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

export function tripCountries(trip: TripOption, resolve = placeCountryResolver()) {
  const countries = new Set<string>();
  for (const place of trip.places) {
    const country = resolve(place, null);
    if (country && /^[A-Z]{2}$/.test(country)) countries.add(country);
  }
  return countries;
}

type Destination = HistoricalVisit & { country: string; trip?: TripOption; cities: Set<string> };

export function historicalDestinations(
  trips: readonly TripOption[],
  visits: ReturnType<typeof discoverHistoricalVisits>,
  items: readonly BookingImportPreviewItem[],
  airport: (code: string) => { country: string | null; city?: string | null } | null,
) {
  const resolve = placeCountryResolver();
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  const destinations: Destination[] = [];
  let incomplete = false;
  for (const trip of trips) {
    const { start_date, end_date } = trip;
    if (!start_date || !end_date) continue;
    const countries = tripCountries(trip, resolve);
    if (!countries.size) {
      for (const visit of visits) {
        if (start_date !== visit.start_date || end_date !== visit.end_date) continue;
        const arrival = items[visit.flightIndexes[0]].endpoints?.find((endpoint) => endpoint.role === 'to');
        const city = arrival?.code && airport(arrival.code)?.city;
        const labels = [names.of(visit.country), city];
        if (labels.some((label) => label && words(trip.title).includes(words(label)))) countries.add(visit.country);
      }
    }
    for (const country of countries)
      destinations.push({ country, start_date, end_date, trip, flightIndexes: [], cities: new Set() });
  }
  for (const visit of visits) {
    const candidates = destinations.filter((entry) => entry.trip && entry.country === visit.country &&
      entry.start_date <= visit.end_date && entry.end_date >= visit.start_date);
    const [match] = candidates;
    if (candidates.length === 1 && match.start_date <= visit.start_date && match.end_date >= visit.end_date) {
      match.flightIndexes.push(...visit.flightIndexes);
    } else if (candidates.length || trips.some((trip) => trip.start_date === visit.start_date && trip.end_date === visit.end_date)) {
      incomplete = true;
    } else {
      destinations.push({ ...visit, cities: new Set() });
    }
  }
  for (const entry of destinations) {
    for (const place of entry.trip?.places ?? []) {
      if (resolve(place, null) === entry.country && place.name) entry.cities.add(place.name);
    }
    for (const index of entry.flightIndexes) {
      for (const endpoint of items[index].endpoints ?? []) {
        const port = endpoint.code && airport(endpoint.code);
        if (port && port.country === entry.country && port.city) entry.cities.add(port.city);
      }
    }
  }
  destinations.sort((left, right) => right.start_date.localeCompare(left.start_date));
  return { destinations, incomplete };
}

export function includeStays(destinations: Destination[], items: BookingImportPreviewItem[], today: string) {
  const resolve = placeCountryResolver();
  const stays: Destination[] = [];
  for (const item of items) {
    const start = item._accommodation?.check_in?.slice(0, 10);
    const end = item._accommodation?.check_out?.slice(0, 10);
    if (item.needs_review || !start || !end || !calendarDate.safeParse(start).success ||
      !calendarDate.safeParse(end).success || start >= end || end > today) continue;
    const country = bookingCountry(item, resolve, () => null);
    if (!country || destinations.some((visit) => visit.country === country && start <= visit.end_date && end >= visit.start_date)) continue;
    stays.push({ country, start_date: start, end_date: end, cities: new Set(), flightIndexes: [] });
  }
  let last: Destination | undefined;
  for (const stay of stays.sort((left, right) => left.country.localeCompare(right.country) || left.start_date.localeCompare(right.start_date))) {
    if (last && last.country === stay.country && stay.start_date <= last.end_date) {
      if (stay.end_date > last.end_date) last.end_date = stay.end_date;
    } else {
      destinations.push(stay);
      last = stay;
    }
  }
  destinations.sort((left, right) => right.start_date.localeCompare(left.start_date));
}

const phrases = (values: (string | null | undefined)[]) => [...new Set(values
  .map((value) => value?.trim()).filter((value) => value && /^[\p{L}\p{N} .'-]{3,48}$/u.test(value)))]
  .slice(0, 14).map((value) => `"${value}"`).join(' ');
const shifted = (date: string, days: number) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10).replaceAll('-', '/');

export function adaptiveSearches(destinations: Destination[], items: BookingImportPreviewItem[],
  expenses: z.infer<typeof gmailHistoryExpenseSchema>[], countryOf: (code: string) => string | null) {
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  const visits = destinations.slice(0, 8);
  const searches = new Set<string>();
  const clues = visits.flatMap((visit) => [names.of(visit.country), ...[...visit.cities].slice(0, 2)]);
  for (const visit of visits) {
    const bookings = historicalRelatedItems(visit.flightIndexes.map((index) => items[index]), items, visit, countryOf, visit.cities).items;
    const receipts = historicalExpenses(expenses, bookings, visit).expenses;
    const stays = bookings.flatMap((item) => item._accommodation ? [item._accommodation] : []);
    let covered = visit.start_date;
    for (const stay of stays.sort((left, right) => (left.check_in ?? '').localeCompare(right.check_in ?? ''))) {
      if (stay.check_in && stay.check_in.slice(0, 10) <= covered && stay.check_out && stay.check_out.slice(0, 10) > covered)
        covered = stay.check_out.slice(0, 10);
    }
    const refs = bookings.map((item) => item.confirmation_number?.trim().toLowerCase());
    const unpaid = refs.filter((ref) => ref && !receipts.some((receipt) => receipt.reference?.trim().toLowerCase() === ref));
    const unmatched = receipts.filter((receipt) => !receipt.reference || !refs.includes(receipt.reference.trim().toLowerCase()));
    const missing = phrases([...unpaid, ...unmatched.flatMap((receipt) => [receipt.reference, receipt.merchant])]);
    const labels = [names.of(visit.country), ...visit.cities, visit.trip?.currency,
      ...bookings.flatMap((item) => [item.location, item._venue?.name, ...(item.endpoints ?? []).map(({ code }) => code && countryOf(code) === visit.country ? code : null)]),
      ...receipts.flatMap((receipt) => [receipt.currency, receipt.merchant]), ...bookings.map((item) => item.title)];
    clues.push(...labels);
    const places = phrases(labels);
    const scope = `${historicalScope()} -category:promotions after:${shifted(visit.start_date, -366)} before:${shifted(visit.end_date, 32)}`;
    if (missing) searches.add(`${scope} {${missing}}`);
    if (covered < visit.end_date && places) searches.add(`${scope} {hotel hostel resort Airbnb Agoda accommodation "check-in" lodging} {${places}}`);
  }
  if (!visits.length) return [];
  const range = `after:${shifted(visits.at(-1)!.start_date, -2)} before:${shifted(visits.map((visit) => visit.end_date).sort().at(-1)!, 32)}`;
  const places = phrases(clues);
  const categories = ['taxi Grab Uber transfer ferry bus train rental', 'restaurant dining delivery food GrabFood',
    'tour activity voucher Klook Viator attraction', 'esim roaming "data plan"', 'receipt refund payment invoice purchase shopping',
    'visa "boarding pass" "travel insurance" "entry permit"', 'hotel hostel Airbnb Agoda accommodation "check-in"'];
  return [...[...searches].slice(0, 8), ...categories.map((category, index) =>
    `${historicalScope()} -category:promotions {${category}} ${index < 2 || index === 4 ? range : ''} ${places ? `{${places}}` : ''}`)];
}

import { reference as paymentReference } from './gmail-evidence';

export function historicalExpenses(
  expenses: readonly z.infer<typeof gmailHistoryExpenseSchema>[],
  bookings: readonly BookingImportPreviewItem[],
  visit: { country: string; start_date: string; end_date: string },
) {
  const references = new Set(bookings.map(item => paymentReference(item.confirmation_number)).filter(key => key.length >= 4));
  const seen = new Set<string>();
  const matched = expenses.filter((expense) => {
    if (
      !gmailHistoryExpenseSchema.safeParse(expense).success ||
      expense.country !== visit.country ||
      (expense.date > visit.end_date && !(expense.kind === 'refund' && references.has(paymentReference(expense.reference)) &&
        Date.parse(expense.date) - Date.parse(visit.end_date) <= 90 * 86400000))
    )
      return false;
    const reference = paymentReference(expense.reference);
    if (expense.date < visit.start_date && (!reference || !references.has(reference))) return false;
    const key = JSON.stringify([
      expense.merchant.trim().toLowerCase(),
      expense.date,
      expense.amount,
      expense.currency,
      expense.kind ?? 'charge',
      reference,
    ]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { expenses: matched.slice(0, 500), truncated: matched.length > 500 };
}

function historicalScope(year?: number): string {
  return `-in:trash -in:spam${year === undefined ? '' : ` before:${year + 1}/02/01`}`;
}

export function historicalRelatedQuery(year?: number): string {
  return `${historicalScope(year)} {reservation booking receipt invoice transaction payment purchase "amount paid" "order confirmation" itinerary hotel hostel accommodation Airbnb Agoda "check-in" ticket voucher activity tour attraction Klook Viator GetYourGuide taxi rideshare ride Grab Uber Bolt Gojek transfer train ferry bus rental restaurant dining food GrabFood Foodpanda delivery "boarding pass"}`;
}

export function historicalRelatedItems(
  flights: readonly BookingImportPreviewItem[],
  related: readonly BookingImportPreviewItem[],
  visit: { country: string; start_date: string; end_date: string },
  countryOf: (code: string) => string | null,
  cities: ReadonlySet<string> = new Set(),
): { items: BookingImportPreviewItem[]; truncated: boolean } {
  const resolve = placeCountryResolver();
  const matches = related.filter((item) => {
    if (item.type === 'flight') {
      const departure = item.endpoints?.find((endpoint) => endpoint.role === 'from')?.local_date;
      const arrival = item.endpoints?.find((endpoint) => endpoint.role === 'to')?.local_date;
      if (departure && item.reservation_time && item.reservation_time.slice(0, 10) !== departure) return false;
      if (arrival && item.reservation_end_time && item.reservation_end_time.slice(0, 10) !== arrival) return false;
      return item.endpoints?.some((endpoint) => {
        const date = endpoint.local_date ?? (endpoint.role === 'to' ? item.reservation_end_time : item.reservation_time)?.slice(0, 10);
        return date && calendarDate.safeParse(date).success && visit.start_date <= date && date <= visit.end_date &&
          endpoint.code && countryOf(endpoint.code) === visit.country;
      });
    }
    const date =
      item._accommodation?.check_in?.slice(0, 10) ??
      item.reservation_time?.slice(0, 10) ??
      item.endpoints?.find((endpoint) => endpoint.role === 'from')?.local_date;
    if (!date || !calendarDate.safeParse(date).success || date < visit.start_date || date > visit.end_date)
      return false;
    return bookingCountry(item, resolve, countryOf, { country: visit.country, cities }) === visit.country;
  });
  const seen = new Set<string>();
  const unique = [...flights, ...matches].filter((item) => {
    const endpoints = item.endpoints?.map(({ role, code, local_date, local_time }) => [
      role,
      code,
      local_date,
      local_time,
    ]);
    const key = JSON.stringify([item.type, item.confirmation_number, item.reservation_time, item.title, endpoints]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { items: unique.slice(0, 500), truncated: unique.length > 500 };
}

export interface HistoricalVisit {
  start_date: string;
  end_date: string;
  flightIndexes: number[];
}

export function discoverHistoricalVisits(
  items: readonly BookingImportPreviewItem[],
  countryOf: (code: string) => string | null,
  today: string,
): (HistoricalVisit & { country: string })[] {
  const candidates = new Set<string>();
  for (const item of items) {
    const destination = item.endpoints?.find((endpoint) => endpoint.role === 'to');
    const country = destination?.code ? countryOf(destination.code) : null;
    const arrival = destination?.local_date ?? item.reservation_end_time?.slice(0, 10);
    if (country && arrival && calendarDate.safeParse(arrival).success)
      candidates.add(`${country}:${arrival.slice(0, 7)}`);
  }
  const visits = new Map<string, HistoricalVisit & { country: string }>();
  for (const candidate of candidates) {
    const [country, month] = candidate.split(':');
    for (const visit of historicalVisits(items, country, month, countryOf)) {
      if (visit.start_date > today) continue;
      if (visit.end_date >= today) {
        const first = items[visit.flightIndexes[0]].endpoints?.find((endpoint) => endpoint.role === 'from')?.code;
        const last = items[visit.flightIndexes[visit.flightIndexes.length - 1]].endpoints?.find((endpoint) => endpoint.role === 'to')?.code;
        if (!first || !last || !countryOf(first) || countryOf(first) !== countryOf(last)) continue;
      }
      visits.set(`${country}:${visit.start_date}:${visit.end_date}`, { ...visit, country });
    }
  }
  const airport = (index: number, role: 'from' | 'to') =>
    items[index].endpoints?.find((endpoint) => endpoint.role === role)?.code;
  const stops = [...visits.values()].filter((visit) =>
    visit.start_date === visit.end_date && visit.flightIndexes.length === 2);
  for (const stay of visits.values()) {
    if (stay.start_date === stay.end_date) continue;
    for (const inbound of stops) {
      if (inbound.start_date !== stay.start_date || inbound.country === stay.country) continue;
      const outbound = visits.get(`${inbound.country}:${stay.end_date}:${stay.end_date}`);
      if (!outbound || outbound.flightIndexes.length !== 2) continue;
      const [first, entry] = inbound.flightIndexes;
      const [exit, last] = outbound.flightIndexes;
      if (!stay.flightIndexes.includes(entry) || !stay.flightIndexes.includes(exit)) continue;
      const hub = airport(first, 'to');
      if (!hub || airport(entry, 'from') !== hub || airport(exit, 'to') !== hub || airport(last, 'from') !== hub) continue;
      if (airport(first, 'from') !== airport(last, 'to')) continue;
      stay.flightIndexes = [...new Set([first, ...stay.flightIndexes, last])];
      visits.delete(`${inbound.country}:${stay.start_date}:${stay.start_date}`);
      visits.delete(`${inbound.country}:${stay.end_date}:${stay.end_date}`);
      break;
    }
  }
  return [...visits.values()].sort((left, right) => right.start_date.localeCompare(left.start_date));
}

export function historicalFlightQuery(year?: number): string {
  return `${historicalScope(year)} {flight itinerary "e-ticket" eticket "boarding pass" "electronic ticket" "Philippine Airlines" "Cebu Pacific" "Cathay Pacific"}`;
}

export function flightMailPreview(mail: { subject: string | null; body: string }) {
  const clean = (text: string) => text
    .replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+|<[^>\n]{0,300}>/gi, ' ')
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ')
    .trim();
  const lines = mail.body.slice(0, 12000).split(/\r?\n/).map(clean).filter(Boolean);
  const flightLine = /\b(?:flights?|boarding|arrivals?|departures?|departing|arriving|itinerary|e-ticket|gate|terminal)\b/i;
  const match = lines.findIndex((line) => flightLine.test(line));
  return {
    subject: clean(mail.subject ?? '').slice(0, 100),
    snippet: match < 0 ? '' : lines.slice(match, match + 4).filter((line) => flightLine.test(line)).join(' ').slice(0, 180),
  };
}

export function inferHistoricalVisit(
  items: readonly BookingImportPreviewItem[],
  country: string,
  month: string,
  countryOf: (code: string) => string | null,
): HistoricalVisit | null {
  const visits = historicalVisits(items, country, month, countryOf);
  return visits.length === 1 ? visits[0] : null;
}

function historicalVisits(
  items: readonly BookingImportPreviewItem[],
  country: string,
  month: string,
  countryOf: (code: string) => string | null,
): HistoricalVisit[] {
  const seen = new Set<string>();
  const flights = items
    .flatMap((item, index) => {
      if (item.type !== 'flight' || item.needs_review) return [];
      const from = item.endpoints?.find((endpoint) => endpoint.role === 'from');
      const to = item.endpoints?.find((endpoint) => endpoint.role === 'to');
      if (!from?.code || !to?.code) return [];
      const departure = from.local_date ?? item.reservation_time?.slice(0, 10);
      const arrival = to.local_date ?? item.reservation_end_time?.slice(0, 10);
      if (
        !departure ||
        !arrival ||
        !calendarDate.safeParse(departure).success ||
        !calendarDate.safeParse(arrival).success ||
        arrival < departure
      )
        return [];
      const origin = countryOf(from.code);
      const destination = countryOf(to.code);
      if (!origin || !destination) return [];
      const key = `${from.code}:${to.code}:${departure}:${arrival}`;
      if (seen.has(key)) return [];
      seen.add(key);
      const reference = item.confirmation_number?.trim().toUpperCase();
      return [{ index, departure, arrival, origin, destination, reference }];
    })
    .sort((left, right) => left.departure.localeCompare(right.departure));
  const visits: HistoricalVisit[] = [];
  let entry: (typeof flights)[number] | null = null;
  const priorArrivals = new Set<string>();
  for (const flight of flights) {
    if (flight.origin !== country && flight.destination === country) {
      if (entry) priorArrivals.add(entry.reference ?? '');
      entry = flight;
    } else if (flight.origin === country && flight.destination !== country && entry) {
      const paired = entry.reference && entry.reference === flight.reference && !priorArrivals.has(entry.reference);
      if (
        (!priorArrivals.size || paired) &&
        flight.departure >= entry.arrival &&
        entry.arrival.slice(0, 7) <= month &&
        flight.departure.slice(0, 7) >= month
      ) {
        visits.push({
          start_date: entry.arrival,
          end_date: flight.departure,
          flightIndexes: flights
            .filter((candidate) => candidate.departure >= entry!.departure && candidate.departure <= flight.departure)
            .map((candidate) => candidate.index),
        });
      }
      entry = null;
      priorArrivals.clear();
    }
  }
  return visits;
}
