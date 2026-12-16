import { MailIngestMessages } from '../../db/entities/MailIngestMessages.entity';
import type { MailIngestPersonRow } from '../../db/repositories/MailIngestCandidates.repository';
import type { MailIngestMessagesRepository } from '../../db/repositories/MailIngestMessages.repository';
import { dbNow } from '../../db/types';
import { BookingImportService } from '../booking-import/booking-import.service';
import { UnitOfWork } from '../database/unit-of-work';
import { MailReadService } from '../llm-parse/mail-read.service';
import type { MailReadBooking, MailReadTrip, WalkedMail } from '../llm-parse/mail-read.types';
import { bookingStart, dateOf, normalizeReference, type MailDraft, type TripOption } from './mail-ingest-checks';
import { MailIngestSettingsService } from './mail-ingest-settings.service';
import { MailIngestTripsService } from './mail-ingest-trips.service';
import { MAIL_INGEST_LIMITS } from './mail-ingest.constants';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';
import {
  MAIL_INGEST_REASON_BY_LLM_OUTCOME,
  type BookingImportPreviewItem,
  type LlmParseOutcome,
  type MailIngestPrefs,
  type MailIngestReason,
} from '@trek/shared';

/** What reading a mail gave. */
export interface MailReading {
  drafts: MailDraft[];
  /** Whether a request went to the AI, which counts against the person's daily limit. */
  aiUsed: boolean;
  /** Why the mail gave no booking; null when it gave some. */
  emptyReason: MailIngestReason | null;
  /** Everything the mail and its attachments say, for the in-text check. */
  documentText: string;
  /** No booking, because the AI failed in a way that may pass: the mail is worth reading again later. */
  transientFailure: boolean;
}

/** The outcomes of a reading that never reached a model. */
const NOT_SENT: ReadonlySet<LlmParseOutcome> = new Set(['ai_disabled', 'no_text', 'user_cap']);
const ISO_DATE_RE = /\b(20\d\d-[01]\d-[0-3]\d)\b/g;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Reads the bookings out of a forwarded mail. The machine-readable parts
 * (JSON-LD, calendar files, passes, through kitinerary) are read always and
 * cost nothing. The AI reads the mail when the person allows it and is under
 * their daily limit, and picks a trip from the list it is given; where both
 * name a booking, the machine-readable values win, and a critical field they
 * disagree on sends the booking to the inbox (G4).
 */
@Injectable()
export class MailIngestReadingService {
  constructor(
    private readonly bookingImport: BookingImportService,
    private readonly reader: MailReadService,
    private readonly settings: MailIngestSettingsService,
    private readonly trips: MailIngestTripsService,
    private readonly uow: UnitOfWork,
    @InjectRepository(MailIngestMessages) private readonly messages: MailIngestMessagesRepository,
  ) {}

  walk(raw: Buffer, onHtml?: (html: string) => void): WalkedMail | null {
    return this.reader.walk(raw, onHtml);
  }

  /** The bookings the machine-readable parts of the mail name. */
  async readMachine(raw: Buffer, mail: WalkedMail, userId: number): Promise<BookingImportPreviewItem[]> {
    const attachments = mail.attachments.map(({ fileName, data }) => ({ fileName, data }));
    return this.bookingImport.readMailBookings(raw, attachments, userId);
  }

  /**
   * @txIndependent Reserve before provider network I/O, then independently release unused allowance afterward.
   * @txStandalone Each reading owns its accounting transactions independently of scan callers.
   */
  async readHistoricalExpenses(mail: WalkedMail, userId: number) {
    const now = new Date();
    const prefs = await this.settings.prefsOf(userId);
    if (!prefs.enabled || (await this.aiSkipped(userId, prefs, now))) return { expenses: [], incomplete: true };
    const allowance = await this.uow.transactional(async () =>
      this.messages.reserveAiRead(userId, now, await this.settings.aiDailyCap()),
    );
    if (allowance === null) return { expenses: [], incomplete: true };
    const result = await this.reader.readExpenses(mail, userId);
    if (NOT_SENT.has(result.outcome) || result.transient) await this.messages.releaseAiRead(allowance, userId);
    return {
      expenses: result.expenses,
      incomplete: result.incomplete === true || (result.outcome !== 'ok' && result.outcome !== 'empty'),
    };
  }

  async readHistoricalBookings(raw: Buffer, mail: WalkedMail, userId: number) {
    const machine = await this.readMachine(raw, mail, userId);
    const prefs = await this.settings.prefsOf(userId);
    if (!prefs.enabled) return { items: machine, incomplete: true };
    const result = await this.read({ mail, machine, person: { id: userId }, prefs, trips: [], now: new Date() });
    return {
      items: result.drafts.map((draft) => ({
        ...draft.item,
        needs_review: draft.item.needs_review || draft.disagrees || draft.uncertainFields.length > 0,
      })),
      incomplete: result.transientFailure || (result.emptyReason !== null && result.emptyReason !== 'not_a_booking'),
    };
  }

  /** The dates the mail names: they rank the trips the AI is offered. */
  hintDates(mail: WalkedMail, machine: readonly BookingImportPreviewItem[]): string[] {
    const named = [...`${mail.subject ?? ''}\n${mail.body}`.matchAll(ISO_DATE_RE)].map((match) => match[1]);
    const read = machine.map((item) => dateOf(bookingStart(item))).filter((date): date is string => date !== null);
    return [...new Set([...read, ...named])];
  }

  /**
   * @txIndependent Reserve before provider network I/O, then independently release unused allowance afterward.
   * @txStandalone Each reading owns its accounting transactions independently of scan callers.
   */
  async read(args: {
    mail: WalkedMail;
    machine: BookingImportPreviewItem[];
    person: Pick<MailIngestPersonRow, 'id'>;
    prefs: MailIngestPrefs;
    trips: readonly TripOption[];
    now: Date;
  }): Promise<MailReading> {
    const { mail, person, prefs, trips, now } = args;
    const machine = args.machine.map(withTextReference);
    let skipped = await this.aiSkipped(person.id, prefs, now);
    const allowance = skipped
      ? null
      : await this.uow.transactional(async () =>
          this.messages.reserveAiRead(person.id, now, await this.settings.aiDailyCap()),
        );
    if (!skipped && allowance === null) skipped = 'ai_user_cap';
    const refs = trips.map((trip, i) => ({ trip, ref: `t${i + 1}` }));
    const reading = skipped
      ? null
      : await this.reader.read(
          {
            subject: mail.subject,
            date: mail.envelope.date,
            body: mail.body,
            attachments: mail.attachments,
            hints: machine.map(hintOf),
            trips: refs.map(({ trip, ref }) => this.tripForAi(trip, ref)),
          },
          person.id,
          now.toISOString().slice(0, 10),
        );
    const documentText = reading?.documentText ?? `${mail.subject ?? ''}\n${mail.body}`;
    const transient = reading?.transient === true;
    // A request the provider failed in passing does not count against the person's daily limit.
    const aiUsed = reading !== null && !NOT_SENT.has(reading.outcome) && !transient;
    if (!aiUsed && allowance !== null) await this.messages.releaseAiRead(allowance, person.id);
    const read = { aiUsed: false, documentText, transientFailure: false };

    if (reading && reading.bookings.length > 0) {
      const tripIdOf = new Map(refs.map(({ trip, ref }) => [ref, trip.id]));
      const drafts = await this.fromAi(reading.bookings, machine, tripIdOf, reading.imageOnly);
      return { ...read, drafts, emptyReason: null };
    }
    if (machine.length > 0) return { ...read, drafts: machine.map(fromMachine), emptyReason: null };
    const emptyReason = reading ? MAIL_INGEST_REASON_BY_LLM_OUTCOME[reading.outcome] : skipped;
    return { ...read, drafts: [], emptyReason: emptyReason ?? 'not_a_booking', transientFailure: transient };
  }

  /** Why the AI does not read this mail: switched off, not set up, or the person's daily limit is reached. */
  private async aiSkipped(userId: number, prefs: MailIngestPrefs, now: Date): Promise<MailIngestReason | null> {
    if (!prefs.ai_enabled || !(await this.reader.isAvailable(userId))) return 'ai_disabled';
    const since = dbNow(new Date(now.getTime() - DAY_MS));
    if ((await this.messages.countAiReadSince(userId, since)) >= (await this.settings.aiDailyCap())) {
      return 'ai_user_cap';
    }
    return null;
  }

  private tripForAi(trip: TripOption, ref: string): MailReadTrip {
    return {
      ref,
      title: trip.title.slice(0, 80),
      start_date: trip.start_date,
      end_date: trip.end_date,
      destinations: this.trips.destinationsOf(trip),
    };
  }

  private async fromAi(
    bookings: readonly MailReadBooking[],
    machine: readonly BookingImportPreviewItem[],
    tripIdOf: ReadonlyMap<string, number>,
    imageOnly: boolean,
  ): Promise<MailDraft[]> {
    const mapped = await Promise.all(
      bookings.map((booking) => this.bookingImport.mapAiReservations(booking.reservations, 'mail')),
    );
    const matched = new Set<BookingImportPreviewItem>();
    const drafts = bookings
      .flatMap((booking, i) => mapped[i].map((item) => ({ booking, item: withTextReference(item) })))
      .slice(0, MAIL_INGEST_LIMITS.storedBookings)
      .map(({ booking, item }): MailDraft => {
        const match = machineMatch(machine, item);
        if (match) matched.add(match);
        const disagrees = match !== undefined && criticalDiffers(match, item);
        return {
          item: match && !disagrees ? match : item,
          source: 'ai',
          kind: booking.kind,
          aiTripId: booking.tripRef === null ? null : (tripIdOf.get(booking.tripRef) ?? null),
          uncertainFields: booking.uncertainFields,
          suggestedNewTrip: booking.suggestedNewTrip,
          imageOnly: imageOnly && match === undefined,
          disagrees,
        };
      });
    // A booking the machine-readable data names and the AI left out still reaches the trip or the inbox.
    const unread = machine.filter((item) => !matched.has(item)).map(fromMachine);
    return [...drafts, ...unread].slice(0, MAIL_INGEST_LIMITS.storedBookings);
  }
}

/** The machine-read booking an AI item stands for: of several under one reference, the one it agrees with. */
function machineMatch(
  machine: readonly BookingImportPreviewItem[],
  item: BookingImportPreviewItem,
): BookingImportPreviewItem | undefined {
  const same = machine.filter((candidate) => sameBooking(candidate, item));
  return same.find((candidate) => !criticalDiffers(candidate, item)) ?? same[0];
}

function fromMachine(item: BookingImportPreviewItem): MailDraft {
  return {
    item,
    source: 'kitinerary',
    kind: 'new_booking',
    aiTripId: null,
    uncertainFields: [],
    suggestedNewTrip: null,
    imageOnly: false,
    disagrees: false,
  };
}

/** A reference a reader gave as a number, as the text it is. */
function withTextReference(item: BookingImportPreviewItem): BookingImportPreviewItem {
  const reference: unknown = item.confirmation_number;
  return typeof reference === 'number' ? { ...item, confirmation_number: String(reference) } : item;
}

/** A booking as a hint for the AI: what it is, when, its reference and route, no more. */
function hintOf(item: BookingImportPreviewItem): Record<string, unknown> {
  return {
    type: item.type,
    title: item.title,
    start: bookingStart(item),
    reference: item.confirmation_number ?? null,
    route: (item.endpoints ?? []).map((endpoint) => endpoint.code ?? endpoint.name),
  };
}

/** The same booking read twice: one type and one reference, or one type starting on one day. */
function sameBooking(a: BookingImportPreviewItem, b: BookingImportPreviewItem): boolean {
  if (a.type !== b.type) return false;
  const reference = normalizeReference(a.confirmation_number);
  if (reference && reference === normalizeReference(b.confirmation_number)) return true;
  const day = dateOf(bookingStart(a));
  return day !== null && day === dateOf(bookingStart(b));
}

/** G4: a critical field both readings give, read differently: the start to the minute, the reference, the route. */
function criticalDiffers(machine: BookingImportPreviewItem, ai: BookingImportPreviewItem): boolean {
  const differs = (x: string | null, y: string | null) => x !== null && y !== null && x !== y;
  const minute = (item: BookingImportPreviewItem) => bookingStart(item)?.slice(0, 16) ?? null;
  const reference = (item: BookingImportPreviewItem) => normalizeReference(item.confirmation_number) || null;
  const route = (item: BookingImportPreviewItem) => {
    const codes = (item.endpoints ?? []).map((endpoint) => endpoint.code).filter((code): code is string => !!code);
    return codes.length >= 2 ? `${codes[0]}-${codes[codes.length - 1]}`.toUpperCase() : null;
  };
  return (
    differs(minute(machine), minute(ai)) ||
    differs(reference(machine), reference(ai)) ||
    differs(route(machine), route(ai))
  );
}
