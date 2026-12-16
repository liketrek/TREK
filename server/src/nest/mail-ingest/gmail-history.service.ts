import { ADDON_IDS } from '../../addons';
import { AddonsService } from '../addons/addons.service';
import { AirportsService } from '../airports/airports.service';
import { BudgetService } from '../budget/budget.service';
import { DomainError } from '../common/domain-error';
import { UnitOfWork } from '../database/unit-of-work';
import { DaysService } from '../days/days.service';
import { PermissionsService } from '../permissions/permissions.service';
import { RealtimeService } from '../realtime/realtime.service';
import { ReservationsService } from '../reservations/reservations.service';
import { TripsService } from '../trips/trips.service';
import {
  discoverHistoricalVisits,
  flightMailPreview,
  historicalDestinations,
  historicalExpenses,
  historicalFlightQuery,
  historicalRelatedItems,
  historicalRelatedQuery,
  inferHistoricalVisit,
  tripCountries,
} from './gmail-history.helpers';
import { GmailHistoryStore, type HistoryDocument, type HistoryPreview } from './gmail-history.store';
import { attachmentText, discoveryAttachments } from './gmail-attachments';
import { choiceKeys, evidence, merchantKey } from './gmail-evidence';
import { GmailService } from './gmail.service';
import { MailIngestApplyService } from './mail-ingest-apply.service';
import { adaptiveSearches, includeStays } from './gmail-history.helpers';
import type { TripOption } from './mail-ingest-checks';
import { downloadListingPhoto, withBookingPhotos } from './gmail-booking-photos';
import { MailIngestReadingService } from './mail-ingest-reading.service';
import { MailIngestTripsService } from './mail-ingest-trips.service';
import { IMPORT_SOURCES } from './mail-ingest.constants';
import { Injectable, Logger } from '@nestjs/common';
import { type BookingImportPreviewItem, type GmailDiscoveryEvent, bookingImportPreviewItemSchema, gmailHistoryExpenseSchema } from '@trek/shared';

import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';

type ScanIssues = NonNullable<Extract<GmailDiscoveryEvent, { type: 'complete' }>['result']['issues']>;
type ScanMessage = NonNullable<Extract<GmailDiscoveryEvent, { type: 'phase' }>['message']>;
type ParsedHistory = {
  files?: { name: string; size: number; digest: string }[];
  items: BookingImportPreviewItem[];
  expenses: z.infer<typeof gmailHistoryExpenseSchema>[];
  incomplete: boolean;
};

const checkpoint = z.object({
  expires: z.number().int().positive(),
  parsed: z.object({
    files: z.array(z.object({ name: z.string(), size: z.number().int().nonnegative(), digest: z.string().regex(/^[a-f0-9]{64}$/) })).optional(),
    items: z.array(bookingImportPreviewItemSchema).max(500).refine(items => !items.some(item => item.needs_review)),
    expenses: z.array(gmailHistoryExpenseSchema).max(500),
    incomplete: z.literal(false),
  }),
});

function savedEntries<Value>(raw: string | null | undefined, schema: z.ZodType<Value>, limit: number) {
  const entries = new Map<string, Value>();
  if (!raw || Buffer.byteLength(raw) > 512 * 1024) return entries;
  let rows: unknown;
  try { rows = JSON.parse(raw); } catch { return entries; }
  if (!Array.isArray(rows)) return entries;
  const pair = z.tuple([z.string().regex(/^[a-f0-9]{64}$/), schema]);
  for (const row of rows.slice(-limit)) {
    const result = pair.safeParse(row);
    if (result.success) entries.set(result.data[0], result.data[1]);
  }
  return entries;
}

@Injectable()
export class GmailHistoryService {
  private readonly recent = new Map<string, { expires: number; parsed: ParsedHistory }>();
  constructor(
    private readonly gmail: GmailService,
    private readonly reading: MailIngestReadingService,
    private readonly airports: AirportsService,
    private readonly previews: GmailHistoryStore,
    private readonly apply: MailIngestApplyService,
    private readonly trips: TripsService,
    private readonly days: DaysService,
    private readonly permissions: PermissionsService,
    private readonly realtime: RealtimeService,
    private readonly uow: UnitOfWork,
    private readonly budget: BudgetService,
    private readonly addons: AddonsService,
    private readonly destinations: MailIngestTripsService,
    private readonly reservations: ReservationsService,
  ) {}

  async discover(userId: number, emit?: (event: GmailDiscoveryEvent) => void, focus?: string, full = false, gaps = false) {
    const started = Date.now();
    const cache = new Map<string, ParsedHistory>();
    const today = new Date().toISOString().slice(0, 10);
    const currentMonth = today.slice(0, 7);
    if (focus && focus > currentMonth) throw new DomainError(400, 'Choose a current or past month.');
    const countryOf = (code: string) => this.airports.findByIata(code)?.country ?? null;
    const items: BookingImportPreviewItem[] = [];
    const expenses: ParsedHistory['expenses'] = [];
    const issues: ScanIssues = {};
    const report = (reason: keyof ScanIssues, count = 1) => {
      issues[reason] = (issues[reason] ?? 0) + count;
    };
    const incomplete = () => Object.keys(issues).length > 0;
    for (const [key, entry] of this.recent) if (entry.expires <= started) this.recent.delete(key);
    const profile = await this.gmail.discoveryProfile?.(userId);
    const stored = full ? undefined : await this.gmail.loadDiscovery?.(userId, 'reads').catch(() => undefined);
    const reads = savedEntries<{ expires: number; parsed: ParsedHistory }>(stored, checkpoint, 400);
    for (const [key, entry] of reads) if (entry.expires <= started) reads.delete(key);
    let dirty = 0;
    const flush = async (generation: string) => {
      if (!dirty) return;
      while (reads.size > 400) reads.delete(reads.keys().next().value!);
      let serialized = JSON.stringify([...reads]);
      while (Buffer.byteLength(serialized) > 512 * 1024) {
        for (const key of [...reads.keys()].slice(0, 20)) reads.delete(key);
        serialized = JSON.stringify([...reads]);
      }
      await this.gmail.saveDiscovery?.(userId, generation, 'reads', serialized).catch(() => undefined);
      dirty = 0;
    };
    const scan = async (phase: 'flights' | 'related', query: string, priority?: string, generation?: string, targeted?: string[], limit?: number) => {
      const phaseStart = Date.now();
      const previous = cache.size;
      let parseMs = 0;
      let firstMessageMs: number | undefined;
      emit?.({ type: 'phase', phase, checked: cache.size });
      const readKey = (id: string, current: string) => createHash('sha256').update(JSON.stringify(['attachments-v3', userId, current, profile, phase, id])).digest('hex');
      const previousFor = (key: string) => full ? undefined : reads.get(key) ?? (profile ? undefined : this.recent.get(key));
      const result = await this.gmail.historicalMessages(userId, query, {
        replay: (id, current) => {
          const entry = previousFor(readKey(id, current));
          if (!entry || entry.expires <= Date.now()) return;
          return async () => {
            const parsed = structuredClone(entry.parsed);
            cache.set(id, parsed);
            items.push(...parsed.items);
            expenses.push(...parsed.expenses);
            for (const item of parsed.items) emit?.({ type: 'booking', item });
            emit?.({ type: 'phase', phase, checked: cache.size, message: {
              number: cache.size, subject: '', stage: 'done', bookings: parsed.items.length,
              receipts: parsed.expenses.length, files: parsed.files?.length ?? 0,
            } });
          };
        },
        priority,
        targeted, limit,
        generation,
        calendar: {
          current: currentMonth, focus,
          progress: (period) => emit?.({ type: 'phase', phase, checked: cache.size, ...(!targeted && { period }) }),
        },
        seen: cache,
        consume: async (message, current) => {
          const parseStart = Date.now();
          firstMessageMs ??= parseStart - phaseStart;
          const key = readKey(message.id, current);
          const previousRead = previousFor(key);
          if (previousRead && previousRead.expires > Date.now()) cache.set(message.id, structuredClone(previousRead.parsed));
          const parsed = await this.parse(userId, [message], cache, { emit, generation: current, phase, report });
          if (!previousRead && !parsed.incomplete && cache.has(message.id) &&
            !parsed.items.some((item) => item.needs_review)) {
            if (this.recent.size >= 400) this.recent.delete(this.recent.keys().next().value!);
            const entry = { expires: Date.now() + 7 * 86400000, parsed: structuredClone(cache.get(message.id)!) };
            if (!profile) this.recent.set(key, { ...entry, expires: Date.now() + 900000 });
            reads.set(key, entry);
            if (++dirty >= 8) await flush(current);
          }
          parseMs += Date.now() - parseStart;
          items.push(...parsed.items);
          expenses.push(...parsed.expenses);
          emit?.({ type: 'phase', phase, checked: cache.size });
        },
      });
      await flush(result.generation);
      Logger.log({
        event: 'gmail.history.phase', phase, checked: cache.size - previous,
        elapsedMs: Date.now() - phaseStart, firstMessageMs, parseMs, truncated: result.truncated,
      }, GmailHistoryService.name);
      return result;
    };
    const flightQuery = historicalFlightQuery();
    const flights = await scan('flights', flightQuery,
      `${flightQuery} -category:promotions {subject:itinerary subject:"e-ticket" subject:eticket subject:"flight confirmation" subject:"booking confirmation" subject:"boarding pass" subject:"electronic ticket"}`);
    emit?.({ type: 'phase', phase: 'dates', checked: cache.size });
    const person = await this.destinations.person(userId);
    if (!person) throw new DomainError(403, 'Account unavailable.');
    const saved = await this.destinations.historicalTrips(person, today);
    const matchTrips = () => {
      const result = historicalDestinations(saved.trips, discoverHistoricalVisits(items, countryOf, today),
        items, (code) => this.airports.findByIata(code));
      includeStays(result.destinations, items, today);
      return result;
    };
    let matches = matchTrips();
    const beforeRelated = cache.size;
    const query = matches.destinations.length ? historicalRelatedQuery() :
      '-in:trash -in:spam -category:promotions {hotel hostel Airbnb Agoda "check-in" accommodation "reservation confirmation"}';
    const countries = new Intl.DisplayNames(['en'], { type: 'region' });
    const places = new Set(matches.destinations.slice(0, 8).map(({ country }) => `"${countries.of(country) ?? country}"`));
    const related = await scan('related', query, places.size ? `${query} {${[...places].join(' ')}}` : undefined,
      flights.generation, undefined, focus ? 100 : 60);
    matches = matchTrips();
    let limited = related.truncated;
    const searched = new Set<string>();
    for (let pass = 0; !focus && pass < 2; pass++) {
      const plan = adaptiveSearches(matches.destinations, items, expenses, countryOf).filter((term) => !searched.has(term));
      if (gaps && !pass) {
        const missing = matches.destinations.slice(0, 8).flatMap(visit => evidence({ ...visit, userId,
          generation: flights.generation, expires: started, truncated: false,
          items: historicalRelatedItems([], items.filter(item => item._accommodation), visit, countryOf, visit.cities).items,
        }, new Map()).gaps.map(gap => `-in:trash -in:spam after:${gap.start.replaceAll('-', '/')} before:${gap.end.replaceAll('-', '/')} {hotel stay checkout transport taxi ferry train Grab receipt}`));
        plan.unshift(...missing.slice(0, 8));
      }
      const remaining = 100 - (cache.size - beforeRelated);
      if (!plan.length || remaining <= 0) break;
      const targets = plan.slice(0, pass ? 4 : 15);
      targets.forEach((term) => searched.add(term));
      const previous = cache.size;
      const result = await scan('related', targets[0], undefined, flights.generation, targets, pass ? remaining : remaining - 10);
      limited ||= result.truncated;
      if (previous === cache.size) break;
      matches = matchTrips();
    }
    if (limited) report('relatedLimit');
    const destinations = matches.destinations.length;
    if (flights.truncated) report('flightLimit');
    if (saved.truncated) report('savedLimit');
    if (matches.incomplete) report('ambiguous');
    emit?.({ type: 'phase', phase: 'review', checked: cache.size, destinations });
    const relatedBookings = items.filter((item) => item.type !== 'flight' || item.needs_review);
    const owners = new Map<object, number>();
    const candidates = matches.destinations.map((visit) => {
      const matched = historicalRelatedItems(
        visit.flightIndexes.map((index) => items[index]),
        visit.trip ? items : relatedBookings,
        visit,
        countryOf,
        visit.cities,
      );
      const receipts = historicalExpenses(expenses, matched.items, visit);
      if (matched.truncated || receipts.truncated) report('itemLimit');
      for (const entry of [...matched.items, ...receipts.expenses]) owners.set(entry, (owners.get(entry) ?? 0) + 1);
      return { visit, items: matched.items, expenses: receipts.expenses };
    });
    if ([...owners.values()].some((count) => count > 1)) report('ambiguous');
    const unique = (entry: object) => owners.get(entry) === 1;
    const previews = [];
    for (const candidate of candidates) {
      const { visit } = candidate;
      const { trip } = visit;
      const bookings = candidate.items.filter(unique);
      const receipts = candidate.expenses.filter(unique);
      if (!bookings.length && (!trip || !receipts.length)) continue;
      if (previews.length === 8) {
        report('tripLimit');
        break;
      }
      if (trip && receipts.length && !(await this.canAddCosts(trip, userId, person.role))) {
        report('budgetAccess', receipts.length);
        receipts.length = 0;
      }
      const additions = await this.newEntries(trip, bookings, receipts);
      const target = trip && await this.reviewTarget(trip, additions.expenses);
      if (target) {
        additions.expenses = additions.expenses.filter(({ currency }) => {
          if (target.rates[currency]) return true;
          report('missingRate');
          return false;
        });
      }
      if (!additions.items.length && !additions.expenses.length) continue;
      previews.push(
        await this.retain({
          userId,
          target,
          matchedPlace: trip && tripCountries(trip).has(visit.country),
          generation: flights.generation,
          expires: Date.now() + 15 * 60_000,
          country: visit.country,
          start_date: visit.start_date,
          end_date: visit.end_date,
          truncated: incomplete(),
          ...additions,
        }, cache, () => report('fileLimit')),
      );
    }
    await this.gmail.requireGeneration(userId, flights.generation);
    for (const preview of previews) emit?.({ type: 'preview', preview });
    Logger.log({
      event: 'gmail.history.complete',
      elapsedMs: Date.now() - started,
      checked: cache.size,
      bookings: items.length,
      receipts: expenses.length,
      destinations: matches.destinations.length,
      previews: previews.length,
      issues,
    }, GmailHistoryService.name);
    return {
      previews,
      truncated: incomplete(),
      ...(incomplete() && { issues }),
    };
  }

  private async reviewTarget(trip: TripOption, expenses: ParsedHistory['expenses']) {
    const rates: Record<string, number> = { [trip.currency]: 1 };
    const currencies = new Set(expenses.map((expense) => expense.currency));
    currencies.delete(trip.currency);
    for (const currency of [...currencies].slice(0, 12)) {
      const entry: { currency: string; exchange_rate?: number } = { currency };
      try {
        await this.budget.freezeForeignRate(trip.id, entry);
      } catch {
        continue;
      }
      const rate = entry.exchange_rate;
      if (rate && rate > 0 && Number.isFinite(rate)) rates[currency] = rate;
    }
    return { id: trip.id, title: trip.title, currency: trip.currency, rates };
  }

  async confirm(
    userId: number,
    role: string,
    id: string,
    title: string,
    indexes: readonly number[],
    expenseIndexes: readonly number[] = [],
    existingTripId?: number,
    documentIndexes: readonly number[] = [],
  ) {
    const claimed = await this.previews.claim(id, userId);
    if (claimed.tripId !== undefined) return { trip_id: claimed.tripId, ...(claimed.filesFailed && { files_failed: claimed.filesFailed }) };
    const { preview } = claimed;
    let committed = false;
    try {
      if (existingTripId !== preview.target?.id) throw new DomainError(409, 'Review the destination trip again.');
      if (!preview.target && !(await this.permissions.checkPermission('trip_create', role, null, userId, false)))
        throw new DomainError(403, 'No permission to create trips.');
      if (
        (!indexes.length && (!preview.target || !expenseIndexes.length)) ||
        new Set(indexes).size !== indexes.length ||
        indexes.some((index) => !Number.isInteger(index) || !preview.items[index])
      ) {
        throw new DomainError(400, 'Choose valid bookings from this suggestion.');
      }
      await this.gmail.requireGeneration(userId, preview.generation);
      const selected = indexes.map((index) => preview.items[index]);
      const expenses = preview.expenses ?? [];
      if (
        new Set(expenseIndexes).size !== expenseIndexes.length ||
        expenseIndexes.some((index) => !Number.isInteger(index) || !expenses[index] ||
          expenses[index].kind === 'refund' || expenses[index].kind === 'fare')
      ) {
        throw new DomainError(400, 'Choose valid expenses from this suggestion.');
      }
      const selectedExpenses = expenseIndexes.map((index) => expenses[index]);
      const documents = documentIndexes.map((index) => {
        const document = preview.documents?.[index];
        if (!Number.isInteger(index) || !document ||
          (!document.info.indexes.some((target) => indexes.includes(target)) &&
           !document.info.expense_indexes.some((target) => expenseIndexes.includes(target))))
          throw new DomainError(400, 'Choose files linked to the selected bookings or expenses.');
        return document;
      });
      if (new Set(documentIndexes).size !== documents.length) throw new DomainError(400, 'Duplicate file selection.');
      const currencies = new Set(selectedExpenses.map((expense) => expense.currency));
      if (!preview.target && currencies.size > 1)
        throw new DomainError(
          422,
          'Choose expenses in one currency. Historical exchange rates are required for mixed currencies.',
        );
      const venues = await Promise.all(selected.map((item) => this.apply.historicalVenue(item)));
      await this.gmail.requireGeneration(userId, preview.generation);
      const result = await this.uow.transactional(async () => {
        const trip = await this.destination(preview, title, selectedExpenses[0]?.currency);
        if (selectedExpenses.length && !(await this.canAddCosts(trip, userId, role)))
          throw new DomainError(403, 'No permission to add expenses.');
        const additions = await this.newEntries(preview.target ? trip : undefined, selected, selectedExpenses);
        const reservationIds = new Map<number, number>();
        const budgetIds = new Map<number, number>();
        const written = [];
        for (const [index, item] of selected.entries()) {
          if (!additions.items.includes(item)) continue;
          const booking = await this.apply.writeInTx(this.apply.bindHistorical(item, trip, venues[index]));
          written.push(booking);
          reservationIds.set(indexes[index], booking.reservation.id);
        }
        const costs = [];
        for (const expense of additions.expenses) {
          const rate = expense.currency === trip.currency ? 1 : preview.target?.rates[expense.currency];
          if (!rate || !Number.isFinite(rate) || rate <= 0) throw new DomainError(422, 'Missing exchange rate.');
          const cost = await this.budget.createBudgetItem(trip.id, {
            name: expense.merchant,
            total_price: expense.amount,
            currency: expense.currency,
            exchange_rate: rate,
            category: expense.category,
            expense_date: expense.date,
            note: expense.reference,
            payers: [{ user_id: userId, amount: expense.amount }],
          });
          costs.push(cost);
          budgetIds.set(expenses.indexOf(expense), cost.id);
        }
        await this.gmail.requireGeneration(userId, preview.generation);
        return { tripId: trip.id, trip, written, costs, reservationIds, budgetIds };
      });
      committed = true;
      const failed = await this.archive(preview, result.trip, role, documents, result.reservationIds, result.budgetIds);
      await this.previews.complete(id, result.tripId, failed);
      await this.remember(userId, preview, indexes, expenseIndexes).catch(() => undefined);
      this.realtime.broadcastToUser(userId, { type: 'trips:changed' });
      for (const item of result.costs) this.realtime.broadcast(result.tripId, 'budget:created', { item });
      for (const written of result.written) await this.apply.announce(written);
      return { trip_id: result.tripId, ...(failed > 0 && { files_failed: failed }) };
    } finally {
      if (!committed) await this.previews.release(id);
    }
  }

  private async archive(
    preview: HistoryPreview, trip: TripOption, role: string, documents: HistoryDocument[],
    reservationIds: Map<number, number>, budgetIds: Map<number, number>,
  ) {
    const { userId, generation } = preview;
    const photos = [...reservationIds].flatMap(([index, reservationId]) => {
      const url = preview.items[index]._listing_photo;
      return url ? [{ url, reservationId }] : [];
    });
    const sources = new Map<string, { document: HistoryDocument; reservations: number[]; expenses: number[] }[]>();
    let remaining = photos.length;
    for (const document of documents) {
      const reservations = document.info.indexes.flatMap((index) => reservationIds.get(index) ?? []);
      const expenses = document.info.expense_indexes.flatMap((index) => budgetIds.get(index) ?? []);
      if (!reservations.length && !expenses.length) continue;
      const files = sources.get(document.messageId) ?? [];
      files.push({ document, reservations, expenses });
      sources.set(document.messageId, files);
      remaining++;
    }
    if (!remaining) return 0;
    const deadline = Date.now() + 90_000;
    try {
      if (!(await this.permissions.checkPermission('file_upload', role, trip.ownerId, userId, trip.ownerId !== userId)))
        return remaining;
      const read = sources.size ? await this.gmail.historyReader(userId, generation).catch(() => null) : null;
      if (read) for (const [messageId, files] of sources) {
        if (Date.now() >= deadline) return remaining;
        const raw = await read(messageId).catch(() => null);
        if (!raw) continue;
        const mail = this.reading.walk(raw);
        for (const { document, reservations, expenses } of files) {
          const file = mail?.attachments.find((part) => !part.inline && part.fileName === document.info.file_name &&
            createHash('sha256').update(part.data).digest('hex') === document.digest);
          if (!file) continue;
          await this.gmail.requireGeneration(userId, generation);
          try {
            await this.apply.saveHistoricalFile(trip.id, userId, {
              originalname: file.fileName, mimetype: file.mimeType, bytes: file.data,
            }, reservations, expenses);
            remaining--;
          } catch {
            continue;
          }
        }
      }
      for (const { url, reservationId } of photos) {
        if (Date.now() >= deadline) break;
        await this.gmail.requireGeneration(userId, generation);
        try {
          const bytes = await downloadListingPhoto(url);
          await this.gmail.requireGeneration(userId, generation);
          await this.apply.saveHistoricalFile(trip.id, userId, {
            originalname: `listing-${reservationId}.jpg`, mimetype: 'image/jpeg', bytes,
          }, [reservationId], [], true);
          remaining--;
        } catch {
          continue;
        }
      }
    } catch {
      return remaining;
    }
    return remaining;
  }

  private async destination(preview: HistoryPreview, title: string, currency?: string): Promise<TripOption> {
    const { userId, target, start_date, end_date } = preview;
    if (target) {
      const person = await this.destinations.person(userId);
      const trip = person && await this.destinations.editableTrip(person, target.id);
      if (!trip) throw new DomainError(403, 'Trip is no longer editable.');
      if (preview.matchedPlace && !tripCountries(trip).has(preview.country))
        throw new DomainError(409, 'Trip destination changed. Sync again.');
      if (trip.start_date !== start_date || trip.end_date !== end_date || trip.currency !== target.currency || trip.title !== target.title)
        throw new DomainError(409, 'Trip changed. Sync again.');
      return trip;
    }
    const existing = await this.trips.list(userId, null);
    if (existing.some((trip) => trip.start_date === start_date && trip.end_date === end_date))
      throw new DomainError(409, 'A trip already covers these dates. Sync again.');
    const created = await this.trips.create(userId, { title, start_date, end_date, ...(currency && { currency }) });
    const listed = await this.days.list(created.tripId);
    return {
      id: created.tripId, ownerId: userId, title, start_date, end_date, currency: created.trip?.currency ?? currency ?? 'USD',
      days: new Map(listed.days.flatMap((day) => (day.date === null ? [] : [[day.date, day.id] as const]))),
      places: [],
    };
  }

  private async canAddCosts(trip: TripOption, userId: number, role: string) {
    return await this.addons.isEnabledForTrip(trip.id, ADDON_IDS.BUDGET) &&
      await this.permissions.checkPermission('budget_edit', role, trip.ownerId, userId, trip.ownerId !== userId);
  }

  private async newEntries(trip: TripOption | undefined, items: BookingImportPreviewItem[], expenses: ParsedHistory['expenses']) {
    const bookings = trip && items.length ? await this.reservations.list(trip.id) : [];
    const costs = trip && expenses.length ? await this.budget.listBudgetItems(trip.id) : [];
    const keys = new Set(bookings.filter((booking) => typeof booking.external_source === 'string' && IMPORT_SOURCES.includes(booking.external_source))
      .map((booking) => booking.external_id).filter(Boolean));
    const normalize = (text?: string | null) => text?.trim().toLowerCase() || '';
    return {
      items: items.filter((item) => {
        const key = this.apply.externalKey(item);
        if (keys.has(key)) return false;
        keys.add(key);
        return true;
      }),
      expenses: expenses.filter((expense) => !costs.some((cost) =>
        Number(cost.total_price) === expense.amount && (cost.currency || trip?.currency) === expense.currency &&
        cost.expense_date === expense.date && normalize(cost.name) === normalize(expense.merchant) &&
        (!expense.reference || !cost.note || normalize(cost.note) === normalize(expense.reference)),
      )),
    };
  }

  async preview(userId: number, country: string, month: string) {
    const cache = new Map<string, ParsedHistory>();
    const flights = await this.gmail.historicalMessages(userId, historicalFlightQuery(Number(month.slice(0, 4))));
    const parsed = await this.parse(userId, flights.messages, cache);
    const flightItems = parsed.items;
    const countryOf = (code: string) => this.airports.findByIata(code)?.country ?? null;
    const visit = inferHistoricalVisit(flightItems, country, month, countryOf);
    if (!visit)
      throw new DomainError(
        422,
        'No single complete visit found. Check the country and month, or import the missing flight confirmations.',
      );
    const query = historicalRelatedQuery(Number(month.slice(0, 4)));
    const related = await this.gmail.historicalMessages(userId, query);
    if (related.generation !== flights.generation)
      throw new DomainError(409, 'Gmail connection changed. Search again.');
    const relatedItems = await this.parse(userId, related.messages, cache);
    const unique = historicalRelatedItems(
      visit.flightIndexes.map((index) => flightItems[index]),
      relatedItems.items,
      { ...visit, country },
      countryOf,
    );
    const receipts = historicalExpenses([...parsed.expenses, ...relatedItems.expenses], unique.items, {
      ...visit,
      country,
    });
    await this.gmail.requireGeneration(userId, flights.generation);
    const preview: HistoryPreview = {
      userId,
      generation: flights.generation,
      expires: Date.now() + 15 * 60_000,
      country,
      start_date: visit.start_date,
      end_date: visit.end_date,
      truncated:
        flights.truncated ||
        related.truncated ||
        unique.truncated ||
        receipts.truncated ||
        parsed.incomplete ||
        relatedItems.incomplete,
      items: unique.items,
      expenses: receipts.expenses,
    };
    return this.retain(preview, cache);
  }

  private async parse(
    userId: number,
    messages: readonly { id: string; raw: Buffer }[],
    cache: Map<string, ParsedHistory>,
    stream?: { emit?: (event: GmailDiscoveryEvent) => void; generation: string; phase: 'flights' | 'related'; report: (reason: keyof ScanIssues) => void },
  ) {
    const result: ParsedHistory = { items: [], expenses: [], incomplete: false };
    for (const message of messages) {
      let parsed = cache.get(message.id);
      if (!parsed) {
        let html = '';
        const mail = this.reading.walk(message.raw, (section) => {
          html += section.slice(0, 256 * 1024 - html.length);
        });
        const excerpt = stream?.emit && mail ? flightMailPreview(mail) : undefined;
        const number = cache.size + 1;
        const files = mail?.attachments?.filter((file) => !file.inline) ?? [];
        const progress = (stage: ScanMessage['stage'], bookings = 0, receipts = 0) => {
          stream?.emit?.({ type: 'phase', phase: stream.phase, message: {
            number, subject: excerpt?.subject ?? '', stage, bookings, receipts, files: files.length,
          } });
        };
        if (!mail) {
          progress('unreadable');
          stream?.report('unreadable');
          cache.set(message.id, { items: [], expenses: [], incomplete: true });
          result.incomplete = true;
          continue;
        }
        progress('bookings');
        let attachmentFailed = false;
        for (const file of discoveryAttachments(mail.attachments ?? [])) {
          try {
            const extra = await attachmentText(file, raw => this.reading.walk(raw)?.body ?? '');
            if (extra) mail.body += `\n${extra}`;
          } catch {
            attachmentFailed = true;
            stream?.report('unreadable');
          }
        }
        const bookings = await this.reading.readHistoricalBookings(message.raw, mail, userId);
        const items = withBookingPhotos(bookings.items, html);
        if (stream?.emit) {
          await this.gmail.requireGeneration(userId, stream.generation);
          const flight = items.find((item) => item.type === 'flight');
          if (flight) stream.emit({ type: 'booking', item: flight, mail: excerpt });
          for (const item of items) if (item.type !== 'flight') stream.emit({ type: 'booking', item, mail: { subject: excerpt?.subject ?? '', snippet: '' } });
        }
        const readReceipts = stream?.phase !== 'flights' || /receipt|transaction|invoice|payment/i.test(mail.subject ?? '') ||
          /\b(?:receipt|invoice|amount paid|total paid|payment received|transaction id)\b/i.test(mail.body);
        if (readReceipts) progress('receipts', items.length);
        const receipts = readReceipts
          ? await this.reading.readHistoricalExpenses(mail, userId)
          : { expenses: [], incomplete: false };
        if (bookings.incomplete) stream?.report('bookingParse');
        if (receipts.incomplete) stream?.report('receiptParse');
        parsed = {
          items,
          files: files.map((file) => ({
            name: file.fileName, size: file.data.length, digest: createHash('sha256').update(file.data).digest('hex'),
          })),
          expenses: receipts.expenses,
          incomplete: attachmentFailed || bookings.incomplete || receipts.incomplete,
        };
        cache.set(message.id, parsed);
        progress(parsed.incomplete ? 'partial' : 'done', items.length, receipts.expenses.length);
      }
      result.items.push(...parsed.items);
      result.expenses.push(...parsed.expenses);
      result.incomplete ||= parsed.incomplete;
    }
    return result;
  }

  private async choices(userId: number) {
    const saved = await this.gmail.loadDiscovery?.(userId, 'choices').catch(() => undefined);
    return savedEntries(saved, z.boolean(), 500);
  }

  private async remember(userId: number, preview: HistoryPreview, indexes: readonly number[], expenseIndexes: readonly number[]) {
    const choices = await this.choices(userId);
    const defaults = evidence(preview, choices).review;
    choiceKeys(preview).forEach((key, index) => {
      if (indexes.includes(index) || !defaults.includes(index)) choices.set(key, indexes.includes(index));
    });
    for (const index of expenseIndexes) choices.set(merchantKey(preview.country, preview.expenses![index].merchant), true);
    await this.gmail.saveDiscovery?.(userId, preview.generation, 'choices', JSON.stringify([...choices].slice(-500)));
  }

  private async retain(preview: HistoryPreview, cache: Map<string, ParsedHistory>, onLimit?: () => void) {
    const preview_id = randomUUID();
    const documents: HistoryDocument[] = [];
    for (const [messageId, parsed] of cache) {
      if (!parsed.files?.length) continue;
      const references = [
        ...parsed.items.map((item) => item.confirmation_number),
        ...parsed.expenses.map((expense) => expense.reference),
      ].map((reference) => reference?.trim().toLowerCase() || '');
      const sharedReference = references[0] && references.every((reference) => reference === references[0]);
      const sharedFlights = !parsed.expenses.length && parsed.items.every((item) => item.type === 'flight') &&
        new Set(references.filter(Boolean)).size <= 1;
      for (const file of parsed.files) {
        const matches = (ref?: string | null) => ref && ref.length >= 4 && file.name.toLowerCase().includes(ref.toLowerCase());
        const exact = parsed.items.filter((item) => item.source?.fileName === file.name || matches(item.confirmation_number));
        const receipts = parsed.expenses.filter((expense) => matches(expense.reference));
        const identified = exact.length || receipts.length;
        if (!identified && references.length > 1 && !sharedReference && !sharedFlights) continue;
        const bookings = identified ? exact : parsed.items;
        const expenses = identified ? receipts : parsed.expenses;
        const indexes = bookings.map((item) => preview.items.indexOf(item)).filter((index) => index >= 0);
        const expense_indexes = expenses.map((expense) => preview.expenses?.indexOf(expense) ?? -1).filter((index) => index >= 0);
        if (!indexes.length && !expense_indexes.length) continue;
        if (documents.length >= 500) {
          preview.truncated = true;
          onLimit?.();
          onLimit = undefined;
          break;
        }
        documents.push({ messageId, digest: file.digest, info: { file_name: file.name, size: file.size, indexes, expense_indexes } });
      }
    }
    if (documents.length) preview.documents = documents;
    await this.previews.put(preview_id, preview);
    return {
      evidence: evidence(preview, await this.choices(preview.userId)),
      preview_id,
      ...(documents.length > 0 && { documents: documents.map(({ info }) => info) }),
      ...(preview.target && { existing_trip: preview.target }),
      country: preview.country,
      start_date: preview.start_date,
      end_date: preview.end_date,
      truncated: preview.truncated,
      items: preview.items,
      expenses: preview.expenses ?? [],
    };
  }
}
