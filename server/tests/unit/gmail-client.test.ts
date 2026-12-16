import { GmailClient, GMAIL_BOOKING_QUERY } from '../../src/nest/mail-ingest/gmail.client';

import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => vi.unstubAllGlobals());

describe('Gmail read-only client', () => {
  it('searches booking mail with a bounded page and preserves the pagination token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ messages: [{ id: 'abc123' }], nextPageToken: 'next' }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await new GmailClient().list('access', 'cursor')).toEqual({
      messages: [{ id: 'abc123' }],
      nextPageToken: 'next',
    });
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.get('q')).toBe(GMAIL_BOOKING_QUERY);
    expect(url.searchParams.get('maxResults')).toBe('20');
    expect(url.searchParams.get('pageToken')).toBe('cursor');
    expect(fetchMock.mock.calls[0][1].method).toBeUndefined();
  });

  it('searches historical travel mail without imposing the background one-year cutoff', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ messages: [] }));
    vi.stubGlobal('fetch', fetchMock);
    const search = '-in:trash -in:spam before:2025/12/15 {Philippines Manila Cebu flight itinerary}';
    await new GmailClient().list('access', undefined, search);
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.get('q')).toBe(search);
    expect(url.searchParams.get('q')).not.toContain('newer_than');
    expect(fetchMock.mock.calls[0][1].method).toBeUndefined();
  });

  it('decodes the original email without marking or moving it', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        Response.json({ raw: Buffer.from('Subject: Booking\r\n\r\nConfirmed').toString('base64url') }),
      );
    vi.stubGlobal('fetch', fetchMock);
    expect((await new GmailClient().message('access', 'abc123')).toString()).toContain('Subject: Booking');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('?format=raw');
  });

  it('rejects malformed messages and path injection', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ raw: 'not base64!' }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(new GmailClient().message('access', '../profile')).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(new GmailClient().message('access', 'abc123')).rejects.toThrow();
  });

  it('does not expose Google error bodies or credentials', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('secret', { status: 401 })));
    await expect(new GmailClient().list('access')).rejects.toThrow('Gmail request failed (401)');
  });

  it('stops reading an oversized response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new Uint8Array(16 * 1024 * 1024 + 1))));
    await expect(new GmailClient().list('access')).rejects.toThrow('size limit');
  });
});
