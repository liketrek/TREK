import { expect, it, vi } from 'vitest';
import sharp from 'sharp';
import QRCode from 'qrcode';
import { attachmentText, discoveryAttachments } from '../../src/nest/mail-ingest/gmail-attachments';

it('prioritizes travel documents before applying the three-file limit', () => {
  const files = ['ticket.zip', 'logo.png', 'photo.jpg', 'stay.ics', 'ticket.png', 'receipt.PDF']
    .map(fileName => ({ fileName, inline: fileName.endsWith('.png'), data: Buffer.from('test') }));
  files.unshift({ fileName: 'booking.pdf', inline: false, data: Buffer.alloc(4000001) });
  expect(discoveryAttachments(files).map(file => file.fileName)).toEqual(['ticket.png', 'receipt.PDF', 'stay.ics']);
  expect(files[0].fileName).toBe('booking.pdf');
});

const screenshot = vi.fn();
const destroy = vi.fn();
const heading = 'Accommodation confirmation for Makati City';

it('reads a queued ticket even if the preceding image fails', async () => {
  const data = await QRCode.toBuffer('Booking: ABC123');
  const results = await Promise.allSettled([
    attachmentText({ fileName: 'broken.png', data: Buffer.from('invalid') }, vi.fn()),
    attachmentText({ fileName: 'ticket.png', data }, vi.fn()),
  ]);
  expect(results[0].status).toBe('rejected');
  expect(results[1]).toEqual({ status: 'fulfilled', value: 'Booking: ABC123' });
});
vi.mock('pdf-parse', () => ({
  PDFParse: class {
    getText() {
      return { pages: [heading, '', 'A'.repeat(5000), 'outside limit'].map((text, index) => ({ num: index + 1, text })) };
    }
    getScreenshot = screenshot;
    destroy = destroy;
  },
}));

it('keeps searchable pages in order and runs local OCR only for the scanned page', async () => {
  const data = await sharp(Buffer.from('<svg width="640" height="150"><rect width="100%" height="100%" fill="white"/><text x="30" y="100" font-size="72" font-family="Arial">Receipt 12345</text></svg>')).png().toBuffer();
  screenshot.mockResolvedValueOnce({ pages: [{ data }] });
  const text = await attachmentText({ fileName: 'mixed.pdf', data: Buffer.from('%PDF-') }, vi.fn());
  expect(text.startsWith(heading)).toBe(true);
  expect(text).toContain('12345');
  expect(text.split('\n').at(-1)).toBe('A'.repeat(4096));
  expect(screenshot).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ partial: [2] }));
  expect(destroy).toHaveBeenCalledOnce();
}, 20000);

it('unfolds calendar locations and preserves cancellation and date information', async () => {
  const data = Buffer.from('LOCATION:Maka\r\n ti\r\nDTSTART;VALUE=DATE:20251201\r\nSTATUS:CANCELLED\r\nURL:https://example.invalid');
  expect(await attachmentText({ fileName: 'stay.ics', data }, vi.fn())).toBe('LOCATION:Makati\nDTSTART;VALUE=DATE:2025-12-01\nSTATUS:CANCELLED');
});

it('bounds forwarded messages and ignores unrelated files', async () => {
  const forward = vi.fn(() => 'X'.repeat(9000));
  const data = Buffer.from('mail');
  expect(await attachmentText({ fileName: 'ticket.eml', data }, forward)).toHaveLength(8192);
  expect(await attachmentText({ fileName: 'ticket.zip', data }, forward)).toBe('');
  expect(forward).toHaveBeenCalledOnce();
});