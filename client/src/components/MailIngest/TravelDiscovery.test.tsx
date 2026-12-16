import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { gmailHistoryPreviewSchema } from '@trek/shared';
import en from '@trek/shared/i18n/en';
import { mailIngestRepo } from '../../repo/mailIngestRepo';
import TravelDiscovery from './TravelDiscovery';

vi.mock('../../i18n', () => ({ useTranslation: () => ({ locale: 'en', t: (key: keyof typeof en) => en[key] }) }));
vi.mock('../../repo/mailIngestRepo', () => ({
  mailIngestRepo: { gmailStatus: vi.fn(), gmailDiscover: vi.fn(), gmailConfirm: vi.fn() },
}));

const discover = vi.mocked(mailIngestRepo.gmailDiscover);
const account = { configured: true, connected: true, email: 'traveler@example.org', last_scan: null, error: null };
const source = { fileName: 'mail', index: 0 };
const preview = gmailHistoryPreviewSchema.parse({
  preview_id: '03407cfd-339c-4758-8123-c30bdf545610', country: 'PH',
  start_date: '2024-02-12', end_date: '2024-02-20', truncated: false,
  items: [
    { type: 'flight', title: 'Outbound flight', source },
    { type: 'flight', title: 'Return flight', source },
    { type: 'hotel', title: 'Hotel near airport', needs_review: true, source },
  ],
  expenses: ['PHP', 'USD'].map((currency) => ({
    currency, merchant: `Taxi ${currency}`, date: '2024-02-13', amount: 20, country: 'PH', reference: null, category: 'transport',
  })),
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(mailIngestRepo.gmailStatus).mockResolvedValue(account);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function sync() {
  const button = await screen.findByRole('button', { name: 'Sync' });
  expect(button.classList.contains('text-accent-text')).toBe(true);
  await act(async () => { fireEvent.click(button); });
}

const november = { month: '2025-11', earlier: false, index: 1, total: 3, checked: 0, limited: false };

it('syncs automatically without a month picker and keeps separate month histories for flights and receipts', async () => {
  let finish!: () => void;
  discover.mockImplementationOnce(() => new Promise((resolve) => {
    finish = () => resolve({ previews: [], truncated: true, issues: { relatedLimit: 1 } });
  }));
  const { container } = render(<MemoryRouter><TravelDiscovery /></MemoryRouter>);
  await screen.findByRole('button', { name: en['mailInbox.discover.search'] });
  expect(container.querySelector('input[type="month"]')).toBeNull();
  await sync();
  const [emit, , month] = discover.mock.calls[0];
  expect(month).toBeUndefined();
  act(() => emit({ type: 'phase', phase: 'flights', checked: 0, period: { ...november, stage: 'searching' } }));
  expect(screen.getByText('November 2025')).toBeTruthy();
  expect(screen.getByText(/Searching Gmail/)).toBeTruthy();
  act(() => emit({ type: 'phase', phase: 'flights', checked: 1, period: { ...november, stage: 'reading', checked: 1 } }));
  expect(screen.getByText(/Reading emails/)).toBeTruthy();
  await act(async () => {
    const done = { ...november, stage: 'done' as const };
    emit({ type: 'phase', phase: 'flights', checked: 2, period: { ...done, checked: 2 } });
    emit({ type: 'phase', phase: 'flights', checked: 2, period: { ...done, month: '2025-12', index: 2 } });
    emit({ type: 'phase', phase: 'flights', checked: 2, period: { ...done, earlier: true, index: 3 } });
    emit({ type: 'phase', phase: 'related', checked: 3, period: { ...done, checked: 1, limited: true } });
    finish();
  });
  expect(screen.getByText(/Search history \(4\)/).closest('details')?.open).toBe(true);
  expect(screen.getByText(/Before November 2025/)).toBeTruthy();
  expect(screen.getByText(/December 2025/)).toBeTruthy();
  expect(screen.getByText(/Some emails left unchecked/)).toBeTruthy();
  expect(screen.getByText(en['mailInbox.discover.noSuggestions'])).toBeTruthy();
  expect(screen.getAllByRole('definition')[0].textContent).toBe('3');
});

it('retains an interrupted month and email until a retry explicitly reports no mail or destinations', async () => {
  discover.mockImplementationOnce(async (emit) => {
    emit({ type: 'phase', phase: 'flights', checked: 1, period: { ...november, stage: 'reading', checked: 1 },
      message: { subject: 'Sample itinerary', stage: 'done', number: 1, bookings: 0, receipts: 0, files: 0 } });
    throw new Error('Disconnected');
  }).mockImplementationOnce(async (emit) => {
    emit({ type: 'phase', phase: 'flights', checked: 0, period: { ...november, stage: 'done' } });
    emit({ type: 'phase', phase: 'review', checked: 0, destinations: 0 });
    return { previews: [], truncated: false };
  });
  render(<MemoryRouter><TravelDiscovery /></MemoryRouter>);
  await sync();
  expect(screen.getByRole('alert').textContent).toContain(en['mailInbox.discover.interrupted']);
  expect(screen.getByText(/Unfinished/)).toBeTruthy();
  expect(screen.getByText('Sample itinerary')).toBeTruthy();
  await sync();
  expect(screen.queryByText('Sample itinerary')).toBeNull();
  expect(screen.queryByText(/Unfinished/)).toBeNull();
  expect(screen.getByText(en['mailInbox.discover.noMail'])).toBeTruthy();
  expect(screen.getByText(en['mailInbox.discover.noDestination'])).toBeTruthy();
});

it('does not report zero checks when the server supplied no counts', async () => {
  discover.mockResolvedValueOnce({ previews: [], truncated: true });
  render(<MemoryRouter><TravelDiscovery /></MemoryRouter>);
  await sync();
  expect(screen.getAllByRole('definition')[0].textContent).toBe('-');
  expect(screen.getByText(en['mailInbox.discover.legacy'])).toBeTruthy();
  expect(screen.queryByText(en['mailInbox.discover.noMail'])).toBeNull();
});

it('counts a burst immediately, reveals matches in arrival order and stops on cancellation', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  discover.mockImplementationOnce(() => new Promise(() => {}));
  render(<MemoryRouter><TravelDiscovery /></MemoryRouter>);
  const button = await screen.findByRole('button', { name: 'Sync' });
  vi.useFakeTimers();
  fireEvent.click(button);
  expect(screen.getByRole('timer').textContent).toBe('0s');
  const [emit, signal] = discover.mock.calls[0];
  act(() => {
    emit({ type: 'phase', phase: 'dates', checked: 18 });
    emit({ type: 'booking', item: { ...preview.items[0], metadata: { airline: 'jl' } }, mail: { subject: 'Your ticket', snippet: 'Flight to Manila' } });
    emit({ type: 'booking', item: preview.items[1], mail: { subject: 'Grab your boarding pass', snippet: 'Return flight' } });
    emit({ type: 'booking', item: preview.items[2] });
  });
  expect(screen.getByRole('status').textContent).toBe(en['mailInbox.discover.dates']);
  expect(screen.getAllByRole('definition').map((element) => element.textContent)).toEqual(['18', '2']);
  expect(screen.getByText('Your ticket')).toBeTruthy();
  expect(screen.getByText('Outbound flight')).toBeTruthy();
  expect(screen.getByText('Flight to Manila')).toBeTruthy();
  expect(screen.queryByText('Return flight')).toBeNull();
  act(() => { vi.advanceTimersByTime(900); });
  expect(screen.getByText('Return flight')).toBeTruthy();
  expect(screen.queryByText('Hotel near airport')).toBeNull();
  const tickets = screen.getAllByRole('article');
  expect(tickets).toHaveLength(2);
  expect(tickets[0].querySelector('[data-brand="japanairlines"] path')).toBeTruthy();
  expect(tickets[1].querySelector('.sync-plane')).toBeTruthy();
  act(() => { vi.advanceTimersByTime(600); });
  expect(screen.getByText('Hotel near airport')).toBeTruthy();
  act(() => {
    emit({ type: 'preview', preview });
    vi.advanceTimersByTime(600);
  });
  expect(screen.getAllByRole('article')[3].textContent).toContain(preview.expenses[0].merchant);
  expect(screen.getAllByRole('definition')[1].textContent).toBe('2');
  expect(screen.getByRole('timer').textContent).toBe('2s');
  expect(screen.queryByRole('img')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(signal?.aborted).toBe(true);
  expect(screen.queryByRole('timer')).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
  expect(screen.queryByText('Flight to Manila')).toBeNull();
  expect(screen.getByRole('button', { name: 'Sync' })).toBeTruthy();
});

it('uses carrier and merchant evidence for local logos and preserves category thumbnails for ambiguous names', async () => {
  const trip = {
    ...preview,
    items: [
      { ...preview.items[0], title: 'Expedia ticket', metadata: { airline: 'Singapore Airlines', flight_number: 'JL 123' } },
      { ...preview.items[1], metadata: { airline: {}, flight_number: 'ua-123' } },
      { ...preview.items[0], title: 'LAX to MNL', metadata: { flight_number: 'ref DL123' } },
      { ...preview.items[2], title: 'Airbnb in Makati' },
      { ...preview.items[2], title: 'Delta Hotel' },
      { ...preview.items[2], metadata: { provider: 'Booking.com' } },
    ],
    expenses: ['GrabFood', 'UBER * EATS', 'Uber', 'Grab a bite', 'Delta Market', 'Grabber'].map((merchant) => ({
      ...preview.expenses[0], merchant,
    })),
  };
  discover.mockResolvedValueOnce({ previews: [trip], truncated: false });
  const { container } = render(<MemoryRouter><TravelDiscovery /></MemoryRouter>);
  await sync();
  const checkboxes = await screen.findAllByRole('checkbox');
  const marks = checkboxes.map((input) => input.closest('label')?.querySelector<HTMLElement>('.sync-service'));
  expect(marks.map((mark) => mark?.dataset.brand)).toEqual([
    'singaporeairlines', 'unitedairlines', undefined, 'airbnb', undefined, 'bookingdotcom',
    'grab', 'ubereats', 'uber', undefined, undefined, undefined,
  ]);
  expect(marks.every((mark) => mark?.getAttribute('aria-hidden') === 'true' && mark.querySelector('svg'))).toBe(true);
  expect(container.querySelector('.sync-service img, .sync-service image')).toBeNull();
  expect(screen.getByRole('checkbox', { name: /GrabFood/ })).toBe(checkboxes[6]);
});

it('selects the original booking by photo and recovers from failed images without retrying', async () => {
  const stay = { ...preview.items[2], title: 'Airbnb loft', _listing_photo: 'https://a0.muscache.com/im/pictures/loft.jpg?tracking=abc' };
  const tour = { source, title: 'City walk', type: 'tour', _listing_photo: 'https://res.klook.com/image/upload/city.jpg' };
  const trip = gmailHistoryPreviewSchema.parse({ ...preview, items: [preview.items[0], stay, tour] });
  discover.mockResolvedValueOnce({ previews: [trip], truncated: false });
  vi.mocked(mailIngestRepo.gmailConfirm).mockResolvedValue({ trip_id: 42 });
  const { container } = render(<MemoryRouter><TravelDiscovery /></MemoryRouter>);
  await sync();
  const input = await screen.findByRole<HTMLInputElement>('checkbox', { name: /Airbnb loft/ });
  const card = input.closest('label')!;
  const [photo, walk] = container.querySelectorAll('img');
  expect(photo.getAttribute('src')).toBe('https://a0.muscache.com/im/pictures/loft.jpg?im_w=960');
  expect(photo.getAttribute('referrerpolicy')).toBe('no-referrer');
  expect(walk.getAttribute('src')).toBe(tour._listing_photo);
  expect(container.textContent).not.toContain('Pexels');
  expect(input.checked).toBe(false);
  fireEvent.click(photo);
  expect(input.checked).toBe(true);
  fireEvent.error(photo);
  const fallback = card.querySelector('img')!;
  expect(fallback.getAttribute('src')).toBe('/images/sync/pexels-1643383.webp');
  expect(card.textContent).not.toContain('Pexels');
  fireEvent.error(fallback);
  expect(card.querySelector('img')).toBeNull();
  expect(card.querySelector('[data-brand="airbnb"]')).toBeTruthy();
  fireEvent.click(walk);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add' })); });
  expect(mailIngestRepo.gmailConfirm).toHaveBeenCalledWith(expect.objectContaining({ indexes: [0, 1], expense_indexes: [] }));
});

it('uses unlabeled local photo alternatives by category and keeps transport and expenses compact', async () => {
  const bookings = [
    { type: 'hotel', title: 'City Hotel', _listing_photo: 'https://example.org/hotel.jpg', photo: 271624 },
    { type: 'hotel', title: 'Harbor home', metadata: { provider: 'Airbnb' }, photo: 1643383 },
    { type: 'restaurant', title: 'Dinner', photo: 941861 },
    { type: 'event', title: 'Concert', photo: 1190297 },
    { type: 'tour', title: 'City walk', photo: 346885 },
    { type: 'activity', title: 'Mountain hike', photo: 1271619 },
    { type: 'hotel', title: 'Island Resort', photo: 258154 },
  ];
  const trip = gmailHistoryPreviewSchema.parse({
    ...preview,
    items: [preview.items[0], ...bookings.map(({ photo, ...booking }) => ({ ...booking, source })),
      { type: 'taxi', title: 'Airport transfer', source }],
  });
  discover.mockResolvedValueOnce({ previews: [trip], truncated: false });
  const { container } = render(<MemoryRouter><TravelDiscovery /></MemoryRouter>);
  await sync();
  await screen.findByRole('checkbox', { name: 'City Hotel' });
  expect(container.querySelectorAll('img')).toHaveLength(bookings.length);
  for (const { title, photo } of bookings) {
    const card = screen.getByRole('checkbox', { name: title }).closest('label')!;
    expect(card.querySelector('img')?.getAttribute('src')).toBe(`/images/sync/pexels-${photo}.webp`);
    expect(card.textContent).not.toContain('Illustrative photo');
  }
});

it('requires review, keeps uncertain bookings opt-in and submits only the chosen indexes in one currency', async () => {
  discover.mockResolvedValueOnce({ previews: [preview], truncated: false });
  vi.mocked(mailIngestRepo.gmailConfirm).mockResolvedValue({ trip_id: 42 });
  render(<MemoryRouter><TravelDiscovery /></MemoryRouter>);
  await sync();
  const inputs = await screen.findAllByRole<HTMLInputElement>('checkbox');
  expect(inputs.map((element) => element.checked)).toEqual([true, true, false, false, false]);
  expect(mailIngestRepo.gmailConfirm).not.toHaveBeenCalled();
  fireEvent.click(inputs[3]);
  expect(inputs[4].disabled).toBe(true);
  fireEvent.click(inputs[3]);
  expect(inputs[4].disabled).toBe(false);
  fireEvent.click(inputs[4]);
  fireEvent.click(inputs[1]);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '  Luzon  ' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add' })); });
  expect(mailIngestRepo.gmailConfirm).toHaveBeenCalledWith({ preview_id: preview.preview_id, title: 'Luzon', indexes: [0], expense_indexes: [1] });
});

it('keeps originals opt-in, clears orphaned selections and reports missing files beside the saved trip', async () => {
  const documents = [
    { file_name: 'flights.pdf', size: 8192, indexes: [0, 1], expense_indexes: [] },
    { file_name: 'taxi.jpg', size: 4096, indexes: [], expense_indexes: [0] },
  ];
  discover.mockResolvedValueOnce({ previews: [{ ...preview, documents }], truncated: false });
  vi.mocked(mailIngestRepo.gmailConfirm).mockResolvedValue({ trip_id: 42, files_failed: 2 });
  render(<MemoryRouter><TravelDiscovery /></MemoryRouter>);
  await sync();
  const [outbound, inbound, , taxi, , ticket, receipt] = await screen.findAllByRole<HTMLInputElement>('checkbox');
  expect(ticket.checked).toBe(false);
  expect(receipt.disabled).toBe(true);
  fireEvent.click(ticket);
  fireEvent.click(inbound);
  expect(ticket.checked).toBe(true);
  fireEvent.click(outbound);
  expect(ticket.checked).toBe(false);
  expect(ticket.disabled).toBe(true);
  fireEvent.click(outbound);
  fireEvent.click(taxi);
  fireEvent.click(receipt);
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  expect((await screen.findByRole('alert')).textContent).toContain(`${en['mailInbox.discover.fileFailure']}: 2`);
  expect(screen.getByRole('link', { name: 'Open trip' }).getAttribute('href')).toBe('/trips/42');
  expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
  expect(mailIngestRepo.gmailConfirm).toHaveBeenCalledWith(expect.objectContaining({ indexes: [0], expense_indexes: [0], document_indexes: [1] }));
});

it('warns only on the hotel total with the timeline collapsed', async () => {
  const trip = gmailHistoryPreviewSchema.parse({
    ...preview,
    expenses: ['deposit', 'charge', 'settlement'].map((kind, index) => ({
      ...preview.expenses[0], merchant: 'Hotel', reference: 'ROOM123', kind, amount: [30, 100, 70][index],
    })),
    evidence: { review: [], covered: 8, total: 8, gaps: [], unmatched: 0, duplicateExpenses: [1],
      timeline: [{ date: '2024-02-13', label: 'Hotel total', reason: 'duplicate' }] },
  });
  discover.mockResolvedValueOnce({ previews: [trip], truncated: false });
  render(<MemoryRouter><TravelDiscovery /></MemoryRouter>);
  await sync();
  expect(screen.getByText('Hotel total', { exact: false }).closest('details')?.open).toBe(false);
  const rows = screen.getAllByRole('checkbox').filter(input => input.closest('label')?.querySelector('bdi')?.textContent === 'Hotel');
  expect(rows.map(input => input.closest('label')?.textContent?.includes(en['mailInbox.discover.duplicate'])))
    .toEqual([false, true, false]);
});

it('reviews a saved trip without renaming it and adds just selected expenses at quoted rates', async () => {
  const saved = {
    ...preview, items: [], existing_trip: { id: 7, title: 'Manila', currency: 'USD', rates: { PHP: 55 } },
    expenses: [...preview.expenses, { ...preview.expenses[0], currency: 'EUR' }],
    documents: [{ file_name: 'ride.pdf', size: 1024, indexes: [], expense_indexes: [0] }],
  };
  discover.mockResolvedValueOnce({ previews: [saved], truncated: false });
  vi.mocked(mailIngestRepo.gmailConfirm).mockResolvedValue({ trip_id: 7 });
  render(<MemoryRouter><TravelDiscovery /></MemoryRouter>);
  await sync();
  const submit = await screen.findByRole<HTMLButtonElement>('button', { name: 'Add to trip' });
  expect(submit.disabled).toBe(true);
  expect(submit.classList.contains('disabled:text-content-secondary')).toBe(true);
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.getByRole('heading', { name: 'Manila' })).toBeTruthy();
  expect(screen.getByText('1 USD = 55 PHP')).toBeTruthy();
  expect(screen.getByText('USD 0.36')).toBeTruthy();
  const inputs = screen.getAllByRole<HTMLInputElement>('checkbox');
  expect(inputs[2].disabled).toBe(true);
  fireEvent.click(inputs[0]);
  fireEvent.click(inputs[1]);
  fireEvent.click(inputs[3]);
  expect(submit.classList.contains('text-accent-text')).toBe(true);
  await act(async () => { fireEvent.click(submit); });
  expect(mailIngestRepo.gmailConfirm).toHaveBeenCalledWith({
    preview_id: preview.preview_id, existing_trip_id: 7, title: 'Manila', indexes: [], expense_indexes: [0, 1], document_indexes: [0],
  });
});

it('updates one row per email, keeps unmatched results and clears issues on retry', async () => {
  const message = { number: 1, subject: 'Hotel news', bookings: 0, receipts: 0, files: 1 };
  let finish!: () => void;
  discover.mockImplementationOnce(async (emit) => {
    emit({ type: 'phase', phase: 'related', message: { ...message, stage: 'bookings' } });
    await new Promise<void>((resolve) => { finish = resolve; });
    emit({ type: 'phase', phase: 'related', message: { ...message, stage: 'done' } });
    emit({ type: 'phase', phase: 'related', checked: 2, message: { ...message, number: 2, subject: 'Fare', stage: 'partial', receipts: 1 } });
    return { previews: [], truncated: true, issues: { receiptParse: 1, relatedLimit: 1 } };
  }).mockResolvedValueOnce({ previews: [], truncated: false });
  render(<MemoryRouter><TravelDiscovery /></MemoryRouter>);
  await sync();
  expect(screen.getByText('#1 Checking bookings')).toBeTruthy();
  expect(screen.getByText('Hotel news')).toBeTruthy();
  await act(async () => finish());
  expect(await screen.findByText('Emails with incomplete receipt details (1)')).toBeTruthy();
  expect(screen.getByText(en['mailInbox.discover.issue.relatedLimit'])).toBeTruthy();
  fireEvent.click(screen.getByText('Email activity (2)'));
  expect(screen.getByText('#1 No match')).toBeTruthy();
  expect(screen.getByText('#2 Partially read')).toBeTruthy();
  expect(screen.getByText('Receipts 1')).toBeTruthy();
  await sync();
  expect(screen.queryByText('Hotel news')).toBeNull();
  expect(screen.queryByText(en['mailInbox.discover.issue.relatedLimit'])).toBeNull();
});

it('distinguishes a failed scan, a partial scan and a complete search with no trips after retry', async () => {
  discover.mockRejectedValueOnce(new Error('failure'))
    .mockResolvedValueOnce({ previews: [], truncated: true })
    .mockResolvedValueOnce({ previews: [], truncated: false });
  render(<MemoryRouter><TravelDiscovery /></MemoryRouter>);
  await sync();
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByText(en['mailInbox.discover.empty'])).toBeNull();
  await sync();
  expect(await screen.findByText(en['mailInbox.discover.truncated'])).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByText(en['mailInbox.discover.empty'])).toBeNull();
  await sync();
  expect(await screen.findByText(en['mailInbox.discover.empty'])).toBeTruthy();
  expect(screen.queryByText(en['mailInbox.discover.truncated'])).toBeNull();
});