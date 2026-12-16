import { AddonsService } from '../../src/nest/addons/addons.service';
import { AirportsService } from '../../src/nest/airports/airports.service';
import { BudgetService } from '../../src/nest/budget/budget.service';
import { UnitOfWork } from '../../src/nest/database/unit-of-work';
import { DaysService } from '../../src/nest/days/days.service';
import {
  discoverHistoricalVisits,
  historicalDestinations,
  flightMailPreview,
  historicalExpenses,
  historicalFlightQuery,
  historicalRelatedItems,
  historicalRelatedQuery,
  inferHistoricalVisit,
} from '../../src/nest/mail-ingest/gmail-history.helpers';
import { walkMail } from '../../src/nest/llm-parse/mime-walker';
import { downloadListingPhoto, withBookingPhotos } from '../../src/nest/mail-ingest/gmail-booking-photos';
import * as http from '../../src/utils/ssrfGuard';
import sharp from 'sharp';
import { GmailHistoryService } from '../../src/nest/mail-ingest/gmail-history.service';
import { GmailHistoryStore } from '../../src/nest/mail-ingest/gmail-history.store';
import { InMemoryGmailHistoryStore, type HistoryPreview } from '../../src/nest/mail-ingest/gmail-history.store';
import { GmailService } from '../../src/nest/mail-ingest/gmail.service';
import { MailIngestApplyService } from '../../src/nest/mail-ingest/mail-ingest-apply.service';
import { MailIngestReadingService } from '../../src/nest/mail-ingest/mail-ingest-reading.service';
import { MailIngestTripsService } from '../../src/nest/mail-ingest/mail-ingest-trips.service';
import { PermissionsService } from '../../src/nest/permissions/permissions.service';
import { RealtimeService } from '../../src/nest/realtime/realtime.service';
import { ReservationsService } from '../../src/nest/reservations/reservations.service';
import { TripsService } from '../../src/nest/trips/trips.service';
import { Test } from '@nestjs/testing';
import type { BookingImportPreviewItem } from '@trek/shared';

import { describe, expect, it, vi } from 'vitest';

const countries: Record<string, string> = { LAX: 'US', MNL: 'PH', CEB: 'PH', NRT: 'JP', HKG: 'HK' };
const countryOf = (code: string) => countries[code] ?? null;
describe('Gmail listing photos', () => {
  const stay = { type: 'hotel', title: 'Harbor Loft', source: { fileName: 'mail', index: 0 } };
  const tour = { ...stay, type: 'tour', title: 'City Walk' };
  const home = 'https://a0.muscache.com/im/pictures/room.jpg';
  const activity = 'https://res.klook.com/image/upload/walk.jpg';

  it('retains a resized listing image, rejecting examples, unavailable images and invalid bytes', async () => {
    const image = await sharp({ create: { width: 1600, height: 900, channels: 3, background: 'white' } }).png().toBuffer();
    const fetch = vi.spyOn(http, 'safeFetch').mockResolvedValueOnce(new Response(new Uint8Array(image)))
      .mockResolvedValueOnce(new Response('', { status: 403 })).mockResolvedValueOnce(new Response('not an image'));
    try {
      await expect(downloadListingPhoto('/images/sync/pexels-271624.webp')).rejects.toThrow('Unsupported');
      expect(fetch).not.toHaveBeenCalled();
      const saved = await downloadListingPhoto(`${home}?tracking=private`);
      expect(fetch.mock.calls[0][0]).toBe(`${home}?im_w=960`);
      expect(await sharp(saved).metadata()).toMatchObject({ format: 'jpeg', width: 1280, height: 720 });
      await expect(downloadListingPhoto(activity)).rejects.toThrow('unavailable');
      await expect(downloadListingPhoto(home)).rejects.toThrow('Invalid');
    } finally {
      fetch.mockRestore();
    }
  });

  it('uses decoded reservation images without carrying through tracking parameters or mail HTML', () => {
    const body = `<img src="${home}?campaign=test&amp;guest=private" alt="Harbor Loft"><img width="1" src="${home.replace('room', 'other')}">`;
    const raw = Buffer.from('From: sample@example.org\r\nSubject: Stay\r\nContent-Type: text/html\r\nContent-Transfer-Encoding: base64\r\n\r\n' + Buffer.from(body).toString('base64'));
    let html = '';
    const mail = walkMail(raw, (section) => { html += section; });
    expect(mail?.body).not.toContain('muscache');
    expect(withBookingPhotos([stay], html)[0]._listing_photo).toBe(`${home}?im_w=960`);
  });

  it('matches each booking by name and ignores unrelated or ambiguous photos', () => {
    const data = JSON.stringify({ reservationFor: { name: tour.title, image: { url: activity } } });
    const html = `<script type="application/ld+json">${data}</script><img alt="Harbor Loft" src="${home}">`;
    expect(withBookingPhotos([tour, stay], html).map((item) => item._listing_photo)).toEqual([activity, `${home}?im_w=960`]);
    expect(withBookingPhotos([stay, tour], `<img src="${home}">`)).toEqual([stay, tour]);
    expect(withBookingPhotos([stay], `<img src="${home}"><img src="${home.replace('room', 'second')}">`)).toEqual([stay]);
    expect(withBookingPhotos([stay], `<img src="${activity}"><img src="https://example.org/photo.jpg"><script type="application/ld+json">bad</script>`)).toEqual([stay]);
  });

  it('avoids conflicting labels and assigns a named image to only one listing', () => {
    const unnamed = `<img src="${home}">`;
    const named = `<img alt="Harbor Loft" src="${home}">`;
    const shorter = { ...stay, title: 'Harbor' };
    expect(withBookingPhotos([stay], unnamed)[0]._listing_photo).toBe(`${home}?im_w=960`);
    expect(withBookingPhotos([tour], unnamed)).toEqual([tour]);
    expect(withBookingPhotos([stay], `<img alt="Hillside Cottage" src="${home}">`)).toEqual([stay]);
    expect(withBookingPhotos([stay, { ...stay }], named)).toEqual([stay, stay]);
    expect(withBookingPhotos([shorter, stay], named).map((item) => item._listing_photo)).toEqual([undefined, `${home}?im_w=960`]);
  });
});

describe('historical Gmail confirmation', () => {
  async function fixture() {
    const store = new InMemoryGmailHistoryStore();
    const expense = {
      merchant: 'Grab',
      date: '2025-11-04',
      amount: 250.5,
      currency: 'PHP',
      country: 'PH',
      reference: 'ride',
      category: 'transport' as const,
    };
    await store.put('suggestion', {
      userId: 1,
      generation: 'connection',
      expires: Date.now() + 60_000,
      country: 'PH',
      start_date: '2025-11-04',
      end_date: '2025-11-19',
      truncated: false,
      items: [flight('LAX', 'MNL', '2025-11-04')],
      expenses: [expense, { ...expense, currency: 'USD' }],
    });
    const create = vi.fn().mockResolvedValue({ tripId: 42, trip: { currency: 'PHP' } });
    const createBudgetItem = vi.fn().mockResolvedValue({ id: 91 });
    const broadcast = vi.fn();
    const trip = { id: 7, ownerId: 2, title: 'Manila', start_date: '2025-11-04', end_date: '2025-11-19', currency: 'USD', days: new Map(), places: [] };
    const editableTrip = vi.fn().mockResolvedValue(trip);
    const listBudgetItems = vi.fn().mockResolvedValue([]);
    const listBookings = vi.fn().mockResolvedValue([]);
    const checkPermission = vi.fn().mockResolvedValue(true);
    await store.put('saved', {
      userId: 1, generation: 'connection', expires: Date.now() + 60_000, country: 'PH', truncated: false,
      start_date: trip.start_date, end_date: trip.end_date, items: [], expenses: [expense],
      target: { id: trip.id, title: trip.title, currency: trip.currency, rates: { PHP: 55 } },
    });
    const announce = vi.fn();
    const saveHistoricalFile = vi.fn().mockResolvedValue(undefined);
    const writeInTx = vi.fn().mockResolvedValue({ reservation: { id: 71 } });
    const readMessage = vi.fn().mockResolvedValue(Buffer.from('test'));
    const historyReader = vi.fn().mockResolvedValue(readMessage);
    const broadcastToUser = vi.fn();
    const walk = vi.fn().mockReturnValue({ subject: 'E-ticket', body: 'Contact info@example.org\nFlight to Manila https://example.org\nGate 9' });
    const readHistoricalExpenses = vi.fn().mockResolvedValue({ expenses: [], incomplete: false });
    const readHistoricalBookings = vi.fn().mockResolvedValue({
      items: [flight('LAX', 'MNL', '2024-02-01'), flight('MNL', 'LAX', '2024-02-10')], incomplete: false,
    });
    const historicalTrips = vi.fn().mockResolvedValue({ trips: [], truncated: false });
    const freezeForeignRate = vi.fn(async (_id: number, entry: { exchange_rate?: number }) => { entry.exchange_rate = 55; });
    const historicalMessages = vi.fn<GmailService['historicalMessages']>().mockImplementation(async (_user, _query, stream) => {
      if (stream && !stream.seen.has('mail')) await stream.consume({ id: 'mail', raw: Buffer.from('test') }, 'connection');
      return { generation: 'connection', truncated: false, messages: [] };
    });
    const moduleRef = await Test.createTestingModule({
      providers: [
        GmailHistoryService,
        { provide: GmailHistoryStore, useValue: store },
        { provide: GmailService, useValue: { requireGeneration: vi.fn(), historicalMessages, historyReader } },
        { provide: MailIngestReadingService, useValue: {
          walk, readHistoricalExpenses, readHistoricalBookings,
        } },
        { provide: AirportsService, useValue: { findByIata: (code: string) => ({ country: countryOf(code) }) } },
        { provide: TripsService, useValue: { list: vi.fn().mockResolvedValue([]), create } },
        { provide: DaysService, useValue: { list: vi.fn().mockResolvedValue({ days: [] }) } },
        { provide: PermissionsService, useValue: { checkPermission } },
        { provide: MailIngestTripsService, useValue: { person: async () => ({ id: 1, role: 'user' }), editableTrip, historicalTrips } },
        { provide: ReservationsService, useValue: { list: listBookings } },
        { provide: RealtimeService, useValue: { broadcastToUser, broadcast } },
        { provide: UnitOfWork, useValue: { transactional: async (work: () => Promise<unknown>) => work() } },
        { provide: BudgetService, useValue: { createBudgetItem, listBudgetItems, freezeForeignRate } },
        { provide: AddonsService, useValue: { isEnabledForTrip: vi.fn().mockResolvedValue(true) } },
        {
          provide: MailIngestApplyService,
          useValue: { externalKey: (item: BookingImportPreviewItem) => item.title, historicalVenue: vi.fn(), bindHistorical: vi.fn(), writeInTx, announce, saveHistoricalFile },
        },
      ],
    }).compile();
    return {
      moduleRef,
      store, saveHistoricalFile, writeInTx, readMessage, historyReader,
      trip, editableTrip, listBudgetItems, listBookings, checkPermission,
      historicalTrips, freezeForeignRate, readHistoricalBookings, historicalMessages, expense,
      service: moduleRef.get(GmailHistoryService),
      walk,
      readHistoricalExpenses,
      create,
      createBudgetItem,
      announce,
      broadcastToUser,
      broadcast,
    };
  }

  it('flags a booking total matching installments without merging extras or currencies', async () => {
    const { evidence } = await import('../../src/nest/mail-ingest/gmail-evidence');
    const base = { country: 'PH', merchant: 'Suites', currency: 'USD', category: 'other' as const, reference: 'AB-1234', date: '2025-12-01' };
    const report = evidence({
      userId: 1, generation: 'connection', expires: 1, country: 'PH', truncated: false,
      start_date: '2025-12-01', end_date: '2025-12-06', items: [], expenses: [
        { ...base, amount: 285.08 },
        { ...base, amount: 77.03, kind: 'deposit', reference: 'ab 1234' },
        { ...base, amount: 208.05, kind: 'settlement', date: '2025-12-03' },
        { ...base, amount: 64.27, merchant: 'PayPal', date: '2025-12-04' },
        { ...base, amount: 285.08, currency: 'PHP', date: '2025-12-05' },
      ],
    }, new Map());
    expect(report.duplicateExpenses).toEqual([0]);
    expect(report.timeline.map(row => row.reason)).toEqual(['duplicate', 'deposit', 'settlement', 'unmatched', 'unmatched']);
  });

  it('links formatted advance payments and refunds through day 90 only', () => {
    const visit = { country: 'PH', start_date: '2025-12-01', end_date: '2025-12-31' };
    const booking = { type: 'flight' as const, title: 'Flight', confirmation_number: 'AB-1234', source: { fileName: 'mail', index: 0 } };
    const base = { country: 'PH', merchant: 'Air', amount: 50, currency: 'USD', category: 'transport' as const, reference: 'ab 1234' };
    const deposit = { ...base, date: '2025-11-15', kind: 'deposit' as const };
    const refund = { ...base, date: '2026-03-31', kind: 'refund' as const };
    expect(historicalExpenses([deposit, refund, { ...refund, date: '2026-04-01' },
      { ...deposit, reference: 'AB1234' }, { ...deposit, reference: 'other' }], [booking], visit).expenses).toEqual([deposit, refund]);
  });

  it.each(['refund', 'fare'])('blocks reference-only %s from the budget', async kind => {
    const context = await fixture();
    try {
      Object.assign(context.expense, { kind });
      await expect(context.service.confirm(1, 'user', 'saved', 'Manila', [], [0], 7)).rejects.toThrow();
      expect(context.createBudgetItem).not.toHaveBeenCalled();
    } finally {
      await context.moduleRef.close();
    }
  });

  it('binds receipt-only additions to the reviewed trip and checks membership and the rate again', async () => {
    const context = await fixture();
    try {
      const confirm = (id: number) => context.service.confirm(1, 'user', 'saved', 'Manila', [], [0], id);
      await expect(confirm(8)).rejects.toThrow('destination');
      context.editableTrip.mockResolvedValueOnce(null);
      await expect(confirm(7)).rejects.toThrow('editable');
      context.editableTrip.mockResolvedValueOnce({ ...context.trip, currency: 'EUR' });
      await expect(confirm(7)).rejects.toThrow('changed');
      context.checkPermission.mockResolvedValueOnce(false);
      await expect(confirm(7)).rejects.toThrow('permission');
      expect(context.createBudgetItem).not.toHaveBeenCalled();
      await expect(confirm(7)).resolves.toEqual({ trip_id: 7 });
      expect(context.create).not.toHaveBeenCalled();
      expect(context.checkPermission).toHaveBeenCalledWith('budget_edit', 'user', 2, 1, true);
      expect(context.createBudgetItem).toHaveBeenCalledExactlyOnceWith(7, expect.objectContaining({ currency: 'PHP', exchange_rate: 55 }));
      expect(context.broadcast).toHaveBeenCalledExactlyOnceWith(7, 'budget:created', { item: { id: 91 } });
    } finally {
      await context.moduleRef.close();
    }
  });

  it('skips a cost added between preview and confirmation', async () => {
    const context = await fixture();
    try {
      context.listBudgetItems.mockResolvedValue([{ name: 'GRAB', total_price: 250.5, expense_date: '2025-11-04', currency: 'PHP', note: 'ride' }]);
      await context.service.confirm(1, 'user', 'saved', 'Manila', [], [0], 7);
      expect(context.createBudgetItem).not.toHaveBeenCalled();
      expect(context.broadcast).not.toHaveBeenCalled();
    } finally {
      await context.moduleRef.close();
    }
  });

  it('finds a receipt without a flight, filters existing bookings and preserves the reviewed rate', async () => {
    const context = await fixture();
    try {
      const trip = { ...context.trip, places: [{ name: 'Hotel', address: 'Manila, Philippines', lat: 14.59, lng: 120.98 }] };
      context.historicalTrips.mockResolvedValue({ trips: [trip], truncated: false });
      context.editableTrip.mockResolvedValue(trip);
      context.historicalMessages.mockResolvedValueOnce({ messages: [], generation: 'connection', truncated: false });
      const hotel = { type: 'hotel', title: 'Stay', location: 'Philippines', reservation_time: '2025-11-04T12:00:00' };
      context.readHistoricalBookings.mockResolvedValue({ items: [hotel], incomplete: false });
      context.listBookings.mockResolvedValue([{ external_source: 'mail', external_id: hotel.title }]);
      const receipt = { fileName: 'ride.pdf', mimeType: 'application/pdf', data: Buffer.from('%PDF-123') };
      context.walk.mockReturnValue({ body: 'Receipt', attachments: [receipt] });
      context.readHistoricalExpenses.mockResolvedValue({ expenses: [context.expense, { ...context.expense, country: 'JP', reference: 'other' }], incomplete: false });
      const result = await context.service.discover(1);
      expect(context.historicalMessages.mock.calls[2][2]?.targeted?.join(' ')).toContain('receipt');
      expect(result.previews).toMatchObject([{ existing_trip: { id: 7, rates: { PHP: 55 } }, items: [], expenses: [context.expense] }]);
      expect(result.previews[0].documents).toEqual([{ file_name: 'ride.pdf', size: 8, indexes: [], expense_indexes: [0] }]);
      await context.service.confirm(1, 'user', result.previews[0].preview_id, 'Manila', [], [0], 7, [0]);
      expect(context.createBudgetItem).toHaveBeenCalledWith(7, expect.objectContaining({ name: 'Grab', exchange_rate: 55 }));
      expect(context.saveHistoricalFile).toHaveBeenCalledExactlyOnceWith(7, 1,
        { originalname: 'ride.pdf', mimetype: receipt.mimeType, bytes: receipt.data }, [], [91]);
      expect(context.freezeForeignRate).toHaveBeenCalledTimes(1);
    } finally {
      await context.moduleRef.close();
    }
  });

  it('leaves ambiguous purchases and unquoted currencies out of review', async () => {
    const context = await fixture();
    try {
      const trip = { ...context.trip, places: [{ name: 'Hotel', address: 'Manila, Philippines', lat: 14.59, lng: 120.98 }] };
      context.historicalTrips.mockResolvedValue({ trips: [trip, { ...trip, id: 8 }], truncated: false });
      context.walk.mockReturnValue({ subject: 'Payment receipt', body: 'Grab' });
      context.readHistoricalBookings.mockResolvedValue({ items: [], incomplete: false });
      context.readHistoricalExpenses.mockResolvedValue({ expenses: [context.expense], incomplete: false });
      await expect(context.service.discover(1)).resolves.toEqual({ previews: [], truncated: true, issues: { ambiguous: 1 } });
      expect(context.freezeForeignRate).not.toHaveBeenCalled();
      context.historicalTrips.mockResolvedValue({ trips: [trip], truncated: false });
      context.freezeForeignRate.mockRejectedValueOnce(new Error('Offline'));
      await expect(context.service.discover(1)).resolves.toEqual({ previews: [], truncated: true, issues: { missingRate: 1 } });
      expect(context.createBudgetItem).not.toHaveBeenCalled();
    } finally {
      await context.moduleRef.close();
    }
  });

  it('offers one original for both legs without exposing private message references, bytes or inline artwork', async () => {
    const context = await fixture();
    try {
      const ticket = { fileName: 'ticket.pdf', mimeType: 'application/pdf', data: Buffer.from('%PDF-123') };
      context.walk.mockReturnValue({ body: '', attachments: [ticket, { ...ticket, fileName: 'logo.png', inline: true }] });
      const { previews } = await context.service.discover(1);
      expect(previews[0].documents).toEqual([{ file_name: 'ticket.pdf', size: 8, indexes: [0, 1], expense_indexes: [] }]);
      expect(JSON.stringify(previews)).not.toMatch(/messageId|digest|%PDF|logo.png/);
    } finally {
      await context.moduleRef.close();
    }
  });

  it('omits ambiguous originals across separate confirmations and rejects a file for an unselected flight', async () => {
    const context = await fixture();
    try {
      context.readHistoricalBookings.mockResolvedValue({ items: [
        { ...flight('LAX', 'MNL', '2024-02-01'), confirmation_number: 'OUT123' },
        { ...flight('MNL', 'LAX', '2024-02-10'), confirmation_number: 'BACK456' },
      ], incomplete: false });
      const ticket = { fileName: 'out123.pdf', mimeType: 'application/pdf', data: Buffer.from('%PDF-123') };
      context.walk.mockReturnValue({ body: '', attachments: [ticket, { ...ticket, fileName: 'misc.pdf', data: Buffer.from('%PDF-456') }] });
      const { previews } = await context.service.discover(1);
      expect(previews[0].documents).toEqual([{ file_name: 'out123.pdf', size: 8, indexes: [0], expense_indexes: [] }]);
      await expect(context.service.confirm(1, 'user', previews[0].preview_id, 'Manila', [1], [], undefined, [0]))
        .rejects.toThrow('Choose files');
      expect(context.create).not.toHaveBeenCalled();
      expect(context.historyReader).not.toHaveBeenCalled();
    } finally {
      await context.moduleRef.close();
    }
  });

  it('reads a selected source once, stores only reviewed originals and replays partial results without uploading again', async () => {
    const context = await fixture();
    try {
      const ticket = { fileName: 'ticket.pdf', mimeType: 'application/pdf', data: Buffer.from('%PDF-123') };
      const pass = { ...ticket, fileName: 'pass.pdf', data: Buffer.from('%PDF-456') };
      context.walk.mockReturnValue({ body: '', attachments: [ticket, pass, { ...ticket, fileName: 'private.pdf' }] });
      const { previews } = await context.service.discover(1);
      const confirm = (files: number[]) => context.service.confirm(1, 'user', previews[0].preview_id, 'Manila', [1], [], undefined, files);
      await expect(confirm([0, 0])).rejects.toThrow('Duplicate file');
      await expect(confirm([3])).rejects.toThrow('Choose files');
      context.walk.mockReturnValue({ body: '', attachments: [ticket, { ...pass, data: ticket.data }] });
      expect(await confirm([0, 1])).toEqual({ trip_id: 42, files_failed: 1 });
      expect(await confirm([0, 1])).toEqual({ trip_id: 42, files_failed: 1 });
      expect(context.historyReader).toHaveBeenCalledWith(1, 'connection');
      expect(context.readMessage).toHaveBeenCalledExactlyOnceWith('mail');
      expect(context.saveHistoricalFile).toHaveBeenCalledExactlyOnceWith(42, 1,
        { originalname: 'ticket.pdf', mimetype: ticket.mimeType, bytes: ticket.data }, [71], []);
      expect(context.create).toHaveBeenCalledTimes(1);
    } finally {
      await context.moduleRef.close();
    }
  });

  it('keeps a booking on upload denial without reading any originals', async () => {
    const context = await fixture();
    try {
      context.walk.mockReturnValue({ body: '', attachments: [{ fileName: 'ticket.pdf', data: Buffer.from('%PDF-123') }] });
      const { previews } = await context.service.discover(1);
      context.checkPermission.mockImplementation(async (action: string) => action !== 'file_upload');
      expect(await context.service.confirm(1, 'user', previews[0].preview_id, 'Manila', [0], [], undefined, [0]))
        .toEqual({ trip_id: 42, files_failed: 1 });
      expect(context.historyReader).not.toHaveBeenCalled();
      expect(context.saveHistoricalFile).not.toHaveBeenCalled();
    } finally {
      await context.moduleRef.close();
    }
  });

  it('forwards focused month progress in both searches and rejects future months before lookup', async () => {
    const context = await fixture();
    try {
      const emit = vi.fn();
      await expect(context.service.discover(1, emit, '2099-12')).rejects.toThrow('current or past');
      expect(context.historicalMessages).not.toHaveBeenCalled();
      const period = { month: '2025-11', earlier: false, stage: 'searching' as const, index: 1, total: 3, checked: 0, limited: false };
      const reader = context.historicalMessages.getMockImplementation()!;
      context.historicalMessages.mockImplementation(async (user, query, stream) => {
        expect(stream?.calendar?.focus).toBe(period.month);
        expect(query).not.toMatch(/before:|after:/);
        expect(stream?.priority).not.toMatch(/before:|after:/);
        stream?.calendar?.progress(period);
        return reader(user, query, stream);
      });
      await context.service.discover(1, emit, period.month);
      const [, query, options] = context.historicalMessages.mock.calls[0];
      expect(query).toContain('"Cathay Pacific"');
      expect(options?.priority).toContain('subject:eticket');
      expect(options?.priority).toContain('subject:"booking confirmation"');
      expect(emit).toHaveBeenCalledWith({ type: 'phase', phase: 'flights', checked: 0, period });
      expect(emit).toHaveBeenCalledWith({ type: 'phase', phase: 'related', checked: 1, period });
    } finally {
      await context.moduleRef.close();
    }
  });

  it('stops after the stay fallback when there is no destination', async () => {
    const context = await fixture();
    try {
      const emit = vi.fn();
      context.historicalMessages.mockResolvedValue({ generation: 'connection', truncated: false, messages: [] });
      await context.service.discover(1, emit);
      expect(context.historicalMessages).toHaveBeenCalledTimes(2);
      expect(context.historicalMessages.mock.calls[1][1]).toContain('hotel');
      expect(context.historicalMessages.mock.calls[0][2]?.calendar).toMatchObject({ current: new Date().toISOString().slice(0, 7), focus: undefined });
      expect(emit).toHaveBeenCalledWith({ type: 'phase', phase: 'review', checked: 0, destinations: 0 });
    } finally {
      await context.moduleRef.close();
    }
  });

  it.each([false, true])('expands a stay into a local activity search and reuses complete reads (storage: %s)', async persistent => {
    const context = await fixture();
    try {
      let stored = '[null, ["invalid", null]]';
      Object.assign(context.moduleRef.get(GmailService), {
        discoveryProfile: async () => persistent ? 'profile' : undefined,
        loadDiscovery: async (_userId: number, kind: string) => kind === 'reads' ? stored : '{',
        saveDiscovery: async (_userId: number, _generation: string, kind: string, value: string) => {
          if (persistent && kind === 'reads') stored = JSON.stringify([null, ...JSON.parse(value)]);
        },
      });
      const reading = context.moduleRef.get(MailIngestReadingService);
      const source = { fileName: 'mail', index: 0 };
      vi.mocked(reading.readHistoricalExpenses).mockResolvedValue({ expenses: [], incomplete: false });
      vi.mocked(reading.readHistoricalBookings).mockResolvedValueOnce({ incomplete: false, items: [{
        type: 'hotel', title: 'Suites', location: 'Makati', source, confirmation_number: 'ABC123',
        _accommodation: { check_in: '2025-12-01', check_out: '2025-12-06' },
      }] }).mockResolvedValueOnce({ incomplete: false, items: [{
        type: 'tour', title: 'Boracay excursion', source, reservation_time: '2025-12-04T10:00:00',
      }] });
      context.historicalMessages.mockImplementation(async (_user, query, stream) => {
        const id = stream?.targeted?.some((term) => term.includes('activity') && term.includes('Makati'))
          ? 'tour' : query.includes('hostel') ? 'stay' : undefined;
        if (id && stream && !stream.seen.has(id)) {
          const replay = stream.replay?.(id, 'connection');
          if (replay) await replay();
          else await stream.consume({ id, raw: Buffer.from('test') }, 'connection');
        }
        return { generation: 'connection', truncated: false, messages: [] };
      });
      for (let attempt = 0; attempt < 2; attempt++) {
        const emit = vi.fn();
        const result = await context.service.discover(1, emit, undefined, false, attempt === 1);
        expect(result.previews[0].evidence).toMatchObject({ covered: 5, gaps: [] });
        if (attempt) expect(emit.mock.calls.filter(([event]) => event.message?.stage === 'done' && event.message.bookings === 1)).toHaveLength(2);
        expect(result.previews).toMatchObject([{ items: [{ title: 'Suites' }, { title: 'Boracay excursion' }] }]);
      }
      expect(reading.readHistoricalBookings).toHaveBeenCalledTimes(2);
      if (persistent) expect(JSON.parse(stored)).toHaveLength(3);
      expect(context.historicalMessages.mock.calls[2][2]?.targeted?.join(' ')).toContain('abc123');
    } finally {
      await context.moduleRef.close();
    }
  });

  it('offers one Philippines preview for a connecting itinerary without domestic tickets', async () => {
    const context = await fixture();
    try {
      const reading = context.moduleRef.get(MailIngestReadingService);
      vi.mocked(reading.readHistoricalBookings).mockResolvedValueOnce({
        items: [
          flight('LAX', 'HKG', '2025-11-28', '2025-11-30'),
          flight('HKG', 'MNL', '2025-11-30'),
          flight('MNL', 'HKG', '2025-12-24'),
          flight('HKG', 'LAX', '2025-12-24'),
        ],
        incomplete: false,
      });
      const result = await context.service.discover(1);
      expect(result.previews).toHaveLength(1);
      expect(result.previews[0]).toMatchObject({ country: 'PH' });
      expect(result.previews[0].items).toHaveLength(4);
    } finally {
      await context.moduleRef.close();
    }
  });

  it('streams one transient excerpt per flight email but keeps both legs for review', async () => {
    const context = await fixture();
    try {
      const emit = vi.fn();
      const result = await context.service.discover(1, emit);
      expect(emit.mock.calls.filter(([event]) => event.type === 'booking').map(([event]) => event.mail)).toEqual([
        { subject: 'E-ticket', snippet: 'Flight to Manila Gate 9' },
      ]);
      expect(emit).toHaveBeenCalledWith({ type: 'phase', phase: 'flights', checked: 1 });
      expect(context.readHistoricalExpenses).not.toHaveBeenCalled();
      expect(result.previews[0].items).toHaveLength(2);
      expect(JSON.stringify(result)).not.toContain('Gate 9');
    } finally {
      await context.moduleRef.close();
    }
  });

  it('keeps unrelated forwarded notes out of the flight snippet', () => {
    expect(flightMailPreview({ subject: 'Your ticket', body: 'Personal note\nSee attachment.' }).snippet).toBe('');
    expect(flightMailPreview({ subject: null, body: 'Flight to Manila\nPrivate note\nGate 10' }).snippet)
      .toBe('Flight to Manila Gate 10');
  });

  it('extracts a receipt in the body of a ticket once even when the related scan sees the same email', async () => {
    const context = await fixture();
    try {
      context.walk.mockReturnValue({ subject: 'Itinerary', body: 'Flight to Manila\nAirport transfer receipt' });
      const expense = { merchant: 'Taxi', date: '2024-02-02', country: 'PH', amount: 260, currency: 'PHP', reference: 'ride', category: 'transport' };
      context.readHistoricalExpenses.mockResolvedValue({ expenses: [expense], incomplete: false });
      const emit = vi.fn();
      const result = await context.service.discover(1, emit);
      const messages = emit.mock.calls.flatMap(([event]) => event.message ?? []);
      expect(messages.map((message) => message.stage)).toEqual(['bookings', 'receipts', 'done']);
      expect(messages.at(-1)).toEqual({ number: 1, subject: 'Itinerary', stage: 'done', bookings: 2, receipts: 1, files: 0 });
      expect(context.readHistoricalExpenses).toHaveBeenCalledTimes(1);
      expect(result.previews[0].expenses).toEqual([expense]);
    } finally {
      await context.moduleRef.close();
    }
  });

  it('reports an unreadable email even with no visits', async () => {
    const context = await fixture();
    try {
      context.walk.mockReturnValue(null);
      await expect(context.service.discover(1)).resolves.toEqual({ previews: [], truncated: true, issues: { unreadable: 1 } });
    } finally {
      await context.moduleRef.close();
    }
  });

  it('writes only selected receipts with decimal amounts and replays without duplicate writes', async () => {
    const context = await fixture();
    try {
      await expect(context.service.confirm(1, 'user', 'suggestion', 'Philippines', [0], [0])).resolves.toEqual({
        trip_id: 42,
      });
      expect(context.createBudgetItem).toHaveBeenCalledExactlyOnceWith(
        42,
        expect.objectContaining({
          name: 'Grab',
          total_price: 250.5,
          currency: 'PHP',
          exchange_rate: 1,
          payers: [{ user_id: 1, amount: 250.5 }],
        }),
      );
      await context.service.confirm(1, 'user', 'suggestion', 'Philippines', [0], [0]);
      expect(context.create).toHaveBeenCalledTimes(1);
      expect(context.createBudgetItem).toHaveBeenCalledTimes(1);
    } finally {
      await context.moduleRef.close();
    }
  });

  it('rejects invalid selections and mixed currencies before creating a trip', async () => {
    const context = await fixture();
    try {
      for (const selection of [[2], [0, 0], [-1], [0.5]]) {
        await expect(context.service.confirm(1, 'user', 'suggestion', 'Philippines', [0], selection)).rejects.toThrow(
          'valid expenses',
        );
      }
      await expect(context.service.confirm(1, 'user', 'suggestion', 'Philippines', [0], [0, 1])).rejects.toThrow(
        'one currency',
      );
      expect(context.create).not.toHaveBeenCalled();
    } finally {
      await context.moduleRef.close();
    }
  });

  it('releases failed confirmations and broadcasts only after successful writes', async () => {
    const context = await fixture();
    try {
      context.createBudgetItem.mockRejectedValueOnce(new Error('write failed'));
      await expect(context.service.confirm(1, 'user', 'suggestion', 'Philippines', [0], [0])).rejects.toThrow(
        'write failed',
      );
      expect(context.broadcastToUser).not.toHaveBeenCalled();
      expect(context.broadcast).not.toHaveBeenCalled();
      expect(context.announce).not.toHaveBeenCalled();
      await expect(context.service.confirm(1, 'user', 'suggestion', 'Philippines', [0], [0])).resolves.toEqual({
        trip_id: 42,
      });
    } finally {
      await context.moduleRef.close();
    }
  });
});
function flight(from: string, to: string, departure: string, arrival = departure): BookingImportPreviewItem {
  const endpoint = (role: 'from' | 'to', code: string, date: string) => ({
    role,
    code,
    name: code,
    sequence: role === 'from' ? 0 : 1,
    local_date: date,
    local_time: null,
    timezone: null,
    lat: null,
    lng: null,
  });
  return {
    type: 'flight',
    title: `${from} to ${to}`,
    source: { fileName: 'mail', index: 0 },
    endpoints: [endpoint('from', from, departure), endpoint('to', to, arrival)],
  };
}

describe('historical Gmail trip inference', () => {
  it('recognizes local destinations beyond the arrival city without overriding dates or foreign addresses', () => {
    const visit = { country: 'PH', start_date: '2025-11-30', end_date: '2025-12-24' };
    const source = flight('LAX', 'MNL', visit.start_date).source;
    const hotel = { type: 'hotel', title: 'Suites', location: 'Makati', reservation_time: '2025-12-01T12:00:00', source };
    const tour = { type: 'tour', title: 'Boracay island hopping', reservation_time: '2025-12-04T09:00:00', source };
    const unrelated = [
      { ...tour, location: 'Tokyo, Japan' },
      { ...hotel, reservation_time: '2025-12-26T12:00:00' },
      { ...hotel, location: 'Makati, Japan', title: 'Other' },
      { ...tour, title: 'City tour' },
    ];
    expect(historicalRelatedItems([], [...unrelated, hotel, tour], visit, countryOf, new Set(['Manila'])).items)
      .toEqual([hotel, tour]);
  });

  it('matches a saved location and airport city but honors contrary venue coordinates', () => {
    const trip = {
      id: 7, ownerId: 1, title: 'Holiday', currency: 'USD', start_date: '2025-11-04', end_date: '2025-11-19',
      places: [{ name: 'Hotel', address: 'Manila, Philippines', lat: 14.59, lng: 120.98 }], days: new Map(),
    };
    const tickets = [flight('LAX', 'MNL', trip.start_date), flight('MNL', 'LAX', trip.end_date)];
    const visits = discoverHistoricalVisits(tickets, countryOf, '2025-12-01');
    const { destinations } = historicalDestinations([trip], visits, tickets, (code) => ({ country: countryOf(code), city: code === 'MNL' ? 'Manila' : 'Los Angeles' }));
    expect(destinations).toHaveLength(1);
    const [visit] = destinations;
    expect(visit.trip?.id).toBe(7);
    const stay = { type: 'hotel', title: 'Airbnb', location: 'Manila', _accommodation: { check_in: trip.start_date }, source: tickets[0].source };
    const foreign = { ...stay, title: 'Other', _venue: { name: 'Other', lat: 35.68, lng: 139.69, address: 'Tokyo, Japan' } };
    expect(historicalRelatedItems([], [stay, foreign], visit, countryOf, visit.cities).items).toEqual([stay]);
  });

  it('keeps one paid receipt per transaction, including advance payments linked to a booking', () => {
    const receipt = {
      merchant: 'Grab',
      date: '2025-11-04',
      amount: 250,
      currency: 'PHP',
      country: 'PH',
      reference: 'ride-1',
      category: 'transport' as const,
    };
    const booking = { ...flight('MNL', 'CEB', '2025-11-08'), confirmation_number: 'booked' };
    const lastDay = { ...receipt, date: '2025-11-19', reference: 'ride-2' };
    const prepaid = { ...receipt, date: '2025-10-01', reference: 'BOOKED' };
    expect(
      historicalExpenses(
        [
          receipt,
          receipt,
          lastDay,
          { ...receipt, country: 'JP' },
          { ...receipt, date: '2025-11-20' },
          prepaid,
          { ...prepaid, reference: 'unrelated' },
          { ...prepaid, country: 'JP' },
          { ...prepaid, reference: 'booked ' },
        ],
        [booking],
        { country: 'PH', start_date: '2025-11-04', end_date: '2025-11-19' },
      ),
    ).toEqual({ expenses: [receipt, lastDay, prepaid], truncated: false });
  });
  it('looks for stays, activities, rides and meals and requires an arrival before including an ongoing visit', () => {
    for (const term of ['Airbnb', 'hotel', 'tour', 'ticket', 'activity', 'Grab', 'taxi', 'GrabFood', 'restaurant', 'receipt', 'invoice']) {
      expect(historicalRelatedQuery(2025)).toContain(term);
    }
    const inbound = flight('LAX', 'MNL', '2025-11-01');
    const outbound = flight('MNL', 'LAX', '2025-11-10');
    expect(discoverHistoricalVisits([inbound], countryOf, '2025-11-04')).toEqual([]);
    expect(discoverHistoricalVisits([inbound, outbound], countryOf, '2025-11-04')).toMatchObject([{ country: 'PH' }]);
  });
  it('isolates suggestions by owner and refuses expired suggestions', async () => {
    const store = new InMemoryGmailHistoryStore();
    const preview: HistoryPreview = {
      userId: 1,
      generation: 'connection',
      expires: Date.now() + 60_000,
      country: 'PH',
      start_date: '2025-11-04',
      end_date: '2025-11-19',
      truncated: false,
      items: [],
    };
    await store.put('private', preview);
    await expect(store.claim('private', 2)).rejects.toThrow('expired');
    await store.put('expired', { ...preview, expires: Date.now() - 1 });
    await expect(store.claim('expired', 1)).rejects.toThrow('expired');
    await expect(store.claim('private', 1)).resolves.toEqual({ preview });
  });
  it('serializes confirmation per user, releases failures, and replays completed trip IDs', async () => {
    const store = new InMemoryGmailHistoryStore();
    const preview: HistoryPreview = {
      userId: 1,
      generation: 'connection',
      expires: Date.now() + 60_000,
      country: 'PH',
      start_date: '2025-11-04',
      end_date: '2025-11-19',
      truncated: false,
      items: [],
    };
    await store.put('first', preview);
    await store.put('second', preview);
    await store.claim('first', 1);
    await expect(store.claim('second', 1)).rejects.toThrow('already being added');
    await store.release('first');
    await store.claim('second', 1);
    await store.complete('second', 42);
    await expect(store.claim('second', 1)).resolves.toEqual({ preview, tripId: 42 });
    await expect(store.claim('first', 1)).resolves.toEqual({ preview });
  });
  it('includes related bookings only within the destination and visit, without duplicates', () => {
    const booking = { ...flight('MNL', 'CEB', '2025-11-08'), reservation_time: '2025-11-08T10:00:00' };
    const foreign = { ...flight('NRT', 'NRT', '2025-11-08'), reservation_time: '2025-11-08T10:00:00' };
    const outside = { ...booking, reservation_time: '2025-12-08T10:00:00' };
    expect(
      historicalRelatedItems(
        [booking],
        [booking, foreign, outside],
        { country: 'PH', start_date: '2025-11-04', end_date: '2025-11-19' },
        countryOf,
      ),
    ).toEqual({ items: [booking], truncated: false });
    expect(historicalRelatedQuery(2025)).not.toMatch(/after:|newer_than/);
  });
  it('matches local departure dates and retains separate segments under one confirmation', () => {
    const visit = { country: 'PH', start_date: '2025-11-04', end_date: '2025-11-19' };
    const first = { ...flight('MNL', 'CEB', '2025-11-08'), confirmation_number: 'round-trip' };
    const later = { ...flight('MNL', 'CEB', '2025-11-12'), confirmation_number: 'round-trip' };
    const outside = flight('MNL', 'CEB', '2025-12-08');
    const foreign = flight('NRT', 'NRT', '2025-11-08');
    expect(historicalRelatedItems([], [first, first, later, outside, foreign], visit, countryOf)).toEqual({
      items: [first, later],
      truncated: false,
    });
  });
  it('reports omitted bookings only after deduplication exceeds the preview limit', () => {
    const visit = { country: 'PH', start_date: '2025-11-04', end_date: '2025-11-19' };
    const bookings = Array.from({ length: 501 }, (_, index) => ({
      ...flight('MNL', 'CEB', '2025-11-08'),
      confirmation_number: `booking-${index}`,
      reservation_time: '2025-11-08T10:00:00',
    }));
    const complete = historicalRelatedItems([], bookings.slice(0, 500), visit, countryOf);
    expect(complete.items).toHaveLength(500);
    expect(complete.truncated).toBe(false);
    expect(historicalRelatedItems([], [...bookings.slice(0, 500), bookings[0]], visit, countryOf)).toEqual(complete);
    const limited = historicalRelatedItems([bookings[0]], bookings, visit, countryOf);
    expect(limited.items).toEqual(bookings.slice(0, 500));
    expect(limited.truncated).toBe(true);
  });
  it('discovers completed destinations without a country or month and excludes future visits', () => {
    const items = [
      flight('LAX', 'MNL', '2025-11-02', '2025-11-04'),
      flight('MNL', 'LAX', '2025-11-19'),
      flight('LAX', 'NRT', '2026-02-01'),
      flight('NRT', 'LAX', '2026-02-10'),
    ];
    expect(discoverHistoricalVisits(items, countryOf, '2026-01-01')).toEqual([
      { country: 'PH', start_date: '2025-11-04', end_date: '2025-11-19', flightIndexes: [0, 1] },
    ]);
  });
  it('keeps same-day round-trip connections with the longer stay', () => {
    const items = [
      flight('LAX', 'HKG', '2025-11-28', '2025-11-30'),
      flight('HKG', 'MNL', '2025-11-30'),
      flight('MNL', 'CEB', '2025-12-03'),
      flight('CEB', 'MNL', '2025-12-09'),
      flight('MNL', 'HKG', '2025-12-24'),
      flight('HKG', 'LAX', '2025-12-24'),
    ];
    expect(discoverHistoricalVisits(items, countryOf, '2026-01-01')).toEqual([
      { country: 'PH', start_date: '2025-11-30', end_date: '2025-12-24', flightIndexes: [0, 1, 2, 3, 4, 5] },
    ]);
    expect(discoverHistoricalVisits(items.slice(0, 2), countryOf, '2026-01-01')).toHaveLength(1);
  });
  it('uses local arrival and departure dates, retaining domestic flights and deduplicating confirmations', () => {
    const inbound = flight('LAX', 'MNL', '2025-11-02', '2025-11-04');
    expect(
      inferHistoricalVisit(
        [inbound, inbound, flight('MNL', 'CEB', '2025-11-08'), flight('CEB', 'NRT', '2025-11-19')],
        'PH',
        '2025-11',
        countryOf,
      ),
    ).toEqual({ start_date: '2025-11-04', end_date: '2025-11-19', flightIndexes: [0, 2, 3] });
  });
  it('discovers repeated visits in one month while keeping manual lookup unambiguous', () => {
    const items = [
      flight('LAX', 'MNL', '2025-11-02'),
      flight('MNL', 'LAX', '2025-11-06'),
      flight('LAX', 'MNL', '2025-11-12'),
      flight('MNL', 'LAX', '2025-11-20'),
    ];
    expect(discoverHistoricalVisits(items, countryOf, '2026-01-01').filter((visit) => visit.country === 'PH')).toEqual([
      { country: 'PH', start_date: '2025-11-12', end_date: '2025-11-20', flightIndexes: [2, 3] },
      { country: 'PH', start_date: '2025-11-02', end_date: '2025-11-06', flightIndexes: [0, 1] },
    ]);
    expect(inferHistoricalVisit(items, 'PH', '2025-11', countryOf)).toBeNull();
  });
  it('retains complete visits after an ambiguous journey without inventing its dates', () => {
    const items = [
      flight('LAX', 'MNL', '2024-10-01'),
      flight('LAX', 'MNL', '2024-10-10'),
      flight('MNL', 'LAX', '2024-10-20'),
      flight('LAX', 'MNL', '2025-11-04'),
      flight('MNL', 'LAX', '2025-11-19'),
    ];
    expect(discoverHistoricalVisits(items, countryOf, '2026-01-01').filter((visit) => visit.country === 'PH')).toEqual([
      { country: 'PH', start_date: '2025-11-04', end_date: '2025-11-19', flightIndexes: [3, 4] },
    ]);
  });
  it('pairs a confirmed round trip following a stale unmatched arrival only with distinct evidence', () => {
    const older = flight('LAX', 'MNL', '2023-01-01');
    const pair = [flight('LAX', 'MNL', '2025-11-04'), flight('MNL', 'LAX', '2025-11-19')]
      .map((item) => ({ ...item, confirmation_number: 'return' }));
    expect(inferHistoricalVisit([older, ...pair], 'PH', '2025-11', countryOf)?.flightIndexes).toEqual([1, 2]);
    expect(inferHistoricalVisit([{ ...older, confirmation_number: 'return' }, ...pair], 'PH', '2025-11', countryOf)).toBeNull();
  });
  it('requires a return and rejects multiple matching visits', () => {
    const inbound = flight('LAX', 'MNL', '2025-11-02');
    expect(inferHistoricalVisit([inbound], 'PH', '2025-11', countryOf)).toBeNull();
    expect(
      inferHistoricalVisit(
        [
          inbound,
          flight('MNL', 'LAX', '2025-11-06'),
          flight('LAX', 'MNL', '2025-11-12'),
          flight('MNL', 'LAX', '2025-11-20'),
        ],
        'PH',
        '2025-11',
        countryOf,
      ),
    ).toBeNull();
  });
  it('does not infer a trip from uncertain, unknown-airport, or impossible-date evidence', () => {
    const outbound = flight('MNL', 'LAX', '2025-11-20');
    for (const inbound of [
      { ...flight('LAX', 'MNL', '2025-11-02'), needs_review: true },
      flight('XXX', 'MNL', '2025-11-02'),
      flight('LAX', 'MNL', '2025-11-31'),
    ]) {
      expect(inferHistoricalVisit([inbound, outbound], 'PH', '2025-11', countryOf)).toBeNull();
    }
  });
  it('searches confirmations purchased before the travel month without a rolling cutoff', () => {
    expect(historicalFlightQuery(2025)).toContain('before:2026/02/01');
    expect(historicalFlightQuery(2025)).not.toMatch(/newer_than|after:/);
  });
});
